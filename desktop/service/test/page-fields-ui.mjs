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
const repo = await mkdtemp(path.join(root, '.cache/page-fields-ui-'));
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
const STUDY = 'projects/demo/specs/items.md';
const items = '# Items\n\n## Lantern {#lantern}\n- summary: Gives light in the dark.\n- does: Hold to shine: 10 m of light,\n  fading after 3 s. Pairs with the [[harbor]].\n\n## Harbor {#harbor}\n- summary: A safe place.\n';
const bytes = part => { const i = items.indexOf(part); return `${Buffer.byteLength(items.slice(0, i))}-${Buffer.byteLength(items.slice(0, i + part.length))}`; };
const field = (part, key, html, tag) => `<${tag} data-source="${STUDY}" data-edit="${bytes(part)}" data-edit-as="md" data-name="${key}">${html}</${tag}>`;
// A page as a study's generator makes it: each field where it is edited, and a copy in a table.
const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:16px/1.6 system-ui;margin:24px;max-width:860px}td{padding:4px 12px;border:1px solid #888}</style></head><body>
<section class="wiki-page" id="item-lantern" data-source="projects/demo/sections/02-item-lantern.html">
<h1>Lantern</h1>${field('Gives light in the dark.', 'kit:lantern:summary', 'Gives light in the dark.', 'p')}
<dl><dt>Does</dt>${field('Hold to shine: 10 m of light,\n  fading after 3 s. Pairs with the [[harbor]].', 'kit:lantern:does', 'Hold to shine: 10 m of light, fading after 3 s. Pairs with the <a class="ref" data-open="item-harbor" data-name="kit:harbor">Harbor</a>.', 'dd')}</dl>
<table><tr><td>Lantern</td><td data-name="kit:lantern:summary">Gives light in the dark.</td></tr></table>
</section>
<script>document.addEventListener('click', event => { if (event.target.closest('[data-open]') && !event.defaultPrevented) window.opened = (window.opened || 0) + 1; });</script>
</body></html>
`;
for (const [file, text] of [[STUDY, items], ['workspace/wiki/wiki.html', page]]) {
  await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
  await writeFile(path.join(repo, file), text);
}
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'wiki', folder: 'wiki', title: 'Page fields check', sample: true, category: 'dev', created: '2026-10-24', status: 'active', defaultStep: 0, steps: [{ name: 'Wiki', path: 'wiki.html' }] }] }));
const study = () => readFile(path.join(repo, STUDY), 'utf8');

let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist') });
  browser = await launchBrowser();
  const app = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  app.setDefaultTimeout(12000);
  const errors = []; app.on('pageerror', error => errors.push(error.message));
  await app.goto(service.urls.workspace + '#/wiki/0');
  const wiki = app.frameLocator('iframe.report-frame');
  await wiki.locator('h1').waitFor();
  const frame = () => app.frames().find(item => item.url().includes('/wiki.html'));
  const editor = wiki.locator('.mrmak-editing[contenteditable=true]');
  const status = app.locator('.page-edit-status');
  const toolbar = wiki.locator('mrmak-edit').getByRole('toolbar', { name: 'Formatting' });
  const place = (word, select = false) => frame().evaluate(([word, select]) => {
    const editing = document.querySelector('.mrmak-editing'), walker = document.createTreeWalker(editing, NodeFilter.SHOW_TEXT);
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
  const copies = key => frame().evaluate(key => [...document.querySelectorAll('[data-name]')].filter(node => node.dataset.name === key).map(node => node.innerHTML), key);

  // A field with an entry link inside: the link stays whole and does not open; the line break in the file is kept.
  await wiki.locator('dd').click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await expect(editor.locator('a.ref')).toHaveAttribute('contenteditable', 'false');
  await expect(toolbar.getByRole('button')).toHaveCount(3);
  await editor.locator('a.ref').click();
  assert.equal(await frame().evaluate(() => window.opened), undefined, 'a link does not open while editing');
  await place('3', true);
  await app.keyboard.type('4');
  await app.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect.poll(study).toBe(items.replace('fading after 3 s', 'fading after 4 s'));
  await expect(wiki.locator('dd a.ref')).toHaveText('Harbor');

  // Bold from the keyboard becomes Markdown; every copy of the field shows it.
  await wiki.locator('p', { hasText: 'Gives light' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await expect(toolbar).toContainText('changes all 2 places');
  await place('light', true);
  await app.keyboard.press('Control+B');
  await app.keyboard.press('Enter');
  await expect.poll(study).toBe(items.replace('fading after 3 s', 'fading after 4 s').replace('Gives light in', 'Gives **light** in'));
  assert.deepEqual(await copies('kit:lantern:summary'), Array(2).fill('Gives <strong>light</strong> in the dark.'));
  await expect(status).toContainText('Saved in specs/items.md · 2 places on this page');

  // Markdown typed as text is refused; the text stays until Esc, which puts the field back.
  await wiki.locator('p', { hasText: 'Gives' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await place('dark');
  await app.keyboard.type(' *now*');
  await app.keyboard.press('Enter');
  await expect(status).toContainText('cannot hold');
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  assert.deepEqual(await copies('kit:lantern:summary'), Array(2).fill('Gives <strong>light</strong> in the dark.'));

  // Undo takes the bold back in the file and in both places.
  await wiki.locator('p', { hasText: 'Gives' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await place('dark');
  await app.keyboard.type(' tonight');
  await wiki.getByRole('cell', { name: 'Lantern', exact: true }).click();
  await expect.poll(study).toBe(items.replace('fading after 3 s', 'fading after 4 s').replace('Gives light in the dark.', 'Gives **light** in the dark tonight.'));
  await status.getByRole('button', { name: 'Undo edit' }).click();
  await expect.poll(study).toBe(items.replace('fading after 3 s', 'fading after 4 s').replace('Gives light in', 'Gives **light** in'));
  await expect.poll(() => copies('kit:lantern:summary')).toEqual(Array(2).fill('Gives <strong>light</strong> in the dark.'));
  assert.deepEqual(errors, []);
  console.log('Page fields UI passed: an entry link kept whole and not opened, a line break kept in the file, bold as Markdown on every copy, Markdown typed as text refused, Esc, click-away save, Undo.');
} finally {
  await browser?.close();
  await service?.close();
}
