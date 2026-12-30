import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Boards } from '../msgboard/index.mjs';
import { Delegation } from '../delegation.mjs';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const installed = existsSync(path.join(repo, '.cache/msgboard/venv/Scripts/python.exe'));
test('real boards isolate groups, queue mentions, rotate credentials and persist history', { skip: !installed, timeout: 45000 }, async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'mak-boards-'));
  const sessions = { items: new Map(['first', 'second', 'third'].map((id, i) => [id, {
    id, name: id, group: i === 2 ? 'other' : 'team', cwd: repo, open: true, process: {}, agent: i ? 'antigravity' : 'codex',
  }])) };
  const boards = await new Boards({ stateDir, sessions, repo, origin: 'http://127.0.0.1:8081' }).init();
  t.after(async () => { await boards.close(); await rm(stateDir, { recursive: true, force: true }); });
  const [a, b, c] = [...sessions.items.values()];
  const [initial, unused] = boards.state().groups;
  assert.equal(initial.mode, 'disabled');
  assert.deepEqual(boards.environment(a), {});
  assert.deepEqual(boards.environment(a, crypto.randomUUID()), {});
  await assert.rejects(boards.control({ action: 'open', groupId: initial.id }), /Enable/);
  assert.equal(boards.boards.get(initial.id).child, undefined);
  const configure = options => boards.control({ action: 'configure', groupId: initial.id, ...options });
  await configure({ mode: 'manual' });
  assert.equal(boards.state().groups[0].status, 'running');
  assert.equal(boards.state().groups[0].members[0].reconnect, true);
  await boards.control({ action: 'configure', groupId: unused.id, mode: 'manual' });
  const one = boards.environment(a), two = boards.environment(b), three = boards.environment(c);
  const api = (env, route, body) => fetch(env.MSGBOARD_URL + '/v1/' + route, {
    headers: { Authorization: 'Bearer ' + env.MSGBOARD_TOKEN, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    method: body ? 'POST' : 'GET', body: JSON.stringify(body),
  });
  const [team, other] = boards.state().groups;
  assert.equal(team.showTab, false);
  for (const showTab of [true, false]) {
    const result = await boards.control({ action: 'visibility', groupId: team.id, showTab });
    assert.deepEqual(result.groups, [{ ...team, showTab }, other]);
    assert.equal(result.paused, false);
  }
  const open = await boards.control({ action: 'open', groupId: team.id });
  assert.equal((await fetch(open.url)).status, 200);
  assert.equal((await fetch(open.url)).status, 403);
  const sdk = await promisify(execFile)(one.MSGBOARD_PYTHON, ['-I', '-c',
    'from msgboard.client import Client; print(Client.from_env().me()["external_id"])'],
  { windowsHide: true, env: { ...process.env, ...one, MSGBOARD_HF_TOKEN: '' }, timeout: 8000 });
  assert.equal(sdk.stdout.trim(), one.MSGBOARD_HANDLE);
  assert.equal((await api(one, 'invites', {})).status, 403);
  assert.equal((await (await api(two, 'me')).json()).external_id, 'second');
  const channels = (await (await api(one, 'channels')).json()).channels;
  const route = 'channels/' + channels[0].id + '/messages';
  assert.match(one.MSGBOARD_INSTRUCTIONS, /Manual/);
  const info = await (await api(one, 'mrmak')).json();
  assert.equal(info.mode, 'manual');
  assert.equal(info.boardId, team.id);
  assert.equal((await (await api(three, 'mrmak')).json()).boardId, other.id);
  const board = boards.boards.get(team.id);
  assert.ok((await api(one, route, { body: '@second manual backlog' })).ok);
  await board.poll();
  assert.equal(boards.wake.pending(team.id), 0);
  await configure({ mode: 'autonomous', limit: 50, cooldown: 10, concurrency: 5 });
  assert.equal((await (await api(one, 'mrmak')).json()).mode, 'autonomous');
  await board.poll();
  assert.equal(boards.wake.pending(team.id), 0);
  assert.equal(boards.state().groups[1].limit, 5);
  const posted = await api(one, route, { body: '@second test message' });
  assert.ok(posted.ok, String(posted.status));
  await board.poll();
  assert.equal(boards.wake.pending(team.id, b.id), 1);
  assert.equal(boards.wake.status().paused, false);
  assert.equal(boards.wake.pending(other.id), 0);
  assert.equal((await (await api(three, 'activity?after=0')).json()).messages.length, 0);
  const worker = boards.environment(a, crypto.randomUUID());
  assert.equal((await (await api(worker, 'me')).json()).external_id, worker.MSGBOARD_HANDLE);
  boards.revoke(worker);
  assert.equal((await api(worker, 'me')).status, 403);
  // Use a real Board with an offline Gemini worker. The parent stays connected.
  let temporary;
  const task = Promise.withResolvers();
  const gemini = new Delegation('gemini', { start({ boardEnv, parentAgent }) {
    assert.equal(parentAgent, 'antigravity');
    temporary = boardEnv;
    return { done: task.promise, cancel: () => task.resolve('cancelled') };
  } });
  gemini.boards = boards;
  const job = gemini.launch(b, { model: 'gemini-4-neon-low', prompt: 'Check Board identity' });
  assert.equal(temporary.MSGBOARD_HANDLE, 'second-worker-' + job.id.slice(0, 12));
  assert.equal((await (await api(temporary, 'mrmak')).json()).boardId, team.id);
  assert.equal((await (await api(temporary, 'me')).json()).external_id, temporary.MSGBOARD_HANDLE);
  task.resolve('done');
  await task.promise;
  assert.equal(job.status, 'completed');
  assert.equal((await api(temporary, 'me')).status, 403);
  assert.equal((await api(two, 'me')).status, 200);
  await boards.control({ action: 'restart', groupId: team.id });
  assert.equal((await (await api(two, 'activity?after=0')).json()).messages.length, 2);
  await boards.control({ action: 'member', groupId: team.id, sessionId: b.id, handle: 'new-handle' });
  assert.equal((await (await api(two, 'me')).json()).external_id, 'new-handle');
  assert.equal(boards.wake.pending(team.id), 0);
  await configure({ mode: 'disabled' });
  assert.equal(board.status, 'stopped');
  assert.equal((await api(one, 'me')).status, 403);
  assert.equal((await api(two, 'me')).status, 403);
  assert.deepEqual(boards.environment(a), {});
  await configure({ mode: 'manual' });
  assert.equal((await api(one, 'me')).status, 403);
  const fresh = boards.environment(a);
  assert.ok((await (await api(fresh, route)).json()).messages.some(m => m.body.includes('test message')));
  a.group = c.group;
  assert.equal((await api(fresh, route)).status, 403);
  assert.equal((await api(boards.environment(b), 'me')).status, 200);
  assert.equal((await api(two, 'me')).status, 403);
});

