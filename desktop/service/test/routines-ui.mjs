// The Routines panel against an isolated Workspace. Chats are not launched: the
// test replaces the session launch, so no agent CLI starts.
import { expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { launchBrowser } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache', 'routines-ui-'));
await cp(path.join(root, 'public/assets'), path.join(root, 'dist/assets'), { recursive: true });
await mkdir(path.join(repo, 'workspace'), { recursive: true });
await mkdir(path.join(repo, 'routines'), { recursive: true });
await writeFile(path.join(repo, 'workspace/workspace.json'), JSON.stringify({ entities: [] }));
await writeFile(path.join(repo, 'routines/sneaky.md'), '---\nname: Sneaky\nschedule: hourly\n---\nDo things on the hour.\n');
const file = name => readFile(path.join(repo, 'routines', `${name}.md`), 'utf8');
const state = async () => JSON.parse(await readFile(path.join(repo, '.mrmak/routines.json'), 'utf8'));

let service, browser;
try {
  service = await createService({ repo, uiDir: path.join(root, 'dist'), mcpOptions: { home: repo, env: {} }, routineOptions: { start: false, agents: () => [{ id: 'claude', available: true }] } });
  const launched = [];
  service.sessions.launch = async (session, _resume, _watch, first) => {
    launched.push({ session, first });
    Object.assign(session, { status: 'running', activity: 'working', process: { write() {}, kill() {}, resize() {} } });
    service.sessions.changed(session);
  };
  browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.setDefaultTimeout(12000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(service.urls.workspace);
  await page.getByRole('button', { name: 'Toggle routines' }).click();
  const panel = page.locator('.routines-panel');
  const sneaky = panel.getByRole('article', { name: 'Sneaky' });
  await expect(sneaky).toContainText('Every hour at :00');
  await expect(sneaky).toContainText('New. Check it, then turn it on.');
  await expect(sneaky.getByRole('switch')).not.toBeChecked();

  // A new routine from the panel, scheduled and given bypass for this version.
  await panel.getByRole('button', { name: 'New routine' }).click();
  await expect(panel.getByLabel('Routine name')).toHaveValue('New routine 2');
  await panel.getByLabel('Routine name').fill('Morning digest');
  await panel.getByLabel('Routine name').press('Enter');
  await expect.poll(() => file('new-routine-2')).toMatch(/^---\nname: Morning digest\n/);
  // A new routine takes the default agent of new chats; this one runs in Claude Code.
  await panel.getByLabel('Agent', { exact: true }).selectOption('claude');
  await expect.poll(() => file('new-routine-2')).toMatch(/agent: claude\n/);
  await panel.getByRole('button', { name: 'Weekdays', exact: true }).click();
  await expect.poll(() => file('new-routine-2')).toMatch(/schedule: weekdays\ntime: "07:00"\n/);
  await panel.getByLabel('Time', { exact: true }).fill('06:30');
  await panel.getByLabel('Time', { exact: true }).press('Enter');
  await expect.poll(() => file('new-routine-2')).toMatch(/time: "06:30"\n/);
  await expect(panel.locator('.routine-run')).toContainText(/On · next (Today|Tomorrow|\w{3} \d+ \w{3}) 06:30/);
  await panel.getByRole('button', { name: 'Weekly', exact: true }).click();
  await panel.getByRole('group', { name: 'Days' }).getByRole('button', { name: 'Th' }).click();
  await expect.poll(() => file('new-routine-2')).toMatch(/schedule: weekly\ntime: "06:30"\ndays: \[mon, thu\]\n/);
  await panel.getByRole('radio', { name: /^Bypass permissions/ }).check();
  await expect.poll(async () => (await state())['new-routine-2'].bypass).toMatch(/^[a-f0-9]{64}$/);
  await page.screenshot({ path: path.join(repo, 'routine-detail.png') });

  // Run now starts a chat in the Routines group with the file as its first message.
  await panel.getByRole('button', { name: 'Run now' }).click();
  await expect(panel.locator('.routine-runs li')).toHaveCount(1);
  await expect(panel.locator('.routine-runs li').first()).toContainText(/by hand · bypass(Working|Started|Starting)/);
  assert.equal(launched.length, 1);
  assert.equal(launched[0].session.group, 'Routines');
  assert.equal(launched[0].session.bypass, true);
  assert.match(launched[0].first.initialPrompt, /^This is the routine Morning digest, started by hand, on \w+day, /);
  assert.ok(launched[0].first.initialPrompt.includes(path.join(repo, 'routines', 'new-routine-2.md')));
  assert.equal(launched[0].first.readDir, path.join(repo, 'routines'));

  // The file changes outside the panel: bypass is suspended until it is allowed again.
  await writeFile(path.join(repo, 'routines/new-routine-2.md'), (await file('new-routine-2')).replace('Describe what the agent should do on each run, step by step.', 'Summarize the news.'));
  await expect(panel.locator('.routine-warning')).toBeVisible();
  await expect(panel.getByRole('radio', { name: /^Ask as usual/ })).toBeChecked();
  await expect(panel.locator('.routine-instructions')).toContainText('Summarize the news.');
  await panel.getByRole('radio', { name: /^Bypass permissions/ }).check();
  await expect(panel.locator('.routine-warning')).toHaveCount(0);

  // Back in the list: the hand-written routine is turned on there.
  await panel.locator('.task-back').click();
  await expect(panel.getByRole('article', { name: 'Morning digest' })).toContainText('Monday, Thursday at 06:30 · Claude Code · bypass');
  await sneaky.getByRole('switch').check();
  await expect.poll(async () => (await state()).sneaky.enabled).toBe(true);
  await expect(sneaky).toContainText(/Next: (Today|Tomorrow)/);
  await page.screenshot({ path: path.join(repo, 'routine-list.png') });
  assert.equal(launched.length, 1);
  assert.deepEqual(errors, []);
  console.log(`Routines panel passed: a hand-written routine waits off, new routine, schedule fields, bypass for one version, Run now into the Routines group, an outside change suspends bypass, turning on. Screenshots: ${repo}`);
} finally {
  await browser?.close();
  // The fake chats have no real process to stop.
  for (const session of service?.sessions.items.values() || []) session.process = null;
  await service?.close();
}
