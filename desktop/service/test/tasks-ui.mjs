// The Tasks panel against an isolated Workspace: grouping, quick add, finishing,
// the detail form, live reload after an agent's change and the task file in the preview.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { localDay } from '../workspace.mjs';
import { launchBrowser } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache', 'tasks-ui-'));
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
await mkdir(path.join(repo, 'workspace'), { recursive: true });
await mkdir(path.join(repo, 'tasks'), { recursive: true });
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [
  // Created today: a card untouched for a week goes to the archive and would hide its task count.
  { id: 'home-move', title: 'Home Move', folder: 'home-move', category: 'project', status: 'active', created: new Date().toISOString().slice(0, 10), area: 'Family', matchHints: ['movers'], steps: [{ name: 'Notes', path: 'notes.md' }, { name: 'Wiki', path: 'wiki.html' }] },
  { id: 'space-game', title: 'Space Game', folder: 'space-game', category: 'game', status: 'active', created: '2026-01-01', steps: [] },
] }));
await mkdir(path.join(repo, 'workspace/home-move'), { recursive: true });
await writeFile(path.join(repo, 'workspace/home-move/notes.md'), '# Notes\n\nSee [the library task](task:2026-10-21-sign-the-library-form) before Friday.\n');
await writeFile(path.join(repo, 'workspace/home-move/wiki.html'), '<!doctype html><html><head><title>Wiki</title></head><body><h1>Wiki</h1><p><a href="task:2026-10-20-pay-acme-health-invoice">Invoice task</a></p></body></html>');
const day = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return localDay(date); };
const tasks = path.join(repo, 'tasks');
await writeFile(path.join(tasks, '_settings.json'), JSON.stringify({ areas: ['Personal', 'Work', 'Home', 'Family'], people: ['Alex Doe', 'Sam Doe'], defaultAssignee: 'Alex Doe' }));
await writeFile(path.join(tasks, '2026-10-20-pay-acme-health-invoice.md'), `---
title: Pay Acme Health invoice
status: todo
area: Personal
assignee: Alex Doe
categories: [Finance, Health]
urgency: high
due: ${day(-1)}
type: email
source:
  from: "Acme Health <noreply@acmehealth.example>"
  account: work
  subject: Votre facture
  received: 2026-10-20T06:12:00+00:00
  messageId: "<a1@acme.example>"
  link: "http://127.0.0.1:9/mail?id=a1"
created: 2026-10-20T14:30:00+00:00
updated: 2026-10-20T14:30:00+00:00
---

## ▶️ Action
- [Pay online](https://example.com/pay) · USD 100.00

Pay before the due date.
`);
await writeFile(path.join(tasks, '2026-10-21-sign-the-library-form.md'), '---\ntitle: Sign the library form\nstatus: todo\nneedsReview: true\ntype: email\ncreated: 2026-10-21T07:00:00+00:00\n---\n');
await writeFile(path.join(tasks, '2026-10-01-renew-passport.md'), `---\ntitle: Renew passport\nstatus: done\ncompleted: 2026-10-02T10:00:00+00:00\ncreated: 2026-10-01T10:00:00+00:00\n---\n`);
await writeFile(path.join(tasks, '2026-10-22-broken.md'), '---\ntitle: "never closed\n---\n');
const read = name => readFile(path.join(tasks, `${name}.md`), 'utf8');

