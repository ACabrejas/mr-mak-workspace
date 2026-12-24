// Exercise the side layout of the Chats window: tabs as a list in a left panel
// that scrolls on its own, truncated names, vertical drag and drop, resizing and
// the choice surviving a reload. Terminals are fakes; no user chats or logins are used.
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { launchBrowser, desktopAuth } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache/chat-layout-ui-'));
const long = 'A very long chat name that keeps going well past the edge of the side panel';
const named = [['Director', 'ThugLife'], ['Network', 'ThugLife'], ['Animator', null], ['Combat', 'Dungeon'], [long, null]];
// Enough Backlog chats that the side list must scroll in a 700 px window.
const backlog = Array.from({ length: 24 }, (_, index) => [`Task ${index + 1}`, 'Backlog']);
const chats = [...named, ...backlog].map(([name, group], tabOrder) => ({
  id: `c-${tabOrder}`, name, group, tabOrder, agent: 'codex', cwd: repo, nativeId: null, hasConversation: false, open: true, pinned: false, status: 'stopped', createdAt: '2026-11-04T08:00:00Z', updatedAt: `2026-11-04T08:${String(tabOrder).padStart(2, '0')}:00Z`, cols: 80, rows: 24,
}));
await mkdir(path.join(repo, 'workspace'));
await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
await mkdir(path.join(repo, '.mrmak'));
await writeFile(path.join(repo, '.mrmak/sessions.json'), JSON.stringify(chats));
await writeFile(path.join(repo, '.mrmak/settings.json'), JSON.stringify({ chatTabsLayout: 'top' }));
let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist'), mcpOptions: { home: repo, env: {} } });
  service.sessions.launch = session => {
    session.status = 'running'; session.restoreError = null;
    let onExit;
    session.process = { resize() {}, write() {}, onExit(callback) { onExit = callback; return { dispose() {} }; }, kill() { session.process = null; session.status = 'stopped'; onExit?.(); } };
    service.sessions.changed(session);
  };
  const settings = async () => (await (await fetch(service.origin + '/api/bootstrap', { headers: { Authorization: `Bearer ${service.token}` } })).json()).settings;
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1400, height: 700 } });
  await desktopAuth(page.context(), service.urls.workspace);
  page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const list = page.locator('.chat-sidebar .chat-tabs.vertical');
  const names = () => page.locator('.chat-tabs .chat-tab-name').allTextContents();
  const tab = name => page.locator('.chat-tab').filter({ has: page.locator('.chat-tab-name', { hasText: new RegExp(`^${name}$`) }) }).first();
  const chip = group => page.locator(`.chat-tab-group[data-chat-group="${group}"] .chat-group-chip`);
  const box = async locator => { const value = await locator.boundingBox(); assert.ok(value, 'the element is visible'); return value; };
  async function drag(from, to, until) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 12; step++) await page.mouse.move(from.x + (to.x - from.x) * step / 12, from.y + (to.y - from.y) * step / 12);
    if (until) await until.waitFor();
    await page.mouse.up();
  }

  await page.goto(service.urls.chats);
  await page.locator('.chat-tabs-row .chat-tab-group').first().waitFor();
  assert.equal(await page.locator('.chat-sidebar').count(), 0, 'tabs stay on top until the side panel is chosen');
  await page.evaluate(() => { document.querySelector('.chat-body').dataset.kept = 'yes'; });

  // The toggle beside History moves the tabs into a left panel; the chat itself is not rebuilt.
  await page.getByRole('button', { name: 'Chats in a side panel' }).click();
  await list.waitFor();
  assert.equal(await page.locator('.chat-tabs-row').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Chats in a side panel' }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.chat-body[data-kept="yes"]').count(), 1, 'switching layout keeps the chat body and its terminal');
  await expect.poll(async () => (await settings()).chatTabsLayout).toBe('side');
  assert.equal(await list.getAttribute('aria-orientation'), 'vertical');

  // The chat gets the full height beside the panel.
  const sidebar = await box(page.locator('.chat-sidebar'));
  const body = await box(page.locator('.chat-body'));
  const header = await box(page.locator('.chats-header'));
  assert.equal(Math.round(sidebar.width), 240);
  assert.ok(Math.abs(body.y - (header.y + header.height)) <= 1 && Math.abs(sidebar.y - body.y) <= 1, 'chat and panel both start right below the header');
  assert.ok(Math.abs(body.y + body.height - 700) <= 1, 'the chat reaches the bottom of the window');
  assert.ok(body.x >= sidebar.x + sidebar.width, 'the chat sits right of the panel');

  // Group members stay listed under their chip, in display order.
  assert.deepEqual((await names()).slice(0, 6), ['Director', 'Network', 'Animator', 'Combat', long, 'Task 1']);
  assert.deepEqual(await page.locator('.chat-group-chip .chip-name').allTextContents(), ['ThugLife', 'Dungeon', 'Backlog']);

  // The list scrolls on its own; the page and the chat do not move.
  const overflow = await list.evaluate(element => element.scrollHeight - element.clientHeight);
  assert.ok(overflow > 100, `the list overflows (${overflow}px)`);
  await page.mouse.move(sidebar.x + 100, sidebar.y + 300);
  await page.mouse.wheel(0, 500);
  await expect.poll(() => list.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0);
  assert.equal((await box(page.locator('.chat-body'))).y, body.y);
  await list.evaluate(element => { element.scrollTop = 0; });

  // A long name is cut with an ellipsis inside the panel.
  const name = tab(long).locator('.chat-tab-name');
  assert.ok(await name.evaluate(element => element.scrollWidth > element.clientWidth), 'the long name is truncated');
  assert.equal(await name.evaluate(element => getComputedStyle(element).textOverflow), 'ellipsis');
  const longBox = await box(tab(long));
  assert.ok(longBox.x + longBox.width <= sidebar.x + sidebar.width + 0.5, 'the tab stays inside the panel');

  // A chat chosen elsewhere, here from Find, scrolls into view in the list.
  await page.getByRole('button', { name: 'Find a chat' }).click();
  await page.locator('.switcher-search input').fill('Task 24');
  await page.locator('.switcher-list button', { hasText: 'Task 24' }).click();
  await page.locator('.chat-tab.selected', { hasText: 'Task 24' }).waitFor();
  await expect.poll(async () => {
    const [item, area] = await Promise.all([tab('Task 24').boundingBox(), list.boundingBox()]);
    return item.y >= area.y - 0.5 && item.y + item.height <= area.y + area.height + 0.5;
  }).toBe(true);

  // Collapsing a group from its chip keeps the selected member visible and shortens the list.
  await chip('Backlog').click();
  await page.locator('.chat-tab-group.collapsed[data-chat-group="Backlog"]').waitFor();
  assert.deepEqual(await page.locator('.chat-tab-group[data-chat-group="Backlog"] .chat-tab-name').allTextContents(), ['Task 24']);
  assert.ok(await list.evaluate(element => element.scrollHeight <= element.clientHeight), 'the collapsed list fits');

  // Dragging drops above or below a tab, by height.
  const animator = await box(tab('Animator').locator('.chat-tab-select'));
  const target = await box(tab(long));
  await drag({ x: animator.x + 40, y: animator.y + animator.height / 2 }, { x: target.x + 60, y: target.y + target.height * 0.8 }, page.locator('.chat-tab.drop-after', { hasText: 'A very long' }));
  await expect.poll(async () => (await names()).slice(0, 5)).toEqual(['Director', 'Network', 'Combat', long, 'Animator']);
  const upper = await box(tab('Animator').locator('.chat-tab-select'));
  const above = await box(tab(long));
  await drag({ x: upper.x + 40, y: upper.y + upper.height / 2 }, { x: above.x + 60, y: above.y + above.height * 0.2 }, page.locator('.chat-tab.drop-before', { hasText: 'A very long' }));
  await expect.poll(async () => (await names()).slice(0, 5)).toEqual(['Director', 'Network', 'Combat', 'Animator', long]);

  // A tab dropped on a chip joins that group.
  const join = await box(tab('Animator').locator('.chat-tab-select'));
  const thug = await box(chip('ThugLife'));
  await drag({ x: join.x + 40, y: join.y + join.height / 2 }, { x: thug.x + thug.width / 2, y: thug.y + thug.height / 2 }, page.locator('.chat-tab-group.drop-into[data-chat-group="ThugLife"]'));
  await expect.poll(() => page.locator('.chat-tab-group[data-chat-group="ThugLife"] .chat-tab-name').allTextContents()).toEqual(['Director', 'Network', 'Animator']);

  // Dragging a chip moves the whole group above another one.
  const dungeon = await box(chip('Dungeon'));
  const thugGroup = await box(page.locator('.chat-tab-group[data-chat-group="ThugLife"]'));
  await drag({ x: dungeon.x + 40, y: dungeon.y + dungeon.height / 2 }, { x: thugGroup.x + 60, y: thugGroup.y + 6 }, page.locator('.chat-tab-group.drop-before[data-chat-group="ThugLife"]'));
  await expect.poll(() => page.locator('.chat-group-chip .chip-name').allTextContents()).toEqual(['Dungeon', 'ThugLife', 'Backlog']);

  // The edge between panel and chat resizes the panel; the width is saved.
  const handle = await box(page.locator('.chat-sidebar-resize'));
  await drag({ x: handle.x + handle.width / 2, y: 400 }, { x: handle.x + handle.width / 2 - 70, y: 400 });
  await expect.poll(async () => Math.round((await box(page.locator('.chat-sidebar'))).width)).toBe(170);
  await expect.poll(async () => (await settings()).chatSidebarWidth).toBe(170);
  assert.equal(await page.locator('.chat-sidebar .history-button > span').isVisible(), false, 'a narrow panel shows History as an icon');
  assert.ok(await tab('Director').locator('.chat-tab-name').isVisible());

  // Invalid values are ignored by the service.
  await fetch(service.origin + '/api/settings', { method: 'POST', headers: { Authorization: `Bearer ${service.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ chatTabsLayout: 'left', chatSidebarWidth: 5000 }) });
  assert.deepEqual([(await settings()).chatTabsLayout, (await settings()).chatSidebarWidth], ['side', 170]);

  // The layout and width survive a reload; a double click restores the default width.
  await page.reload();
  await list.waitFor();
  assert.equal(Math.round((await box(page.locator('.chat-sidebar'))).width), 170);
  await page.screenshot({ path: path.join(repo, 'side-narrow.png') });
  await page.locator('.chat-sidebar-resize').dblclick();
  await expect.poll(async () => Math.round((await box(page.locator('.chat-sidebar'))).width)).toBe(240);
  await chip('Backlog').click();
  await page.locator('.chat-tab-group.collapsed').waitFor({ state: 'detached' });
  await page.screenshot({ path: path.join(repo, 'side.png') });

  // The chat options menu offers the same choice and returns the tabs to the top.
  await page.getByRole('button', { name: 'Chat options' }).click();
  assert.equal(await page.locator('.chat-layout-setting button[aria-pressed=true]').textContent(), 'Side panel');
  await page.locator('.chat-layout-setting button', { hasText: 'Tabs on top' }).click();
  await page.locator('.chat-tabs-row .chat-tab-group').first().waitFor();
  assert.equal(await page.locator('.chat-sidebar').count(), 0);
  await expect.poll(async () => (await settings()).chatTabsLayout).toBe('top');

  assert.equal(await page.locator('.desktop-error').count(), 0);
  assert.deepEqual(errors, []);
  console.log(`Chat layout UI passed: side panel toggle, full-height chat, scrolling list, truncated names, chat brought into view, collapse, vertical drag before and after, drop on chip, group drag, resize, saved width and layout across reload, options menu. Screenshots: ${repo}`);
} finally {
  await browser?.close(); await service?.close();
}
