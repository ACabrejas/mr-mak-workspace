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
const repo = await mkdtemp(path.join(root, '.cache/page-edit-ui-'));
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
const SOURCE = 'projects/demo/sections/01-story.html';
const fragment = path.join(repo, SOURCE), report = path.join(repo, 'workspace/wiki/wiki.html');
const original = `<!-- wiki: id=story; title=Story -->
  <div class="page-heading"><h1>Story</h1><p>Lead &amp; more &mdash; written
  over two lines.</p></div>
  <p>See <a href="{{project}}/specs/a.md">the spec</a> and <span class="tag">Open</span> later.</p>
  <ul><li>First item</li><li>Second item</li></ul>
  <table><tr><td>Cell one</td><td>Two</td></tr></table>
  <h2>Heading here</h2>
`;
// The page as the wiki builder makes it: paths filled in, each element marked with its place in the fragment.
const body = original.slice(original.indexOf('\n') + 1), at = original.length - body.length;
const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:16px/1.6 system-ui;margin:24px;max-width:760px}td{padding:4px 12px;border:1px solid #888}</style></head><body>
<section class="wiki-page" id="story" data-source="${SOURCE}">
${body.replace(/<(p|li|td|h2)>([\s\S]*?)<\/\1>/g, (whole, tag, inner, index) => {
    const start = Buffer.byteLength(original.slice(0, at + index + tag.length + 2));
    return `<${tag} data-edit="${start}-${start + Buffer.byteLength(inner)}">${inner}</${tag}>`;
  }).replace(/\{\{project\}\}/g, '../../projects/demo')}</section>
<script>
  // The page's own shortcuts and link router, like a project wiki's.
  document.addEventListener('keydown', event => { if (event.key === '/') window.slash = true; });
  document.addEventListener('click', event => { const a = event.target.closest('a'); if (a && !event.defaultPrevented) { event.preventDefault(); window.opened = a.href; } });
</script>
</body></html>
`;
await mkdir(path.dirname(fragment), { recursive: true });
await mkdir(path.dirname(report), { recursive: true });
await writeFile(fragment, original);
await writeFile(report, page);
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'wiki', folder: 'wiki', title: 'Page edit check', sample: true, category: 'dev', created: '2026-10-23', status: 'active', defaultStep: 0, steps: [{ name: 'Wiki', path: 'wiki.html' }] }] }));
const source = () => readFile(fragment, 'utf8');
const built = () => readFile(report, 'utf8');

let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist') });
  browser = await launchBrowser();
  const app = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  app.setDefaultTimeout(12000);
  const errors = []; app.on('pageerror', error => errors.push(error.message));
  await app.goto(service.urls.workspace + '#/wiki/0');
  const wiki = app.frameLocator('iframe.report-frame');
  await wiki.locator('h2').waitFor();
  const frame = () => app.frames().find(item => item.url().includes('/wiki.html'));
  // Put the caret after `word`, or select it, inside the element being edited.
  const place = (word, select = false) => frame().evaluate(([word, select]) => {
    const editor = document.querySelector('.mrmak-editing'), walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const index = node.data.indexOf(word);
      if (index < 0) continue;
      const range = document.createRange();
      range.setStart(node, select ? index : index + word.length); range.setEnd(node, index + word.length);
      getSelection().removeAllRanges(); getSelection().addRange(range);
      return;
    }
    throw new Error(`${word} is not in the edited element`);
  }, [word, select]);
  const editor = wiki.locator('.mrmak-editing[contenteditable=true]');
  const status = app.locator('.page-edit-status');
  const toolbar = wiki.locator('mrmak-edit').getByRole('toolbar', { name: 'Formatting' });

  // A paragraph: the tag stays locked, the fragment and the page change in the same place.
  await wiki.locator('p', { hasText: 'See' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await expect(toolbar).toBeVisible();
  await expect(editor.locator('span.tag')).toHaveAttribute('contenteditable', 'false');
  await place('later');
  await app.keyboard.type(', checked & done');
  await app.keyboard.type('/');
  await app.keyboard.press('Backspace');
  await app.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  const first = original.replace(' later.</p>', ' later, checked &amp; done.</p>');
  await expect.poll(source).toBe(first);
  assert.match(await built(), /<span class="tag">Open<\/span> later, checked &amp; done\.<\/p>/);
  assert.equal(await frame().evaluate(() => window.slash), undefined, 'typing / stays in the editor');
  await expect(status).toContainText('Saved in sections/01-story.html');
  await expect(status.getByRole('button', { name: 'Undo edit' })).toBeVisible();

  // A list item made bold with the keyboard; the next elements' marks moved, so they still open.
  await wiki.locator('li', { hasText: 'Second item' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await place('Second', true);
  await app.keyboard.press('Control+B');
  await app.keyboard.press('Enter');
  const second = first.replace('<li>Second item</li>', '<li><strong>Second</strong> item</li>');
  await expect.poll(source).toBe(second);
  await expect(wiki.locator('li strong', { hasText: 'Second' })).toBeVisible();

  // Esc leaves the heading as it was.
  await wiki.locator('h2').click();
  await expect(editor).toHaveCount(1);
  await app.keyboard.type('XYZ');
  await app.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(wiki.locator('h2')).toHaveText('Heading here');
  assert.equal(await source(), second);

  // A table cell: clicking elsewhere saves it; & and < stay text.
  await wiki.getByRole('cell', { name: 'Two' }).click();
  await expect(editor).toHaveCount(1);
  await place('Two', true);
  await app.keyboard.type('2 & <3>');
  await wiki.locator('h2').click();
  const third = second.replace('<td>Two</td>', '<td>2 &amp; &lt;3&gt;</td>');
  await expect.poll(source).toBe(third);
  await app.keyboard.press('Escape');
  await expect(wiki.getByRole('cell', { name: '2 & <3>' })).toBeVisible();

  // Undo puts back the cell in both files and on the page.
  await status.getByRole('button', { name: 'Undo edit' }).click();
  await expect.poll(source).toBe(second);
  await expect(wiki.getByRole('cell', { name: 'Two', exact: true })).toBeVisible();
  await expect(status).toContainText('Edit undone');

  // A link: a click inside it while editing does not open it; its address changes from the toolbar.
  await wiki.locator('p', { hasText: 'See' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await editor.locator('a').click();
  assert.equal(await frame().evaluate(() => window.opened), undefined, 'a link does not open while editing');
  await place('spec');
  await toolbar.getByRole('button', { name: 'Link (Ctrl+K)' }).click();
  const address = wiki.locator('mrmak-edit').getByRole('textbox', { name: 'Link address' });
  await expect(address).toHaveValue('../../projects/demo/specs/a.md');
  await address.fill('https://example.com/b?x=1&y=2');
  await address.press('Enter');
  await app.keyboard.press('Enter');
  const fourth = second.replace('<a href="{{project}}/specs/a.md">the spec</a>', '<a href="https://example.com/b?x=1&amp;y=2">the spec</a>');
  await expect.poll(source).toBe(fourth);

  // Lines written over two lines keep their line break; Shift+Enter adds one.
  await wiki.locator('p', { hasText: 'Lead' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await place('Lead');
  await app.keyboard.press('Shift+Enter');
  await app.keyboard.press('Enter');
  const fifth = fourth.replace('<p>Lead &amp; more', '<p>Lead<br> &amp; more');
  await expect.poll(source).toBe(fifth);

  // An agent's change without a rebuild: nothing is overwritten.
  const agent = fifth.replace('title=Story -->', 'title=Story; short=S -->');
  await writeFile(fragment, agent);
  await wiki.locator('li', { hasText: 'First item' }).click({ position: { x: 4, y: 8 } });
  await expect(status).toContainText('needs rebuilding');
  await expect(editor).toHaveCount(0);
  assert.equal(await source(), agent);
  assert.deepEqual(errors, []);
  console.log('Page edit UI passed: paragraph with a locked tag, keys kept from the page, bold list item, Esc, click-away save with & and <, Undo, link not opened while editing, link address, line break, no overwrite after an unbuilt change.');
} finally {
  await browser?.close();
  await service?.close();
}