let service, browser;
try {
  // A fake phone transport: pairing is exercised without touching Tailscale.
  const transport = { probe: async () => ({ installed: true, ready: true }), enable: async origin => ({ origin }), disable: async () => {} };
  service = await createService({ repo, uiDir: path.join(root, 'dist'), mcpOptions: { home: repo, env: {} }, mobileOptions: { transport }, routineOptions: { start: false } });
  browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(service.urls.workspace);
  const rail = page.getByRole('button', { name: 'Toggle tasks' });
  await expect(rail.locator('.rail-count')).toHaveText('2');

  await rail.click();
  const panel = page.locator('.tasks-panel');
  await expect(panel.locator('.task-group h3')).toHaveText(['Needs review1', 'Overdue1', 'No date1']);
  await expect(panel.getByRole('button', { name: /Pay Acme Health invoice/ })).toContainText('Yesterday · Email');
  await expect(panel.getByRole('button', { name: /^never closed|2026-10-22-broken/ })).toContainText('Cannot be read');
  await expect(panel.getByLabel('Which tasks')).toContainText('Open (3)');
  await page.screenshot({ path: path.join(repo, 'tasks-list.png') });

  // Quick add, then finish it from the list.
  await panel.getByLabel('New task title').fill('Book the dentist');
  await panel.getByLabel('New task title').press('Enter');
  await expect(panel.getByRole('button', { name: /Book the dentist/ })).toBeVisible();
  const added = (await readdir(tasks)).find(name => name.endsWith('-book-the-dentist.md')).slice(0, -3);
  assert.match(await read(added), /^---\ntitle: Book the dentist\nstatus: todo\nassignee: Alex Doe\ntype: manual\n/);
  await panel.getByRole('checkbox', { name: 'Finish Book the dentist' }).click();
  await expect(panel.locator('.task-row.done')).toContainText('Book the dentist');
  await expect.poll(() => read(added)).toMatch(/status: done\n/);
  await panel.getByRole('checkbox', { name: 'Reopen Book the dentist' }).click();
  await expect.poll(() => read(added)).toMatch(/status: todo\n/);
  await panel.getByRole('checkbox', { name: 'Finish Book the dentist' }).click();
  await expect.poll(() => read(added)).toMatch(/status: done\n/);
  await panel.getByLabel('Which tasks').selectOption('all');
  await panel.getByLabel('Which tasks').selectOption('open');
  await expect(panel.getByRole('button', { name: /Book the dentist/ })).toHaveCount(0);
  assert.match(await read(added), /status: done\n/);
  assert.match(await read(added), /completed: /);

  // The detail form writes each field to the file.
  await panel.getByRole('button', { name: /Pay Acme Health invoice/ }).click();
  await expect(panel.getByRole('link', { name: 'Open the email' })).toHaveAttribute('href', 'http://127.0.0.1:9/mail?id=a1');
  await expect(panel.locator('.task-notes')).toContainText('USD 100.00');
  await panel.getByLabel('Project').selectOption('home-move');
  await expect.poll(() => read('2026-10-20-pay-acme-health-invoice')).toMatch(/project: home-move\n/);
  await panel.getByLabel('Due').fill(day(3));
  await expect.poll(() => read('2026-10-20-pay-acme-health-invoice')).toMatch(new RegExp(`due: ${day(3)}\\n`));
  await panel.getByLabel('Importance').selectOption('high');
  await panel.getByLabel('Task title').fill('Pay the Acme Health invoice');
  await panel.getByLabel('Task title').press('Enter');
  await expect.poll(() => read('2026-10-20-pay-acme-health-invoice')).toMatch(/^---\ntitle: Pay the Acme Health invoice\n[\s\S]*importance: high\n/);
  assert.match(await read('2026-10-20-pay-acme-health-invoice'), /\n## ▶️ Action\n- \[Pay online\]/, 'the notes stay as written');
  await page.screenshot({ path: path.join(repo, 'tasks-detail.png') });
  await panel.getByRole('button', { name: 'Tasks', exact: true }).click();
  await expect(rail.locator('.rail-count')).toHaveText('1');

  // Review a routine's task.
  await panel.getByRole('button', { name: /Sign the library form/ }).click();
  await panel.getByRole('button', { name: 'Reviewed' }).click();
  await expect.poll(() => read('2026-10-21-sign-the-library-form')).not.toMatch(/needsReview/);
  await expect(rail.locator('.rail-count')).toHaveCount(0);
  await panel.getByLabel('Task title').press('Escape');
  await expect(panel.locator('.task-add')).toBeVisible();

  // An agent adds a task with the command line; the open panel shows it.
  await promisify(execFile)(process.execPath, [path.join(root, 'scripts/tasks.mjs'), 'add', '--title', 'Answer the plumber', '--project', 'space-game', '--due', day(0), '--repo', repo]);
  await expect(panel.locator('.task-group.today')).toContainText('Answer the plumber');
  await expect(rail.locator('.rail-count')).toHaveText('1');
  await panel.getByLabel('Filter tasks by project').selectOption('home-move');
  await expect(panel.locator('.task-open')).toHaveText([/Pay the Acme Health invoice/]);
  await panel.getByLabel('Filter tasks by project').selectOption('all');
  await panel.getByLabel('Which tasks').selectOption('done');
  await expect(panel.locator('.task-open span')).toHaveText(['Book the dentist', 'Renew passport']);
  await panel.getByLabel('Which tasks').selectOption('open');

  // The task file opens in the preview without its front matter; an inline edit keeps it.
  await panel.getByRole('button', { name: /Pay the Acme Health invoice/ }).click();
  await panel.getByRole('button', { name: 'Edit', exact: true }).click();
  const documentView = page.locator('.file-preview .mak-markdown');
  await expect(documentView).toContainText('Pay before the due date.');
  await expect(documentView).not.toContainText('status:');
  await documentView.locator('p', { hasText: 'Pay before' }).click({ position: { x: 4, y: 6 } });
  await page.keyboard.press('End');
  await page.keyboard.type(' Ask about the discount.');
  await page.keyboard.press('Enter');
  await expect.poll(() => read('2026-10-20-pay-acme-health-invoice')).toMatch(/Pay before the due date\. Ask about the discount\.\n$/);
  assert.match(await read('2026-10-20-pay-acme-health-invoice'), /^---\ntitle: Pay the Acme Health invoice\n/);
  await expect(panel.locator('.task-notes')).toContainText('Ask about the discount.');
  await page.screenshot({ path: path.join(repo, 'tasks-note.png') });
  await page.getByRole('button', { name: 'Close file preview' }).click();

  // The board: columns by status, a drag changes the status, a click opens the task in the panel.
  await panel.locator('.task-back').click();
  await panel.getByRole('button', { name: 'Open the task board' }).click();
  const board = page.getByRole('region', { name: 'Task board' });
  await expect(board.locator('.task-column.todo .task-card-title').nth(0)).toHaveText('Answer the plumber');
  await expect(board.locator('.task-column.todo .task-card-title').nth(1)).toHaveText('Pay the Acme Health invoice');
  await expect(board.locator('.task-column.done .task-card-title')).toHaveText(['Book the dentist']);
  await board.getByRole('button', { name: 'Show 1 older' }).click();
  await expect(board.locator('.task-column.done .task-card-title')).toHaveText(['Book the dentist', 'Renew passport']);
  const plumber = (await readdir(tasks)).find(name => name.endsWith('-answer-the-plumber.md')).slice(0, -3);
  await board.locator('.task-card', { hasText: 'Answer the plumber' }).dragTo(board.locator('.task-column.doing'));
  await expect.poll(() => read(plumber)).toMatch(/status: doing\n/);
  await expect(board.locator('.task-column.doing .task-card-title')).toHaveText(['Answer the plumber']);
  await page.screenshot({ path: path.join(repo, 'tasks-board.png') });
  await board.locator('.task-card', { hasText: 'Pay the Acme Health invoice' }).click();
  await expect(panel.getByLabel('Task title')).toHaveValue('Pay the Acme Health invoice');

  // A project card: its open-task count on the home grid, its Tasks tab, links in its pages.
  await page.evaluate(() => { location.hash = ''; });
  await expect(page.locator('.entity-card[data-entity="home-move"] .card-tasks')).toHaveText('1 open task');
  await page.evaluate(() => { location.hash = '#/home-move/0'; });
  await expect(page.getByRole('tab', { name: 'Tasks1' })).toBeVisible();
  assert.equal(await page.getByRole('tab', { name: /^Tasks/ }).count(), 1);
  await page.locator('.mak-markdown').getByRole('link', { name: 'the library task' }).click();
  await expect(panel.getByLabel('Task title')).toHaveValue('Sign the library form');
  await page.getByRole('tab', { name: 'Wiki' }).click();
  await page.frameLocator('.content iframe').getByRole('link', { name: 'Invoice task' }).click();
  await expect(panel.getByLabel('Task title')).toHaveValue('Pay the Acme Health invoice');
  await page.getByRole('tab', { name: 'Tasks1' }).click();
  const cardBoard = page.getByRole('region', { name: 'Tasks of Home Move' });
  await expect(cardBoard.locator('.task-card-title')).toHaveText(['Pay the Acme Health invoice']);
  await cardBoard.getByLabel('New task title').fill('Order the paint');
  await cardBoard.getByLabel('New task title').press('Enter');
  await expect(cardBoard.locator('.task-column.todo .task-card-title')).toHaveText(['Pay the Acme Health invoice', 'Order the paint']);
  assert.match(await read((await readdir(tasks)).find(name => name.endsWith('-order-the-paint.md')).slice(0, -3)), /project: home-move\n/);
  await expect(page.getByRole('tab', { name: 'Tasks2' })).toBeVisible();
  await page.screenshot({ path: path.join(repo, 'tasks-card.png') });
  // The paired phone: open tasks, ticking one off, its notes, a quick add.
  await service.mobile.enable();
  const qr = await service.mobile.newPairing();
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const phone = await phoneContext.newPage(); phone.on('pageerror', error => errors.push(error.message));
  const pending = await (await phoneContext.request.post(`${service.mobile.origin}/mobile/api/pair`, { data: { token: new URL(qr.url).hash.slice(6), name: 'Task phone' }, headers: { Origin: service.mobile.origin } })).json();
  await service.mobile.approve(pending.id);
  assert.equal((await phoneContext.request.post(`${service.mobile.origin}/mobile/api/pair/finish`, { data: pending, headers: { Origin: service.mobile.origin } })).status(), 200);
  await phone.goto(`${service.mobile.origin}/mobile/`);
  await phone.getByRole('button', { name: 'Tasks', exact: true }).click();
  const list = phone.locator('.mobile-tasks');
  await expect(list.getByRole('region', { name: 'Today' })).toContainText('Answer the plumber');
  await list.getByRole('button', { name: /Pay the Acme Health invoice/ }).click();
  await expect(list.locator('.mobile-task-detail')).toContainText('USD 100.00');
  await list.getByRole('checkbox', { name: 'Finish Answer the plumber' }).click();
  await expect.poll(() => read(plumber)).toMatch(/status: done\n/);
  await list.getByLabel('New task title').fill('Buy stamps');
  await list.getByLabel('New task title').press('Enter');
  await expect(list).toContainText('Buy stamps');
  const before = await read(plumber);
  const refused = await phoneContext.request.post(`${service.mobile.origin}/mobile/api/tasks/update`, { data: { id: plumber, fields: { project: 'space-game', title: 'Hijacked' } }, headers: { Origin: service.mobile.origin } });
  assert.equal(refused.status(), 200);
  assert.match(await read(plumber), /title: Answer the plumber\n/, 'the phone changes only status, date and review');
  assert.equal(await read(plumber), before);
  assert.equal(await list.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
  await phone.screenshot({ path: path.join(repo, 'tasks-phone.png') });
  assert.equal(await read('2026-10-22-broken'), '---\ntitle: "never closed\n---\n');
  assert.deepEqual(errors, []);
  console.log(`Tasks panel passed: groups, count, quick add, finish, detail fields, review, live agent change, filters, note preview and inline edit, board and drag, card tab and count, task links in Markdown and reports, the phone list. Screenshots: ${repo}`);
} finally { await browser?.close(); await service?.close(); }
