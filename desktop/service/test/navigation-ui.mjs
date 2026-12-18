// Back, Forward and Refresh in the Workspace window. Runs against an isolated Workspace.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { launchBrowser, desktopAuth } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache', 'navigation-ui-'));
await cp(path.join(root, 'dist'), path.join(repo, 'ui'), { recursive: true });
await cp(path.join(root, 'public/assets'), path.join(repo, 'ui/assets'), { recursive: true });
await mkdir(path.join(repo, 'workspace/alpha'), { recursive: true });
await mkdir(path.join(repo, 'workspace/beta'), { recursive: true });
// A small wiki: one file whose pages are addresses inside it, as the project wikis are built.
const wiki = build => `<!doctype html><html><head><title>Wiki</title></head><body><nav><a href="#one">One</a> <a href="#two">Two</a> <a href="data.txt">Raw data</a></nav><h1 id="title"></h1><p id="build">${build}</p><script>const show = () => { document.getElementById('title').textContent = location.hash === '#two' ? 'Page two' : 'Page one' }; addEventListener('hashchange', show); show()</script></body></html>`;
const wikiFile = path.join(repo, 'workspace/alpha/wiki.html'), notesFile = path.join(repo, 'workspace/alpha/notes.md');
await writeFile(wikiFile, wiki('build 1'));
await writeFile(path.join(repo, 'workspace/alpha/data.txt'), 'raw data line');
await writeFile(notesFile, '# Notes\n\nNotes version one.\n');
await writeFile(path.join(repo, 'workspace/beta/report.html'), '<!doctype html><h1>Beta report</h1>');
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [
  { id: 'alpha', title: 'Alpha project', folder: 'alpha', type: 'standalone', category: 'dev', status: 'active', sample: true, created: '2026-10-02', defaultStep: 0, steps: [{ name: 'Wiki', path: 'wiki.html' }, { name: 'Notes', path: 'notes.md' }] },
  { id: 'beta', title: 'Beta project', folder: 'beta', type: 'standalone', category: 'dev', status: 'active', sample: true, created: '2026-10-02', steps: [{ name: 'Report', path: 'report.html' }] },
] }));
const service = await createService({ repo, uiDir: path.join(repo, 'ui'), mcpOptions: { home: repo, env: {} } });
let browser;
try {
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await desktopAuth(context, service.urls.workspace);
  const page = await context.newPage(); page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(service.urls.workspace);
  const press = name => page.getByRole('button', { name, exact: true }).click();
  const tab = name => page.getByRole('tab', { name, exact: true });
  const card = id => page.locator(`main a[href="#/${id}"]`);
  const frame = page.locator('iframe.report-frame'), report = page.frameLocator('iframe.report-frame');
  const mark = () => frame.evaluate(element => { element.dataset.mark = 'kept' });
  const marked = () => frame.evaluate(element => element.dataset.mark === 'kept');

  // The three actions sit at the start of the breadcrumb, on the home page as well.
  await expect(card('alpha')).toBeVisible();
  for (const name of ['Back', 'Forward', 'Refresh']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();

  // A card and a tab are each a place in the window's history.
  await card('alpha').click();
  await expect(tab('Wiki')).toHaveAttribute('aria-selected', 'true');
  await expect(report.locator('#title')).toHaveText('Page one');
  await tab('Notes').click();
  await expect(page.getByText('Notes version one.')).toBeVisible();
  await press('Back');
  await expect(tab('Wiki')).toHaveAttribute('aria-selected', 'true');
  await expect(report.locator('#title')).toHaveText('Page one');
  await press('Forward');
  await expect(tab('Notes')).toHaveAttribute('aria-selected', 'true');
  // The tab that is already open adds no step.
  await tab('Notes').click();
  await press('Workspace');
  await expect(card('beta')).toBeVisible();
  await card('beta').click();
  await expect(report.locator('h1')).toHaveText('Beta report');
  await press('Back');
  await expect(card('beta')).toBeVisible();
  await press('Back');
  await expect(tab('Notes')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Notes version one.')).toBeVisible();
  await press('Back');
  await expect(tab('Wiki')).toHaveAttribute('aria-selected', 'true');
  await expect(report.locator('#title')).toHaveText('Page one');

  // Refresh reloads a page where it is: the wiki stays on its second page, in the same frame,
  // and shows what is on disk now.
  await report.getByRole('link', { name: 'Two' }).click();
  await expect(report.locator('#title')).toHaveText('Page two');
  await mark();
  await writeFile(wikiFile, wiki('build 2'));
  await expect(report.locator('#build')).toHaveText('build 1');
  await press('Refresh');
  await expect(report.locator('#build')).toHaveText('build 2');
  await expect(report.locator('#title')).toHaveText('Page two');
  assert.equal(await marked(), true, 'the page reloads in its own frame');

  // Back and Forward also step through the pages a report moved through inside its frame.
  await press('Back');
  await expect(report.locator('#title')).toHaveText('Page one');
  await press('Forward');
  await expect(report.locator('#title')).toHaveText('Page two');
  assert.equal(await marked(), true);

  // A framed file without the page layer does not answer, so the report is opened again.
  await report.getByRole('link', { name: 'Raw data' }).click();
  await expect(report.locator('body')).toContainText('raw data line');
  await press('Refresh');
  await expect(report.locator('#title')).toHaveText('Page one');
  assert.equal(await marked(), false, 'a new frame replaces a page that cannot reload itself');

  // A page that can no longer be read says so in the app, and Refresh opens it once it is back.
  await mark();
  await rm(wikiFile);
  await press('Refresh');
  await expect(page.locator('.report-error')).toContainText('Open source file');
  await expect(frame).toHaveCount(0);
  await writeFile(wikiFile, wiki('build 3'));
  await press('Refresh');
  await expect(report.locator('#build')).toHaveText('build 3');
  await expect(tab('Wiki')).toHaveAttribute('aria-selected', 'true');

  // A Markdown tab is opened again and shows the file as it is now.
  await tab('Notes').click();
  await expect(page.getByText('Notes version one.')).toBeVisible();
  await writeFile(notesFile, '# Notes\n\nNotes version two.\n');
  await press('Refresh');
  await expect(page.getByText('Notes version two.')).toBeVisible();

  await page.screenshot({ path: path.join(repo, 'navigation-1280.png') });
  assert.deepEqual(errors, []);
  console.log(`Workspace navigation passed: Back and Forward through cards, tabs and a report's own pages; Refresh in place, of a page without the page layer, of a missing page and of Markdown. Screenshot: ${path.join(repo, 'navigation-1280.png')}`);
} finally { await browser?.close(); await service.close(); }
