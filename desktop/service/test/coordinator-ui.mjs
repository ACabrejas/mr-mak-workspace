// Mr. Mak's coordinator panel: provider and model, their choice, the Runtime tab, and the two ways
// Mr. Mak shows in the Chats window (its own panel, or the first entry of the chat list).
// Codex and Claude Code are stand-in processes; terminals are fakes. No account, microphone, model or user chat is used.
import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { copyFile, cp, mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../server.mjs';
import { launchBrowser, desktopAuth } from './browser.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fake = fileURLToPath(new URL('./fixtures/fake-codex-app-server.mjs', import.meta.url));
const fakeClaude = fileURLToPath(new URL('./fixtures/fake-claude-cli.mjs', import.meta.url));
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache/coordinator-ui-'));
const uiDir = path.join(repo, 'ui');
await cp(path.join(root, 'dist'), uiDir, { recursive: true });
for (const name of ['mak-nose.svg', 'mak-nose-chats.svg']) await copyFile(path.join(root, 'public/assets', name), path.join(uiDir, 'assets', name));
const chats = [['Director', 'Studio'], ['Network', 'Studio'], ['Animator', null], ['Combat', 'Dungeon']].map(([name, group], tabOrder) => ({
  id: `c-${tabOrder}`, name, group, tabOrder, agent: 'codex', cwd: repo, nativeId: null, hasConversation: false, open: true, pinned: false, status: 'stopped', createdAt: '2026-11-04T08:00:00Z', updatedAt: `2026-11-04T08:0${tabOrder}:00Z`, cols: 80, rows: 24,
}));
await mkdir(path.join(repo, 'workspace'));
await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
await mkdir(path.join(repo, '.mrmak'));
await writeFile(path.join(repo, '.mrmak/sessions.json'), JSON.stringify(chats));
await writeFile(path.join(repo, '.mrmak/settings.json'), JSON.stringify({ chatTabsLayout: 'top' }));
let service, browser;
try {
  service = await createService({ repo, uiDir, mcpOptions: { home: repo, env: {} }, coordinatorOptions: { command: () => ({ file: process.execPath, args: [fake] }), claudeCommand: () => ({ file: process.execPath, args: [fakeClaude] }), available: () => true } });
  service.sessions.launch = session => {
    session.status = 'running'; session.restoreError = null;
    let onExit;
    session.process = { resize() {}, write() {}, onExit(callback) { onExit = callback; return { dispose() {} }; }, kill() { session.process = null; session.status = 'stopped'; onExit?.(); } };
    service.sessions.changed(session);
  };
  // Every request goes to the coordinator's model, none to a local shortcut.
  service.quick.ask = async () => null;
  const boot = async () => (await fetch(service.origin + '/api/bootstrap', { headers: { Authorization: `Bearer ${service.token}` } })).json();
  const sent = async text => (await service.coordinator.rpc('test/calls', {})).calls.filter(item => item.method === 'turn/start' && item.request === text);
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  await desktopAuth(context, service.urls.workspace);
  await context.addInitScript(() => {
    window.fixtureMicRequests = 0;
    MediaDevices.prototype.getUserMedia = async () => { window.fixtureMicRequests++; throw new DOMException('Permission denied', 'NotAllowedError'); };
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const shot = name => page.screenshot({ path: path.join(repo, `${name}.png`) });

  const floating = page.locator('section.voice-panel'), slot = page.locator('section.mak-slot'), panel = page.locator('.mak-panel');
  const entry = page.locator('[data-mak-entry]');
  const line = page.locator('.coordinator-line'), detail = page.locator('.coordinator-detail');
  const input = page.getByRole('textbox', { name: 'Message Mr. Mak' });
  const makTab = name => page.getByRole('tablist', { name: 'Mr. Mak' }).getByRole('tab', { name, exact: true });
  const modelList = detail.getByRole('radiogroup', { name: 'Coordinator model' });
  const radio = name => modelList.getByRole('radio', { name: new RegExp(`^${name}`) });
  const providerChoice = name => detail.getByRole('radiogroup', { name: 'Coordinator provider' }).getByRole('radio', { name, exact: true });
  const exchanges = page.locator('.mak-exchange');
  const chatTab = name => page.locator('.chat-tab').filter({ has: page.locator('.chat-tab-name', { hasText: new RegExp(`^${name}$`) }) }).first();
  const chatNames = () => page.locator('.chat-tabs .chat-tab-name').allTextContents();
  const firstInRow = () => page.locator('.chat-tabs-row > *').first().evaluate(node => node.hasAttribute('data-mak-entry') ? 'mak' : node.className);
  const box = async locator => { const value = await locator.boundingBox(); assert.ok(value, 'the element is visible'); return value; };
  const centre = async locator => { const value = await box(locator); return { x: value.x + value.width / 2, y: value.y + value.height / 2 }; };
  async function drag(from, to) {
    await page.mouse.move(from.x, from.y); await page.mouse.down();
    for (let step = 1; step <= 12; step++) await page.mouse.move(from.x + (to.x - from.x) * step / 12, from.y + (to.y - from.y) * step / 12);
    await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(200);
  }
  async function ask(text, answer) {
    await input.fill(text); await input.press('Enter');
    await expect(exchanges.last().locator('.caption.user')).toContainText(text);
    if (answer) await expect(exchanges.last().locator('.caption.assistant')).toContainText(answer);
  }
  async function expectBottomOnFirstFrame(control) {
    await page.evaluate(() => {
      window.firstCoordinatorFrame = new Promise(resolve => {
        function inspect() {
          const box = document.querySelector('.mak-panel .voice-messages');
          if (!box?.clientHeight) { requestAnimationFrame(inspect); return; }
          resolve({ overflow: box.scrollHeight - box.clientHeight, gap: box.scrollHeight - box.clientHeight - box.scrollTop });
        }
        requestAnimationFrame(inspect);
      });
    });
    await control.click();
    const frame = await page.evaluate(() => window.firstCoordinatorFrame);
    assert.ok(frame.overflow > 100, 'the transcript is long enough to scroll');
    assert.ok(frame.gap <= 2, `first visible frame was ${frame.gap}px from the bottom`);
  }

  // ───────── The separate panel: what it has always been, with a third tab and the model line.
  await page.goto(service.urls.chats);
  await chatTab('Animator').waitFor();
  await expect(entry).toHaveCount(0);
  await page.getByRole('button', { name: 'Toggle conversation' }).click();
  await expect(floating).toBeVisible();
  await expect(panel).toHaveCount(1);
  for (const name of ['Conversation', 'Activity', 'Runtime']) await expect(makTab(name)).toBeVisible();
  await expect(makTab('Terminal')).toHaveCount(0);

  // Nothing has run: the provider is named, the model is not. No exact model stands in for an unresolved default.
  await expect(line).toContainText('Codex'); await expect(line).toContainText('Codex default'); await expect(line).toContainText('not started yet');
  assert.doesNotMatch(await line.innerText(), /alpha|beta/i);

  // The third tab is honest about what it is.
  await makTab('Runtime').click();
  const runtime = page.locator('.mak-runtime');
  await expect(runtime.locator('.mak-runtime-note')).toContainText('Not a terminal.');
  await expect(runtime).toContainText('Mr. Mak\'s coordinator is the Codex CLI running as an app-server. It exchanges JSON messages on its standard streams and has no shell to show or type into.');
  await expect(runtime).toContainText('Not running. Codex starts with Mr. Mak\'s first request');
  await expect(runtime).toContainText('Nothing has run since Mr. Mak started.');
  assert.equal(await runtime.locator('input, textarea, [contenteditable], .xterm').count(), 0, 'the record is read-only and no terminal is drawn');
  await makTab('Conversation').click();

  // The choice: provider, saved choice, running model and voice are four separate things.
  await line.click();
  await expect(detail).toBeVisible();
  await expect(radio('Beta 2')).toBeVisible();
  await expect(detail).toContainText('ChatGPT Plus sign-in');
  await expect(providerChoice('Codex')).toHaveAttribute('aria-checked', 'true');
  await expect(providerChoice('Claude Code')).toHaveAttribute('aria-checked', 'false');
  await expect(detail).toContainText('Each provider is its own program on its own sign-in: Codex on your ChatGPT plan, Claude Code on your Claude plan. Neither plan covers the other');
  await expect(detail).toContainText('Nothing yet');
  await expect(detail).toContainText('Codex names the model when Mr. Mak\'s first request starts.');
  await expect(detail).toContainText('So far: Alpha 1 (the default of Codex\'s model list).');
  await expect(detail).toContainText('OpenAI Live · gpt-live-1');
  assert.doesNotMatch(await detail.innerText(), /private@example\.com|Private Workspace|user-private-1/);
  assert.equal(await modelList.getByRole('radio').count(), 9, 'the Codex default and the eight models Codex lists');
  await expect(modelList.getByRole('radio', { name: /Hidden 9/ })).toHaveCount(0);
  await expect(radio('Codex default')).toHaveAttribute('aria-checked', 'true');
  await expect(radio('Quiet 3')).toBeDisabled();
  await expect(radio('Quiet 3')).toContainText('Offers neither medium nor high reasoning');
  await expect(radio('Medium 4')).toContainText('No image input');
  await expect(detail.getByRole('button', { name: 'High', exact: true })).toBeEnabled();
  await shot('panel-choice-before');

  // The first request starts Codex's conversation; the running model is then the one Codex names.
  await ask('first question', 'Answer from alpha-1 at medium reasoning.');
  const formattedReply = exchanges.first().locator('.caption.assistant');
  await expect(formattedReply.locator('strong')).toHaveText('Review ready');
  await expect(formattedReply.locator('li')).toHaveText('First item');
  await expect(formattedReply.getByRole('table')).toContainText('Done');
  await expect(line).toContainText('Codex default · Alpha 1');
  await expect(line).not.toContainText('not started yet');
  await expect(detail).toContainText('Alpha 1 through openai');

  // A choice made while a request runs: the request is left alone, the next one uses the new model.
  await input.fill('slow request'); await input.press('Enter');
  await expect(page.locator('.voice-working')).toBeVisible();
  await radio('Beta 2').click();
  await expect(detail.locator('.coordinator-note')).toContainText('The request that is running finishes on Alpha 1. Mr. Mak\'s next request runs on Beta 2, in the same conversation.');
  await expect(detail.locator('.coordinator-pending')).toContainText('The next request switches to Beta 2');
  await expect(line).toContainText('Beta 2 from the next request');
  await expect(radio('Beta 2')).toHaveAttribute('aria-checked', 'true');
  await expect(exchanges.last().locator('.caption.assistant')).toContainText('Answer from alpha-1 at medium reasoning.');
  await ask('after the change', 'Answer from beta-2 at medium reasoning.');
  await expect(line).toContainText('Beta 2'); await expect(line).not.toContainText('from the next request');
  await expect(radio('Beta 2')).toContainText('running');

  // Reasoning is the coordinator's own setting, within what the model offers.
  await detail.getByRole('button', { name: 'High', exact: true }).click();
  await expect(line).toContainText('high reasoning');
  await ask('with more reasoning', 'Answer from beta-2 at high reasoning.');
  await radio('Medium 4').click();
  await expect(line).toContainText('medium reasoning');
  await expect(detail.getByRole('button', { name: 'High', exact: true })).toBeDisabled();
  await radio('Beta 2').click();
  await expect(detail.locator('.coordinator-note')).toContainText('Saved.');

  // A model Codex lists and then refuses: the request is answered, the conversation is kept, the refusal is shown.
  await radio('Ghost 0').click();
  await expect(line).toContainText('Ghost 0 from the next request');
  await ask('after a refused model', 'Answer from beta-2 at medium reasoning.');
  await expect(detail.locator('.coordinator-alert')).toContainText('Codex did not accept Ghost 0');
  await expect(detail.locator('.coordinator-alert')).toContainText('Mr. Mak answered on Beta 2 and stays there until you choose again.');
  await expect(line).toContainText('Ghost 0 refused');
  await expect(radio('Ghost 0')).toContainText('refused');
  assert.equal(await exchanges.count(), 5, 'the conversation is whole');
  assert.equal((await sent('after a refused model')).length, 2, 'the refused request ran once more, on the working model');
  // With the choice open over a long conversation, the floating panel still fits the window and the composer is in reach.
  const composer = await box(page.locator('.voice-compose')), frame = await box(floating);
  assert.ok(frame.y >= 0 && frame.y + frame.height <= 860 && composer.y + composer.height <= 860, 'the floating panel stays inside the window');
  await shot('panel-choice-refused');
  await radio('Beta 2').click();
  await expect(detail.locator('.coordinator-alert')).toHaveCount(0);

  // The Runtime tab now holds the record of all that, and nothing that was said.
  await makTab('Runtime').click();
  await expect(runtime).toContainText('Codex CLI 9.8.7');
  await expect(runtime).toContainText('Sandbox read-only · approvals never · shell tool off');
  await expect(runtime).toContainText('1,200 tokens in the last request of 400,000');
  const record = runtime.locator('.mak-runtime-log');
  for (const text of ['has no terminal', 'Conversation started on alpha-1 (the Codex default)', 'Model changed from alpha-1 to beta-2, from this request on.', 'Codex did not accept ghost-0', 'Reply written']) await expect(record).toContainText(text);
  const written = await runtime.innerText();
  for (const said of ['first question', 'after the change', 'Answer from', 'SECRET-TOKEN', 'private@example.com']) assert.ok(!written.includes(said), `the record must not contain "${said}"`);
  await shot('panel-runtime');
  await makTab('Conversation').click();
  await line.click();
  await expect(detail).toHaveCount(0);
  const messageScroll = panel.locator('.voice-messages');
  await messageScroll.evaluate(node => { node.scrollTop = 0; });
  const toggleConversation = page.getByRole('button', { name: 'Toggle conversation' });
  await toggleConversation.click();
  await expect(floating).toBeHidden();
  await expectBottomOnFirstFrame(toggleConversation);

  // ───────── In Chats: the same panel becomes the first entry of the chat list and a page of the main area.
  await input.fill('a draft that must survive');
  await input.evaluate(element => { element.dataset.kept = 'yes'; });
  await page.getByRole('button', { name: 'Show Mr. Mak in the chat list' }).click();
  await expect(entry).toBeVisible();
  await expect(slot).toBeVisible();
  await expect(floating).toBeHidden();
  await expect(panel).toHaveCount(1);
  await expect(slot.locator('.mak-panel')).toHaveCount(1);
  assert.equal((await boot()).settings.coordinatorPresentation, 'chats');
  assert.equal(await input.inputValue(), 'a draft that must survive');
  assert.equal(await input.getAttribute('data-kept'), 'yes', 'it is the same panel, moved, not a second one');
  assert.equal(await exchanges.count(), 5);
  await expect(entry).toHaveAttribute('aria-pressed', 'true');
  assert.equal(await firstInRow(), 'mak', 'Mr. Mak is first in the row');
  await expect(formattedReply.locator('strong')).toBeVisible();
  await expect(formattedReply.getByRole('table')).toBeVisible();
  assert.equal(await page.locator('.chat-tab-group [data-mak-entry], .chat-tabs [data-mak-entry]').count(), 0, 'and outside every group and the list of tabs');
  assert.equal(await page.locator('.chat-tabs [data-chat-tab]').count(), 4);
  assert.equal(await page.locator('.chat-tab.selected').count(), 0, 'no chat is shown as selected under Mr. Mak\'s page');
  for (const name of ['Conversation', 'Activity', 'Runtime']) await expect(makTab(name)).toBeVisible();
  await expect(line).toContainText('Beta 2');
  // No worker controls come with the place: no chat header, options, terminal or close button.
  assert.equal(await page.locator('.chat-body .chat-context, .chat-body .xterm, .chat-body .chat-options').count(), 0);
  assert.equal(await entry.locator('.chat-tab-close, [aria-label^="Close"]').count(), 0);
  await expect(page.getByRole('button', { name: 'Hide Mr. Mak\'s panel' })).toHaveCount(0);
  await shot('in-chats-top');

  // A request in flight when the presentation changes is one request, answered once.
  await input.fill('slow request two'); await input.press('Enter');
  await expect(page.locator('.voice-working')).toBeVisible();
  await page.getByRole('button', { name: 'Show Mr. Mak as a separate panel' }).click();
  await expect(floating).toBeVisible(); await expect(slot).toHaveCount(0); await expect(entry).toHaveCount(0);
  await expect(page.locator('.voice-working')).toBeVisible();
  await page.getByRole('button', { name: 'Show Mr. Mak in the chat list' }).click();
  await expect(slot).toBeVisible();
  await expect(exchanges).toHaveCount(6);
  await expect(exchanges.last().locator('.caption.user')).toContainText('slow request two');
  await expect(exchanges.last().locator('.caption.assistant')).toContainText('Answer from beta-2 at medium reasoning.');
  assert.equal((await sent('slow request two')).length, 1, 'changing the presentation sent nothing twice');
  assert.equal(await input.inputValue(), '', 'the sent message left the composer once');
  assert.equal((await service.coordinator.rpc('test/calls', {})).calls.filter(item => item.method === 'thread/start').length, 1, 'one coordinator runtime, one conversation');

  // Choosing a chat shows the chat; Mr. Mak stays first, and comes back as it was.
  await input.fill('kept while another chat is open');
  await messageScroll.evaluate(node => { node.scrollTop = 0; });
  await chatTab('Animator').click();
  await expect(slot).toHaveCount(0);
  await expect(page.locator('.chat-context')).toBeVisible();
  await expect(chatTab('Animator')).toHaveClass(/selected/);
  await expect(entry).toHaveAttribute('aria-pressed', 'false');
  await expect(panel).toHaveCount(0);
  await expectBottomOnFirstFrame(entry);
  await expect(slot).toBeVisible();
  assert.equal(await input.inputValue(), 'kept while another chat is open');
  assert.equal(await input.getAttribute('data-kept'), 'yes');

  // The entry cannot be moved, grouped, given a chat's menu or closed.
  const order = await chatNames();
  await entry.click({ button: 'right' });
  await expect(page.locator('.tab-menu')).toHaveCount(0);
  await drag(await centre(entry), await centre(page.locator('.chat-tab-group[data-chat-group="Studio"] .chat-group-chip')));
  await drag(await centre(chatTab('Animator')), await centre(entry));
  assert.deepEqual(await chatNames(), order, 'no drag to or from Mr. Mak moves anything');
  assert.equal(await firstInRow(), 'mak');
  assert.equal(await page.locator('.chat-tab-group [data-mak-entry]').count(), 0);
  await chatTab('Animator').click({ button: 'right' });
  const menu = page.locator('.tab-menu');
  await menu.waitFor();
  assert.doesNotMatch(await menu.innerText(), /Mr\. Mak/);
  await page.keyboard.press('Escape');
  await entry.click();
  await expect(slot).toBeVisible();
  // The shortcut that closes the chat in view closes nothing while Mr. Mak is in view.
  await page.locator('.mak-panel header').click();
  await page.keyboard.press('Control+Shift+W');
  await page.waitForTimeout(300);
  await expect(slot).toBeVisible();
  let state = await boot();
  assert.deepEqual(state.sessions.filter(item => item.open).map(item => [item.name, item.group || null]), [['Director', 'Studio'], ['Network', 'Studio'], ['Animator', null], ['Combat', 'Dungeon']], 'every chat is open, in its group, in order');
  assert.equal(state.coordinator, 'idle');
  // Grouping by project regroups the chats around it, never it.
  await page.getByRole('button', { name: 'Group tabs by project' }).click();
  await page.waitForTimeout(300);
  assert.equal(await firstInRow(), 'mak');
  assert.equal(await page.locator('.chat-tab-group [data-mak-entry]').count(), 0);
  await page.getByRole('button', { name: 'Group tabs by project' }).click();

  // An answer that arrives while a chat is in view marks the entry until Mr. Mak is opened.
  await chatTab('Combat').click();
  await expect(entry.locator('.mak-entry-unread')).toHaveCount(0);
  const background = await fetch(service.origin + '/api/coordinator', { method: 'POST', headers: { Authorization: `Bearer ${service.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'background-operation-1', text: 'asked from elsewhere' }) });
  assert.equal((await background.json()).status, 'completed');
  await expect(entry.locator('.mak-entry-unread')).toBeVisible();
  await expect(chatTab('Combat')).toHaveClass(/selected/);
  await entry.click();
  await expect(entry.locator('.mak-entry-unread')).toHaveCount(0);
  assert.equal(await exchanges.count(), 7);

  // The side layout: still first, above the list, which scrolls under it.
  await page.getByRole('button', { name: 'Chats in a side panel' }).click();
  const sidebar = page.locator('.chat-sidebar');
  await sidebar.waitFor();
  assert.deepEqual(await sidebar.locator(':scope > *').evaluateAll(nodes => nodes.map(node => node.hasAttribute('data-mak-entry') ? 'mak' : node.className.split(' ')[0])), ['chat-tab-actions', 'mak', 'chat-tabs']);
  await expect(slot).toBeVisible();
  assert.equal(await input.getAttribute('data-kept'), 'yes');
  assert.equal(await input.inputValue(), 'kept while another chat is open');
  await shot('in-chats-side');
  await page.getByRole('button', { name: 'Chats in a side panel' }).click();
  await page.locator('.chat-tabs-row').waitFor();

  // Voice stays one control, in the window's header, and opens Mr. Mak's page.
  await chatTab('Director').click();
  await expect(page.getByRole('button', { name: 'Start voice', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Start voice', exact: true }).click();
  await expect(slot).toBeVisible();
  await slot.getByRole('alert').filter({ hasText: 'Permission denied' }).waitFor();
  assert.equal(await page.evaluate(() => window.fixtureMicRequests), 1, 'one voice connection was attempted');
  await page.getByRole('button', { name: 'Dismiss voice error' }).click();
  // The header button goes back to the chat and returns.
  await page.getByRole('button', { name: 'Toggle conversation' }).click();
  await expect(slot).toHaveCount(0); await expect(chatTab('Director')).toHaveClass(/selected/);
  await page.getByRole('button', { name: 'Toggle conversation' }).click();
  await expect(slot).toBeVisible();

  // The choice of presentation and of model outlives the window.
  await page.reload();
  await chatTab('Animator').waitFor();
  await expect(entry).toBeVisible();
  assert.equal(await firstInRow(), 'mak');
  await expect(slot).toHaveCount(0);
  await entry.click();
  await expect(slot).toBeVisible();
  assert.equal(await exchanges.count(), 7, 'the conversation is the service\'s, not the window\'s');
  await expect(line).toContainText('Beta 2');

  // ───────── The Workspace window keeps the panel, shares the conversation, and holds the setting.
  const workspace = await context.newPage(); workspace.setDefaultTimeout(10000);
  workspace.on('pageerror', error => errors.push(error.message));
  await workspace.goto(service.urls.workspace);
  await workspace.getByRole('button', { name: 'Toggle conversation' }).click();
  await expect(workspace.locator('section.voice-panel')).toBeVisible();
  await expect(workspace.locator('[data-mak-entry]')).toHaveCount(0);
  assert.equal(await workspace.locator('.mak-exchange').count(), 7);
  await expect(workspace.locator('.coordinator-line')).toContainText('Beta 2');
  await expect(workspace.getByRole('button', { name: /Show Mr\. Mak (in the chat list|as a separate panel)/ })).toHaveCount(0);
  for (const name of ['Conversation', 'Activity', 'Runtime']) await expect(workspace.getByRole('tablist', { name: 'Mr. Mak' }).getByRole('tab', { name, exact: true })).toBeVisible();
  await workspace.getByRole('button', { name: 'Toggle conversation' }).click();
  await workspace.locator('.files-rail .rail-tool').filter({ hasText: 'Settings' }).click();
  const where = workspace.getByLabel('Where Mr. Mak shows in the Chats window');
  await expect(where).toHaveValue('chats');
  await workspace.screenshot({ path: path.join(repo, 'workspace-settings.png') });
  await where.selectOption('dock');
  // The Chats window follows at once: Mr. Mak was in view there, so its panel is open.
  await expect(entry).toHaveCount(0);
  await expect(floating).toBeVisible();
  assert.equal(await exchanges.count(), 7);
  assert.equal((await boot()).settings.coordinatorPresentation, 'dock');
  // With the separate panel, choosing a chat leaves the panel where it is.
  await chatTab('Combat').click();
  await expect(floating).toBeVisible();
  await page.getByRole('button', { name: 'Hide Mr. Mak\'s panel' }).click();
  await expect(floating).toBeHidden();
  state = await boot();
  assert.equal(state.sessions.filter(item => item.open).length, 4, 'hiding the panel closed nothing');
  assert.equal((await service.coordinator.rpc('test/calls', {})).calls.filter(item => item.method === 'thread/start').length, 1, 'still one coordinator conversation');
  assert.equal(service.coordinator.status().running.model, 'beta-2');

  // ───────── Claude Code as the coordinator: another program, another sign-in, the same conversation list.
  await page.getByRole('button', { name: 'Toggle conversation' }).click();
  await expect(floating).toBeVisible();
  await line.click();
  await expect(providerChoice('Codex')).toHaveAttribute('aria-checked', 'true');
  await providerChoice('Claude Code').click();
  await expect(detail.locator('.coordinator-note')).toContainText('Mr. Mak\'s next request goes to Claude Code, in a new conversation; the last requests are passed along.');
  await expect(providerChoice('Claude Code')).toHaveAttribute('aria-checked', 'true');
  assert.equal((await boot()).settings.coordinatorProvider, 'claude');
  // Its own models, from its own list: none of Codex's, and its default is not yet a named model.
  await expect(radio('Fable 9.2')).toBeVisible();
  await expect(radio('Beta 2')).toHaveCount(0);
  await expect(radio('Claude Code default')).toHaveAttribute('aria-checked', 'true');
  await expect(detail).toContainText('Claude Max sign-in');
  await expect(detail).toContainText('So far: Opus 9 (what Claude Code applies when no model is chosen).');
  assert.doesNotMatch(await detail.innerText(), /private@example\.com|Private Org/);
  await expect(line).toContainText('Claude Code');
  await radio('Fable 9.2').click();
  await expect(radio('Fable 9.2')).toHaveAttribute('aria-checked', 'true');
  await ask('now to Claude Code', 'Answer from claude-fable-9-2 at medium reasoning.');
  assert.equal(await exchanges.count(), 8, 'one list of requests, whichever program answers');
  await expect(line).toContainText('Fable 9.2');
  await expect(radio('Fable 9.2')).toContainText('running');
  await expect(detail).toContainText('Fable 9.2 through Anthropic');
  assert.deepEqual({ codex: (await boot()).settings.coordinatorModel, claude: (await boot()).settings.coordinatorClaudeModel }, { codex: 'beta-2', claude: 'fable' }, 'each provider keeps its own model');
  await makTab('Runtime').click();
  await expect(runtime).toContainText('Mr. Mak\'s coordinator is Claude Code running in its programmatic mode.');
  await expect(runtime).toContainText('Built-in tools none · permission prompts refused · own settings, plugins and MCP servers not loaded');
  await expect(runtime).toContainText('Claude Code 9.9.1');
  for (const entry of ['Mr. Mak\'s coordinator is now Claude Code. The Codex process was stopped', 'Claude Code process started (Claude Code 9.9.1) in its programmatic mode', 'Model changed from claude-opus-9 to claude-fable-9-2, from this request on.']) await expect(runtime.locator('.mak-runtime-log')).toContainText(entry);
  assert.ok(!(await runtime.innerText()).includes('now to Claude Code'), 'the record holds no message');
  await shot('panel-claude-runtime');
  await makTab('Conversation').click();
  await shot('panel-claude');
  // Back to Codex: its own saved model again, in a new conversation.
  await providerChoice('Codex').click();
  await expect(radio('Beta 2')).toHaveAttribute('aria-checked', 'true');
  await ask('and back to Codex', 'Answer from beta-2 at medium reasoning.');
  assert.equal(await exchanges.count(), 9);
  await expect(line).toContainText('Codex'); await expect(line).toContainText('Beta 2');
  assert.equal(service.coordinator.sides.claude.child, null, 'the Claude Code process was stopped');
  assert.equal((await service.coordinator.sides.codex.models()).length, 8);

  await page.setViewportSize({ width: 390, height: 620 });
  for (const placement of [floating, slot]) {
    if (placement === slot) await page.getByRole('button', { name: 'Show Mr. Mak in the chat list' }).click();
    await expect.poll(async () => {
      const bounds = await box(placement.locator('.mak-panel'));
      return Math.max(0, -bounds.x, bounds.x + bounds.width - 390);
    }, { message: `${placement === floating ? 'Floating' : 'Integrated'} panel horizontal overflow at 390px` }).toBeLessThanOrEqual(1);
    await expect(input).toBeInViewport();
    await expect(placement.getByRole('button', { name: 'Attach images' })).toBeInViewport();
    await expect(placement.getByRole('button', { name: 'Send to Mr. Mak' })).toBeInViewport();
    await expect(placement.locator('.mak-reply').last()).toHaveCSS('font-size', '13.5px');
    await shot(placement === floating ? 'panel-narrow' : 'in-chats-narrow');
  }

  assert.deepEqual(errors, []);
  console.log('Coordinator panel passed: Claude Code chosen as the coordinator and left again, provider and model line, unresolved default, model and effort choice during a request, a refused model, the Runtime record, both presentations with one panel, the protected first entry, shared conversation across windows, voice control, and saved choices.');
  console.log(`Screenshots: ${repo}`);
} finally { await browser?.close(); await service?.close(); }
