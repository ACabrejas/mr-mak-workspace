import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { Sessions } from '../sessions.mjs';
import { createService } from '../server.mjs';
import { sleep } from '../util.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
async function until(check, timeout = 3500) {
  const end = Date.now() + timeout;
  while (!(await check())) { if (Date.now() > end) throw new Error('Timed out'); await sleep(30); }
}

test('a chat chosen in the Chats window reaches the Workspace window and is not echoed back', async () => {
  await mkdir(path.join(root, '.cache'), { recursive: true });
  const repo = await mkdtemp(path.join(root, '.cache', 'selection-test-'));
  const sessions = await new Sessions(repo, path.join(repo, '.mrmak')).init();
  for (const id of ['chat-a', 'chat-b']) {
    sessions.items.set(id, sessions.make({ id, name: id, agent: 'codex', open: true, status: 'running', createdAt: new Date().toISOString(), cols: 80, rows: 25 }));
  }
  await sessions.close();
  await mkdir(path.join(repo, 'workspace'));
  await mkdir(path.join(repo, 'ui'));
  await writeFile(path.join(repo, 'workspace', 'workspace.json'), '{"entities":[]}');
  await writeFile(path.join(repo, 'ui', 'index.html'), '<html>Selection test</html>');
  const service = await createService({ repo, uiDir: path.join(repo, 'ui') });
  const sockets = [];
  async function connect(surface) {
    const ws = new WebSocket(service.origin.replace('http:', 'ws:') + '/events', { origin: service.origin });
    const messages = [];
    sockets.push(ws); ws.on('message', raw => messages.push(JSON.parse(raw)));
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.send(JSON.stringify({ type: 'auth', token: service.token, surface }));
    await until(() => messages.some(x => x.type === 'connected'));
    return { ws, messages };
  }
  try {
    const workspace = await connect('workspace'), chats = await connect('chats');
    for (const id of ['chat-b', 'chat-a']) {
      chats.ws.send(JSON.stringify({ type: 'selected', id }));
      await until(() => workspace.messages.some(x => x.type === 'selection' && x.selectedId === id));
    }
    chats.ws.send(JSON.stringify({ type: 'ping' }));
    await until(() => chats.messages.some(x => x.type === 'pong'));
    assert.ok(!chats.messages.some(x => x.type === 'selection'), 'the Chats window does not get its own choice back');
  } finally {
    for (const ws of sockets) ws.close();
    await service.close();
  }
});
