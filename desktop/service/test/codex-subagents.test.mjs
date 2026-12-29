import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ConversationTranscripts } from '../mobile-transcript.mjs';

test('Codex agents follow their own turns while the parent transcript stays unchanged', async t => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'mrmak-codex-agents-'));
  const previous = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  t.after(async () => {
    if (previous === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = previous;
    await rm(home, { recursive: true, force: true });
  });
  const timestamp = new Date().toISOString(), nativeId = randomUUID();
  const session = { id: 'chat', cwd: home, agent: 'codex', nativeId, process: {}, startedAt: Date.now() - 60000 };
  const folder = path.join(home, 'sessions', ...timestamp.slice(0, 10).split('-'));
  await mkdir(folder, { recursive: true });
  const event = (type, at = timestamp) => JSON.stringify({ type: 'event_msg', timestamp: at, payload: { type } }) + '\n';
  async function rollout(id, source, body) {
    const file = path.join(folder, `rollout-test-${id}.jsonl`);
    await writeFile(file, JSON.stringify({ type: 'session_meta', payload: { id, cwd: home, source } }) + '\n' + body);
    return file;
  }
  const spawn = parent_thread_id => ({ subagent: { thread_spawn: { parent_thread_id, agent_path: '/root/testing', agent_nickname: 'Tester' } } });
  await rollout(nativeId, 'cli', event('task_started'));
  await rollout(randomUUID(), spawn(randomUUID()), event('task_started'));
  await rollout(randomUUID(), spawn(nativeId), event('task_started', '2020-01-01T00:00:00Z'));
  await rollout(randomUUID(), spawn(nativeId), event('task_started') + event('turn_aborted'));
  const id = randomUUID();
  const reader = new ConversationTranscripts();
  assert.deepEqual((await reader.read(session)).agents, []);
  const child = await rollout(id, spawn(nativeId), event('task_started') +
    JSON.stringify({ type: 'response_item', payload: { type: 'function_call_output', output: 'x'.repeat(300000) } }) + '\n' +
    JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-6.3-sol', effort: 'medium' } }) + '\n' +
    JSON.stringify({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: 'private' } }) + '\n');
  const agents = await reader.workingAgents(session);
  assert.deepEqual(agents.map(({ updatedAt, ...agent }) => agent), [{
    id, name: 'testing', step: 'Running command', type: 'Codex', startedAt: timestamp, model: 'gpt-6.3-sol', effort: 'medium',
  }]);
  assert.deepEqual((await reader.read(session)).agents, agents);
  assert.deepEqual(await reader.workingAgents({ ...session, process: null }), []);
  await appendFile(child, event('web_search_begin'));
  const [searching] = await reader.workingAgents(session);
  assert.equal(searching.step, 'Searching');
  assert.equal(searching.model, 'gpt-6.3-sol');
  assert.equal(searching.effort, 'medium');
  await appendFile(child, event('web_search_end'));
  assert.equal((await reader.workingAgents(session))[0].step, 'Thinking');
  const stop = event('task_complete');
  await appendFile(child, stop.slice(0, 20));
  assert.equal((await reader.workingAgents(session)).length, 1);
  await appendFile(child, stop.slice(20));
  assert.deepEqual((await reader.read(session)).agents, []);
  await appendFile(child, event('task_started'));
  assert.equal((await reader.workingAgents(session))[0].step, 'Thinking');
  assert.equal((await reader.workingAgents(session))[0].model, undefined);
  await appendFile(child, event('turn_aborted'));
  assert.deepEqual(await reader.workingAgents(session), []);
});
