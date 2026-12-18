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
const repo = await mkdtemp(path.join(root, '.cache/page-names-ui-'));
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
const FRAGMENT = 'projects/demo/sections/01-story.html', STUDY = 'projects/demo/specs/items.md';
const fragmentText = `<!-- wiki: id=story; title=Story; short=Story -->
  <div class="page-heading"><h1>From the start to the end.</h1><p>Lead text.</p></div>
`;
const skillsText = '# Items\n\n## Lantern {#lantern}\n- summary: gives light.\n\n## Harbor {#harbor}\n- summary: a cloud.\n';
const bytes = (text, part) => { const i = text.indexOf(part); return `${Buffer.byteLength(text.slice(0, i))}-${Buffer.byteLength(text.slice(0, i + part.length))}`; };
const name = (source, range, key, text) => `data-source="${source}" data-edit="${range}" data-edit-as="text" data-name="${key}">${text}`;
const lantern = bytes(skillsText, 'Lantern'), harbor = bytes(skillsText, 'Harbor'), story = bytes(fragmentText, 'Story');
const lead = bytes(fragmentText, 'Lead text.'), headline = bytes(fragmentText, 'From the start to the end.');
// The page as the wiki builder makes it: names marked in the menu and at their headings, every copy keyed.
const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{font:16px/1.6 system-ui;margin:24px;max-width:860px}nav button{display:inline-flex;gap:6px;margin:0 8px 8px 0;padding:6px 10px}</style></head><body>
<nav class="wiki-nav"><button type="button" data-page="story" title="Story" data-title-name="page:story"><span class="nav-label" ${name(FRAGMENT, story, 'page:story', 'Story')}</span></button><button type="button" data-page="item-lantern" title="Lantern" data-title-name="kit:lantern"><svg width="12" height="12"></svg><span class="nav-label" ${name(STUDY, lantern, 'kit:lantern', 'Lantern')}</span></button></nav>
<section class="wiki-page" id="story" data-source="${FRAGMENT}"><div class="page-heading"><div class="eyebrow"><span data-name="page:story">Story</span></div><h1 data-edit="${headline}">From the start to the end.</h1><p data-edit="${lead}">Lead text.</p></div></section>
<section class="wiki-page" id="item-lantern" data-source="projects/demo/sections/02-item-lantern.html">
<div class="eyebrow">The tools · <span data-name="kit:lantern">Lantern</span></div><h1 ${name(STUDY, lantern, 'kit:lantern', 'Lantern')}</h1>
<p>Pairs with <a class="ref" data-open="item-harbor" data-name="kit:harbor">Harbor</a>; see <a class="ref" data-open="item-lantern" data-name="kit:lantern">Lantern</a>.</p>
<button type="button" class="kit-card" data-open="build-x"><b>Night kit</b><span class="kit-load"><span data-name="kit:lantern">Lantern</span> · <span data-name="kit:harbor">Harbor</span></span></button>
<article class="card"><h3 ${name(STUDY, harbor, 'kit:harbor', 'Harbor')}</h3></article>
</section>
<script>
  // The page's own router and shortcuts, like a project wiki's.
  document.addEventListener('click', event => { const b = event.target.closest('[data-page],[data-open]'); if (b) window.opened = (window.opened || 0) + 1; });
  document.addEventListener('keydown', event => { if (event.key === '/') window.slash = true; });
