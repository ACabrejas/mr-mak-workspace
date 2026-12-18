// Real built UI and isolated service; never mutates the user's Workspace.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { launchBrowser } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache/inline-edit-ui-'));
await mkdir(path.join(repo, 'workspace/test/media'), { recursive: true });
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await writeFile(path.join(repo, 'workspace/test/media/dot.png'), png);
const notes = path.join(repo, 'workspace/test/notes.md');
const original = `# Field notes

The ship keeps its __large hat__ and a long line that is wrapped
by hand, with \\*stars\\* ![Dot](media/dot.png) and [the link](https://example.com/a).

- first item
- second item
  - nested

| Name | State |
| --- | --- |
| Theme | Ready |
`;
await writeFile(notes, original);
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'test', folder: 'test', title: 'Inline edit check', sample: true, category: 'dev', created: '2026-10-23', status: 'active', defaultStep: 0, steps: [{ name: 'Notes', path: 'notes.md' }] }] }));

// Put the caret after `word`, or select it, inside the block being edited.
const place = (page, word, select = false) => page.evaluate(([word, select]) => {
  const editor = document.querySelector('.md-editing'), walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const index = node.data.indexOf(word);
    if (index < 0) continue;
    const range = document.createRange();
    range.setStart(node, select ? index : index + word.length); range.setEnd(node, index + word.length);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    return;
  }
  throw new Error(`${word} is not in the edited block`);
}, [word, select]);
const file = () => readFile(notes, 'utf8');

let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist') });
  browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(service.urls.workspace + '#/test/0');
  const document = page.locator('.mak-markdown');
  await document.locator('h1').waitFor();
  await expect(page.locator('.document-status')).toHaveText('Click text to edit it');
  const editor = page.locator('.md-editing');

  // A paragraph: the picture stays in place, the edit lands on its own line.
  await document.locator('p', { hasText: 'long line' }).click({ position: { x: 4, y: 6 } });
  await expect(editor).toHaveAttribute('contenteditable', 'true');
  await expect(editor.getByRole('img', { name: 'Dot' })).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Formatting' })).toBeVisible();
  await place(page, 'long');
  await page.keyboard.type(' and winding');
  await page.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  const first = original.replace('a long line', 'a long and winding line');
  await expect.poll(file).toBe(first);
  await expect(document.locator('p', { hasText: 'long and winding' }).getByRole('img', { name: 'Dot' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeVisible();

  // A tight list item, made bold with the keyboard.
  await document.locator('li span', { hasText: 'second item' }).click();
  await place(page, 'second', true);
  await page.keyboard.press('Control+B');
  await page.keyboard.press('Enter');
  const second = first.replace('- second item', '- **second** item');
  await expect.poll(file).toBe(second);
  await expect(document.locator('li strong', { hasText: 'second' })).toBeVisible();

  // Esc leaves the heading as it was.
  await document.locator('h1').click();
  await page.keyboard.type('XYZ');
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(document.locator('h1')).toHaveText('Field notes');

  // A table cell: a typed pipe stays text; clicking elsewhere saves.
  await document.getByRole('cell', { name: 'Ready' }).click();
  await place(page, 'Ready', true);
  await page.keyboard.type('Done | ok');
  await document.locator('h1').click();
  const third = second.replace('| Theme | Ready |', '| Theme | Done \\| ok |');
  await expect.poll(file).toBe(third);
  await expect(document.getByRole('cell', { name: 'Done | ok' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Undo puts back the text before the last edit.
  await page.getByRole('button', { name: 'Undo edit' }).click();
  await expect.poll(file).toBe(second);

  // A link's text, then its address from the toolbar.
  await document.locator('p', { hasText: 'long and winding' }).click({ position: { x: 4, y: 6 } });
  await place(page, 'the');
  await page.keyboard.type(' original');
  await page.getByRole('button', { name: 'Link (Ctrl+K)' }).click();
  const address = page.getByRole('textbox', { name: 'Link address' });
  await expect(address).toHaveValue('https://example.com/a');
  await address.fill('docs/source.md');
  await address.press('Enter');
  await page.keyboard.press('Enter');
  const fourth = second.replace('[the link](https://example.com/a)', '[the original link](docs/source.md)');
  await expect.poll(file).toBe(fourth);

  // An agent's change in the meantime is never overwritten.
  const agent = fourth.replace('# Field notes', '# Field notes (agent)');
  await writeFile(notes, agent);
  await document.locator('li span', { hasText: 'first item' }).click();
  await place(page, 'item');
  await page.keyboard.type(' changed');
  await page.keyboard.press('Enter');
  await expect(page.locator('.document-status')).toHaveText(/changed on disk/);
  assert.equal(await file(), agent);
  await expect(page.locator('.document-status')).toHaveText(/changed on disk/);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();

  // The source editor still shows the draft as Markdown.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.locator('.markdown-editor')).toHaveValue(/- first item changed\n- \*\*second\*\* item/);
  assert.deepEqual(errors, []);
  console.log('Inline edit UI passed: paragraph with a picture, bold list item, Esc, table cell with a pipe, click-away save, Undo, link text and address, no overwrite of an agent change.');
} finally {
  await browser?.close();
  await service?.close();
}