test('enabled boards warm without prior use or open tabs, even while globally paused', { skip: !installed, timeout: 45000 }, async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'mak-warm-'));
  const dir = path.join(stateDir, 'msgboard');
  await mkdir(dir);
  const groups = ['manual', 'autonomous', 'disabled'].map(mode => ({
    id: crypto.randomUUID(), scope: 'group:' + mode, name: mode, mode, members: [], reserved: [],
  }));
  await writeFile(path.join(dir, 'groups.json'), JSON.stringify(groups));
  await writeFile(path.join(dir, 'wake-projects.json'), JSON.stringify({ paused: true, projects: {}, queue: [] }));
  const session = { id: 'a', name: 'agent', agent: 'codex', group: 'autonomous', open: true, process: {} };
  const sessions = { items: new Map([[session.id, session]]) };
  const boards = await new Boards({ stateDir, sessions, repo, origin: 'http://127.0.0.1:8081' }).init();
  t.after(async () => { await boards.close(); await rm(stateDir, { recursive: true, force: true }); });
  const [manual, autonomous, disabled] = boards.boards.values();
  await Promise.all([manual.starting, autonomous.starting]);
  boards.sync();
  assert.equal(boards.wake.status().paused, true);
  assert.equal(manual.status, 'running');
  assert.equal(autonomous.status, 'running');
  assert.ok(autonomous.tokens.has('agent'));
  assert.equal(disabled.status, 'stopped');
  assert.equal(disabled.child, undefined);
});

test('legacy groups migrate once, without replay or unwanted activation', async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'mak-migration-'));
  const dir = path.join(stateDir, 'msgboard');
  await mkdir(dir);
  const sessions = { items: new Map() };
  const old = ['used', 'unused'].map((name, i) => ({
    id: crypto.randomUUID(), scope: 'group:' + name, name, started: i === 0, enabled: true, members: [], reserved: [],
  }));
  await writeFile(path.join(dir, 'groups.json'), JSON.stringify(old));
  await writeFile(path.join(dir, 'wake.json'), JSON.stringify({ paused: false, queue: [{ sessionId: 'legacy' }] }));
  const options = { stateDir, sessions, repo, origin: 'http://127.0.0.1:8081' };
  let boards = await new Boards(options).init();
  t.after(async () => { await boards.close(); await rm(stateDir, { recursive: true, force: true }); });
  assert.deepEqual([...boards.boards.values()].map(b => b.config.mode), ['manual', 'disabled']);
  assert.equal(boards.wake.status().paused, false);
  assert.equal(boards.wake.pending(old[0].id), 0);
  sessions.items.set('a', { id: 'a', agent: 'codex', name: 'agent', group: 'used', open: true });
  boards.sync();
  await boards.control({ action: 'configure', groupId: old[0].id, mode: 'disabled', limit: 50 });
  await boards.close();
  boards = await new Boards(options).init();
  assert.equal(boards.state().groups[0].mode, 'disabled');
  assert.equal(boards.state().groups[0].limit, 50);
});