</script>
</body></html>
`;
const report = path.join(repo, 'workspace/wiki/wiki.html');
for (const [file, text] of [[FRAGMENT, fragmentText], [STUDY, skillsText], ['workspace/wiki/wiki.html', page]]) {
  await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
  await writeFile(path.join(repo, file), text);
}
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [{ id: 'wiki', folder: 'wiki', title: 'Page names check', sample: true, category: 'dev', created: '2026-10-23', status: 'active', defaultStep: 0, steps: [{ name: 'Wiki', path: 'wiki.html' }] }] }));
const study = () => readFile(path.join(repo, STUDY), 'utf8');
const fragment = () => readFile(path.join(repo, FRAGMENT), 'utf8');

let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist') });
  browser = await launchBrowser();
  const app = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  app.setDefaultTimeout(12000);
  const errors = []; app.on('pageerror', error => errors.push(error.message));
  await app.goto(service.urls.workspace + '#/wiki/0');
  const wiki = app.frameLocator('iframe.report-frame');
  await wiki.locator('h1').first().waitFor();
  const frame = () => app.frames().find(item => item.url().includes('/wiki.html'));
  const opened = () => frame().evaluate(() => window.opened || 0);
  const editor = wiki.locator('.mrmak-editing[contenteditable]');
  const status = app.locator('.page-edit-status');
  const hint = wiki.locator('mrmak-edit').getByRole('toolbar', { name: 'Formatting' });
  const copies = key => frame().evaluate(key => [...document.querySelectorAll('[data-name]')].filter(node => node.dataset.name === key).map(node => node.textContent), key);
  const menu = wiki.locator('nav .nav-label', { hasText: /Lantern|Oil Lamp/ });

  // One click on a menu entry opens its page; it does not edit.
  await menu.click();
  assert.equal(await opened(), 1);
  await expect(editor).toHaveCount(0);

  // A double click edits the name; keys and clicks inside stay with the editor, and Enter renames it everywhere.
  await menu.dblclick();
  await expect(editor).toHaveCount(1);
  await expect(editor).toHaveAttribute('contenteditable', 'plaintext-only');
  await expect(hint).toContainText('changes all 5 places');
  await expect(hint.getByRole('button')).toHaveCount(0);
  const clicksBefore = await opened();
  await app.keyboard.press('Control+A');
  await app.keyboard.type('Oil Lamp/');
  await app.keyboard.press('Backspace');
  await menu.click();
  assert.equal(await opened(), clicksBefore, 'typing a space or clicking inside the entry does not open the page');
  assert.equal(await frame().evaluate(() => window.slash), undefined, 'typing / stays in the editor');
  await app.keyboard.press('End');
  await app.keyboard.press('Enter');
  await expect(editor).toHaveCount(0);
  await expect.poll(study).toBe(skillsText.replace('## Lantern {#lantern}', '## Oil Lamp {#lantern}'));
  assert.deepEqual(await copies('kit:lantern'), Array(5).fill('Oil Lamp'));
  await expect(wiki.locator('[data-page=item-lantern]')).toHaveAttribute('title', 'Oil Lamp');
  assert.deepEqual(await copies('kit:harbor'), ['Harbor', 'Harbor', 'Harbor'], 'other names keep their text');
  await expect(status).toContainText('Saved in specs/items.md · 5 places on this page');
  assert.match(await readFile(report, 'utf8'), /data-name="kit:harbor">Harbor<\/h3>/);

  // A later name in the same file moved with the change: it still opens, at its heading, with one click.
  await wiki.locator('h3', { hasText: 'Harbor' }).click();
  await expect(editor).toHaveCount(1);
  await app.keyboard.type('s');
  await app.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  assert.deepEqual(await copies('kit:harbor'), ['Harbor', 'Harbor', 'Harbor'], 'Esc changes nothing');

  // A name refuses Markdown it cannot hold; the text stays in the editor until Esc.
  await wiki.locator('h1', { hasText: 'Oil Lamp' }).click();
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('End');
  await app.keyboard.type(' *2*');
  await app.keyboard.press('Enter');
  await expect(status).toContainText('cannot hold');
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  assert.deepEqual(await copies('kit:lantern'), Array(5).fill('Oil Lamp'));

  // Typing at once is kept (a name is checked against its file while you type); Undo takes back the rename everywhere.
  await wiki.locator('h1', { hasText: 'Oil Lamp' }).click();
  await app.keyboard.press('End');
  await app.keyboard.type(' II');
  await expect(editor).toHaveText('Oil Lamp II');
  await wiki.locator('p', { hasText: 'Pairs with' }).click({ position: { x: 4, y: 8 } });
  await expect.poll(study).toBe(skillsText.replace('## Lantern {#lantern}', '## Oil Lamp II {#lantern}'));
  await status.getByRole('button', { name: 'Undo edit' }).click();
  await expect.poll(study).toBe(skillsText.replace('## Lantern {#lantern}', '## Oil Lamp {#lantern}'));
  await expect.poll(() => copies('kit:lantern')).toEqual(Array(5).fill('Oil Lamp'));

  // A page's own name, in its fragment's first line: the menu and the eyebrow change; the text after it moved and still edits.
  await wiki.locator('nav .nav-label', { hasText: 'Story' }).dblclick();
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('Control+A');
  await app.keyboard.type('Our story & more');
  await app.keyboard.press('Enter');
  await expect.poll(fragment).toBe(fragmentText.replace('title=Story;', 'title=Our story & more;'));
  assert.deepEqual(await copies('page:story'), ['Our story & more', 'Our story & more']);
  await frame().evaluate(() => { document.getElementById('item-lantern').hidden = true; });
  await wiki.locator('p', { hasText: 'Lead text.' }).click({ position: { x: 4, y: 8 } });
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('End');
  await app.keyboard.type(' More.');
  await app.keyboard.press('Enter');
  await expect.poll(fragment).toBe(fragmentText.replace('title=Story;', 'title=Our story & more;').replace('Lead text.', 'Lead text. More.'));
  // The big heading of a written page is text in the fragment like any other.
  await wiki.locator('h1', { hasText: 'From the start' }).click();
  await expect(editor).toHaveCount(1);
  await app.keyboard.press('Control+A');
  await app.keyboard.type('The story');
  await app.keyboard.press('Enter');
  await expect.poll(fragment).toBe(fragmentText.replace('title=Story;', 'title=Our story & more;').replace('Lead text.', 'Lead text. More.').replace('From the start to the end.', 'The story'));
  assert.deepEqual(errors, []);
  console.log('Page names UI passed: one click opens a menu entry, a double click renames it, keys and clicks stay with the editor, every copy changes, the later name in the file still opens, Esc, Markdown refused, Undo, a page name in its fragment, the moved text and the big heading still edit.');
} finally {
  await browser?.close();
  await service?.close();
}
