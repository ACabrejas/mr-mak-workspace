import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { createService } from '../server.mjs';
import { desktopAuth, launchBrowser } from './browser.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
await mkdir(path.join(root, '.cache'), { recursive: true });
const repo = await mkdtemp(path.join(root, '.cache/observer-ui-'));
process.env.CODEX_HOME = repo;
const timestamp = new Date().toISOString();
const folder = path.join(repo, 'sessions', ...timestamp.slice(0, 10).split('-'));
await mkdir(folder, { recursive: true });
await mkdir(path.join(repo, 'workspace'));
await mkdir(path.join(repo, '.mrmak'));
await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
const owner = randomUUID(), parent = randomUUID(), fork = randomUUID();
const event = type => JSON.stringify({ type: 'event_msg', timestamp, payload: { type } }) + '\n';
async function writeThread(id, forked_from_id) {
  const file = path.join(folder, 'rollout-' + id + '.jsonl');
  const payload = { id, forked_from_id, originator: 'mrmak_chat_' + owner, cwd: repo, source: 'cli' };
  await writeFile(file, JSON.stringify({ type: 'session_meta', payload }) + '\n' + event('task_started'));
  return file;
}
await writeThread(parent);
await writeFile(path.join(repo, '.mrmak/sessions.json'), JSON.stringify([{
  id: owner, nativeId: parent, name: 'Original', agent: 'codex', open: true,
  cwd: repo, createdAt: timestamp, updatedAt: timestamp, hasConversation: true,
}]));
const service = await createService({ repo, uiDir: process.env.MRMAK_TEST_UI || path.join(root, 'dist'), mcpOptions: { home: repo, env: {} } });
let browser;
try {
  service.sessions.launch = () => { throw new Error('Unexpected terminal launch'); };
  service.sessions.observers.busy = () => true;
  if (!service.sessions.observerTimer) service.sessions.observerTimer = setInterval(() => service.sessions.observers.refresh(), 500);
  browser = await launchBrowser();
  const page = await browser.newPage();
  await desktopAuth(page.context(), service.urls.chats);
  await page.goto(service.urls.chats);
  const tabs = page.locator('.chat-tab-select');
  await expect(tabs).toHaveCount(1);
  const file = await writeThread(fork, parent);
  await expect(tabs).toHaveCount(2);
  const row = tabs.filter({ hasText: 'Fork' });
  await row.click();
  await expect(page.locator('.chat-status')).toContainText(fork);
  await expect(page.locator('.agent-count')).toHaveCount(2);
  await appendFile(file, event('task_complete'));
  await expect(page.locator('.agent-count')).toHaveCount(1);
  await expect(row).toHaveAttribute('aria-label', /Connected/);
  await appendFile(file, event('task_started'));
  await expect(page.locator('.agent-count')).toHaveCount(2);
  await page.reload();
  await expect(tabs).toHaveCount(2);
  await page.getByRole('button', { name: /Close Original .*Fork/ }).click();
  await expect(tabs).toHaveCount(1);
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.locator('.history-open').filter({ hasText: 'Fork' }).click();
  await expect(page.locator('.chat-status')).toContainText(fork);
  await expect(page.locator('.conversation-send')).toHaveCount(0);
  await expect(tabs).toHaveCount(2);
  console.log('Live discovery, turn changes, refresh and History passed');
} finally {
  await browser?.close();
  await service.close();
}
