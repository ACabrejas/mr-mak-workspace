// The coordinator's provider and model, their choice, and the record of its runtime, against a
// stand-in for the Codex app-server. No account, network or model is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Coordinator, COORDINATOR_ENTRY, coordinatorTools } from '../coordinator.mjs';
import { createService } from '../server.mjs';

const fake = fileURLToPath(new URL('./fixtures/fake-codex-app-server.mjs', import.meta.url));
const command = () => ({ file: process.execPath, args: [fake] });
const until = async (check, what = 'condition') => { for (const end = Date.now() + 8000; Date.now() < end;) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error(`Timed out waiting for ${what}`); };

async function coordinator({ model = null, effort = 'medium', configModel } = {}) {
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'mrmak-coordinator-runtime-'));
  const settings = { coordinatorModel: model, coordinatorEffort: effort }, executed = [];
  const environment = () => { const env = { ...process.env }; delete env.FAKE_CONFIG_MODEL; if (configModel) env.FAKE_CONFIG_MODEL = configModel; return env; };
  const instance = await new Coordinator({ repo: stateDir, stateDir, settings: () => settings, context: () => ({}), command, environment, available: () => true, execute: async (name, args) => { executed.push({ name, args }); return { ok: true }; } }).init();
  const calls = async method => (await instance.rpc('test/calls', {})).calls.filter(item => !method || item.method === method);
  return { instance, settings, executed, calls };
}
const visible = ['alpha-1', 'beta-2', 'quiet-3', 'medium-4', 'ghost-0', 'broken-0', 'nostart-0', 'late-0'];

test('the saved choice, the Codex default and the running model are told apart', async () => {
  const { instance, calls } = await coordinator({ configModel: 'beta-2' });
  try {
    // Nothing has run: no process, no default, no model. Nothing is guessed.
    let status = instance.status();
    assert.equal(status.saved.model, null); assert.equal(status.default, null); assert.equal(status.running, null); assert.equal(status.process, null); assert.equal(status.pending, null);
    assert.deepEqual({ id: status.provider.id, label: status.provider.label, account: status.provider.account, busyOn: status.provider.busyOn }, { id: 'codex', label: 'Codex', account: null, busyOn: null });
    assert.deepEqual(status.provider.options, [{ id: 'codex', label: 'Codex', available: true }, { id: 'claude', label: 'Claude Code', available: true }]);
    assert.equal(status.provider.runtime, 'the Codex CLI running as an app-server');

    // Listing models starts the process and asks Codex; it starts no conversation.
    const models = await instance.models();
    assert.deepEqual(models.map(item => item.id), visible);
    assert.deepEqual(models.find(item => item.id === 'medium-4'), { id: 'medium-4', name: 'Medium 4', description: 'Offers medium reasoning, not high.', catalogDefault: false, efforts: ['medium'], images: false });
    await until(() => instance.status().provider.account && instance.status().default?.source === 'config', 'account and configured default');
    status = instance.status();
    assert.deepEqual(status.provider.account, { type: 'chatgpt', plan: 'plus' });
    assert.deepEqual(status.default, { model: 'beta-2', source: 'config' });
    assert.equal(status.running, null, 'a configured default is not a running model');
    assert.equal(status.process.cli, '9.8.7');
    assert.equal((await calls('thread/start')).length, 0);

    // The first request starts the conversation; Codex then names the model itself.
    const answer = await instance.ask({ id: 'op-first', text: 'hello' });
    assert.equal(answer.status, 'completed'); assert.equal(answer.result, 'Answer from beta-2 at medium reasoning.');
    status = instance.status();
    assert.deepEqual({ model: status.running.model, provider: status.running.provider, effort: status.running.effort }, { model: 'beta-2', provider: 'openai', effort: 'medium' });
    assert.deepEqual(status.default, { model: 'beta-2', source: 'thread' });
    assert.deepEqual(status.usage, { context: 1200, total: 1200, window: 400000 });
    assert.equal(status.pending, null); assert.equal(status.failure, null);
  } finally { instance.close(); }
});

test('without a configured model, the catalog default is the best known answer until a conversation starts', async () => {
  const { instance } = await coordinator();
  try {
    await instance.models();
    await until(() => instance.status().provider.account, 'account');
    assert.deepEqual(instance.status().default, { model: 'alpha-1', source: 'catalog' });
    await instance.ask({ id: 'op-first', text: 'hello' });
    assert.deepEqual(instance.status().default, { model: 'alpha-1', source: 'thread' });
  } finally { instance.close(); }
});

test('a choice is checked against what Codex lists for this sign-in', async () => {
  const { instance } = await coordinator();
  try {
    for (const [choice, reason] of [
      [{ model: 'made-up-9', effort: 'medium' }, /Codex does not list made-up-9/],
      [{ model: 'hidden-9', effort: 'medium' }, /Codex does not list hidden-9/],
      [{ model: 'quiet-3', effort: 'medium' }, /Quiet 3 does not offer medium reasoning/],
      [{ model: 'medium-4', effort: 'high' }, /Medium 4 does not offer high reasoning/],
      [{ model: 'alpha-1', effort: 'xhigh' }, /medium or high reasoning/],
      [{ model: 'alpha-1; rm -rf /', effort: 'medium' }, /one of the models Codex lists/],
      [{ model: 42, effort: 'medium' }, /one of the models Codex lists/],
    ]) await assert.rejects(instance.checkChoice(choice), error => { assert.match(error.message, reason); assert.equal(error.status, 400); return true; });
    await instance.checkChoice({ model: 'beta-2', effort: 'high' });
    await instance.checkChoice({ model: 'medium-4', effort: 'medium' });
    await instance.checkChoice({ model: null, effort: 'medium' });
  } finally { instance.close(); }
});

test('a new choice waits for the running request, then applies in the same conversation', async () => {
  const { instance, settings, calls } = await coordinator();
  try {
    const first = instance.ask({ id: 'op-slow', text: 'slow request' });
    await until(() => instance.state === 'working' && instance.active?.turnId, 'a running request');
    // What the service does once the choice is checked: it only saves.
    settings.coordinatorModel = 'beta-2'; settings.coordinatorEffort = 'high';
    let status = instance.status();
    assert.equal(status.state, 'working'); assert.equal(status.running.model, 'alpha-1'); assert.equal(status.pending, 'beta-2');
    assert.equal((await first).result, 'Answer from alpha-1 at medium reasoning.', 'the running request finished on its own model');
    assert.equal((await instance.ask({ id: 'op-next', text: 'next request' })).result, 'Answer from beta-2 at high reasoning.');
    status = instance.status();
    assert.equal(status.running.model, 'beta-2'); assert.equal(status.pending, null);

    // Back to the Codex default: the model this conversation started on.
    settings.coordinatorModel = null;
    assert.equal(instance.status().pending, 'alpha-1');
    assert.equal((await instance.ask({ id: 'op-default', text: 'third request' })).result, 'Answer from alpha-1 at high reasoning.');
    const turns = await calls('turn/start');
    assert.deepEqual(turns.map(item => [item.model, item.effort]), [[null, 'medium'], ['beta-2', 'high'], ['alpha-1', 'high']]);
    assert.equal(new Set(turns.map(item => item.threadId)).size, 1, 'one conversation throughout');
    assert.equal((await calls('thread/start')).length, 1);
    assert.match(instance.log.map(entry => entry.text).join('\n'), /Model changed from alpha-1 to beta-2, from this request on\./);
  } finally { instance.close(); }
});

test('a model Codex refuses costs neither the request nor the conversation, and is not tried again by itself', async () => {
  for (const refusedModel of ['ghost-0', 'broken-0']) {
    const { instance, settings, calls } = await coordinator();
    try {
      await instance.ask({ id: 'op-a', text: 'first' });
      settings.coordinatorModel = refusedModel;
      const answer = await instance.ask({ id: 'op-b', text: 'second' });
      assert.equal(answer.status, 'completed', refusedModel); assert.equal(answer.result, 'Answer from alpha-1 at medium reasoning.');
      let status = instance.status();
      assert.equal(status.failure.model, refusedModel); assert.match(status.failure.message, refusedModel === 'ghost-0' ? /does not exist or you do not have access/ : /unknown model broken-0/);
      assert.equal(status.saved.model, refusedModel, 'the choice stays saved, shown as refused');
      assert.equal(status.running.model, 'alpha-1'); assert.equal(status.pending, null);
      assert.equal((await instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from alpha-1 at medium reasoning.');
      const turns = await calls('turn/start');
      assert.deepEqual(turns.map(item => item.model), [null, refusedModel, 'alpha-1', null]);
      assert.deepEqual(turns.map(item => item.request), ['first', 'second', 'second', 'third']);
      assert.equal(new Set(turns.map(item => item.threadId)).size, 1);
      // Choosing again, even the same model, is a new attempt.
      await instance.checkChoice({ model: 'beta-2', effort: 'medium' }); settings.coordinatorModel = 'beta-2';
      status = instance.status();
      assert.equal(status.failure, null); assert.equal(status.pending, 'beta-2');
      assert.equal((await instance.ask({ id: 'op-d', text: 'fourth' })).result, 'Answer from beta-2 at medium reasoning.');
    } finally { instance.close(); }
  }
});

test('a conversation that cannot start or run on the chosen model uses the Codex default instead', async () => {
  // Codex will not start a conversation on it.
  let run = await coordinator({ model: 'nostart-0' });
  try {
    assert.equal((await run.instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from alpha-1 at medium reasoning.');
    const status = run.instance.status();
    assert.equal(status.failure.model, 'nostart-0'); assert.equal(status.running.model, 'alpha-1'); assert.equal(status.saved.model, 'nostart-0'); assert.equal(status.pending, null);
    assert.deepEqual((await run.calls('thread/start')).map(item => item.model), [null]);
  } finally { run.instance.close(); }
  // The conversation starts, and the first request is refused: Codex is asked for its default, and the conversation goes on there.
  run = await coordinator({ model: 'ghost-0' });
  try {
    assert.equal((await run.instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from alpha-1 at medium reasoning.');
    assert.equal(run.instance.status().failure.model, 'ghost-0');
    assert.deepEqual((await run.calls('thread/start')).map(item => item.model), ['ghost-0']);
    assert.deepEqual((await run.calls('turn/start')).map(item => item.model), [null, 'alpha-1']);
    assert.equal((await run.instance.ask({ id: 'op-b', text: 'second' })).result, 'Answer from alpha-1 at medium reasoning.');
    assert.equal((await run.calls('thread/start')).length, 1);
  } finally { run.instance.close(); }
  // If Codex cannot say what its default is, a new conversation without a model finds out.
  run = await coordinator({ model: 'ghost-0' });
  try {
    run.instance.codexModels = async () => { throw new Error('Codex could not list its models'); };
    assert.equal((await run.instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from alpha-1 at medium reasoning.');
    assert.equal(run.instance.status().failure.model, 'ghost-0');
    assert.deepEqual((await run.calls('thread/start')).map(item => item.model), ['ghost-0', null]);
    assert.equal((await run.instance.ask({ id: 'op-b', text: 'second' })).result, 'Answer from alpha-1 at medium reasoning.');
    assert.equal((await run.calls('thread/start')).length, 2);
  } finally { run.instance.close(); }
  // With the Codex default known, the same conversation goes on, on that model.
  run = await coordinator({ model: 'ghost-0', configModel: 'beta-2' });
  try {
    await run.instance.models();
    await until(() => run.instance.status().default?.model === 'beta-2', 'the configured default');
    assert.equal((await run.instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from beta-2 at medium reasoning.');
    assert.deepEqual((await run.calls('thread/start')).map(item => item.model), ['ghost-0']);
    assert.deepEqual((await run.calls('turn/start')).map(item => item.model), [null, 'beta-2']);
  } finally { run.instance.close(); }
});

test('work that has begun is never run twice, and a plain failure is not blamed on the model', async () => {
  const { instance, settings, executed, calls } = await coordinator();
  try {
    await instance.ask({ id: 'op-a', text: 'first' });
    settings.coordinatorModel = 'late-0';
    const failed = await instance.ask({ id: 'op-b', text: 'second' });
    assert.equal(failed.status, 'failed'); assert.match(failed.result, /late-0 does not exist/);
    assert.equal(executed.length, 1, 'the tool ran once');
    assert.equal((await calls('turn/start')).filter(item => item.request === 'second').length, 1, 'the request was not sent again');
    assert.equal(instance.status().failure.model, 'late-0');
    // The following request leaves the refused model for the one that worked.
    assert.equal((await instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from alpha-1 at medium reasoning.');

    await instance.checkChoice({ model: 'beta-2', effort: 'medium' }); settings.coordinatorModel = 'beta-2';
    const overloaded = await instance.ask({ id: 'op-d', text: 'fail plainly' });
    assert.equal(overloaded.status, 'failed'); assert.match(overloaded.result, /overloaded/);
    assert.equal(instance.status().failure, null, 'an overloaded service is not a refused model');
    assert.equal((await calls('turn/start')).filter(item => item.request === 'fail plainly').length, 1);
    assert.equal((await instance.ask({ id: 'op-e', text: 'fifth' })).result, 'Answer from beta-2 at medium reasoning.');
  } finally { instance.close(); }
});

test('the runtime record says what the process did and carries nothing private', async () => {
  const { instance, executed, calls } = await coordinator();
  try {
    const answer = await instance.ask({ id: 'operation-12345678', text: 'my password is hunter2. warn, use a tool, forbidden tool, reroute' });
    assert.equal(answer.status, 'completed');
    await until(() => instance.status().provider.account, 'account');
    const status = instance.status(), record = JSON.stringify({ log: instance.log, status });
    for (const secret of ['hunter2', 'SECRET-TOKEN', 'private@example.com', 'someone', 'tool-argument-text', 'Private Workspace', 'user-private-1', 'private-profile', 'whoami', 'auth.json', 'config.toml']) assert.ok(!record.includes(secret), `the record must not contain ${secret}`);
    const text = instance.log.map(entry => entry.text).join('\n');
    for (const expected of [
      /Codex app-server process started \(Codex CLI 9\.8\.7\)\. It speaks a JSON protocol on its standard streams and has no terminal\./,
      /Conversation started on alpha-1 \(the Codex default\)\. Sandbox: read-only\. Approvals: never\. Shell tool: off\./,
      /Request 12345678 sent to Codex: alpha-1, medium reasoning\./,
      /Tool list_chats: done in \d+ ms\./,
      /Codex asked for a tool the coordinator does not have\. Refused\./,
      /Codex asked for item\/commandExecution\/requestApproval, which the coordinator does not allow\. Refused\./,
      /Codex rerouted this request from alpha-1 to beta-2\./,
      /Reply written \(\d+ characters\)\./,
      /Request 12345678 completed in 0\.0 s\./,
    ]) assert.match(text, expected);
    assert.ok(instance.log.every(entry => Number.isInteger(entry.id) && !Number.isNaN(Date.parse(entry.at)) && typeof entry.kind === 'string'));
    assert.deepEqual(executed.map(item => item.name), ['list_chats'], 'only a registered tool ran');
    assert.ok(status.diagnostics >= 2, 'diagnostic lines are counted'); assert.equal(status.warnings, 1);
    assert.equal(status.running.rerouted, 'beta-2'); assert.equal(status.running.model, 'alpha-1', 'a reroute of one request does not change the conversation\'s model');
    assert.deepEqual(status.limits, ['sandbox read-only', 'approvals never', 'shell tool off', `${coordinatorTools.length} Workspace tools`]);
    const [thread] = await calls('thread/start');
    assert.deepEqual({ sandbox: thread.sandbox, approvalPolicy: thread.approvalPolicy, tools: thread.tools, config: thread.config }, { sandbox: 'read-only', approvalPolicy: 'never', tools: coordinatorTools.length, config: { 'features.shell_tool': false, 'features.multi_agent': false } });

    // The record is bounded, and a process that ends is recorded.
    for (let index = 0; index < 400; index++) instance.note('test', `line ${index}`);
    assert.equal(instance.log.length, 300);
    instance.close();
    await until(() => instance.state === 'offline', 'the process to end');
    assert.match(instance.log.at(-1).text, /Codex app-server process ended/);
    assert.equal(instance.status().running, null); assert.equal(instance.status().process, null);
  } finally { instance.close(); }
});

test('the service saves a checked choice, refuses the rest, keeps the presentation, and protects Mr. Mak\'s entry', async () => {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-coordinator-service-'));
  await mkdir(path.join(repo, 'workspace'));
  await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
  const options = { repo, uiDir: repo, mcpOptions: { home: repo, env: {} }, coordinatorOptions: { command, available: () => true } };
  let service = await createService(options);
  const call = async (route, data, method = data === undefined ? 'GET' : 'POST') => {
    const response = await fetch(service.origin + '/api' + route, { method, headers: { Authorization: `Bearer ${service.token}`, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: data === undefined ? undefined : JSON.stringify(data) });
    return { status: response.status, body: await response.json() };
  };
  const saved = async () => JSON.parse(await readFile(path.join(repo, '.mrmak/settings.json'), 'utf8'));
  try {
    let boot = (await call('/bootstrap')).body;
    assert.equal(boot.settings.coordinatorPresentation, 'dock', 'the separate panel is the default');
    assert.equal(boot.coordinatorRuntime.status.running, null); assert.deepEqual(boot.coordinatorRuntime.log, []);
    assert.deepEqual(boot.coordinatorRuntime.status.voice, { provider: 'OpenAI Live', model: 'gpt-live-1' });

    const listed = await call('/coordinator/models');
    assert.equal(listed.status, 200); assert.deepEqual(listed.body.models.map(item => item.id), visible);

    // A choice Codex does not list changes nothing.
    const refused = await call('/coordinator/model', { model: 'made-up-9' });
    assert.equal(refused.status, 400); assert.match(refused.body.error, /Codex does not list made-up-9/);
    assert.equal((await call('/bootstrap')).body.settings.coordinatorModel, null);
    assert.equal((await call('/coordinator/model', { model: 'quiet-3', effort: 'medium' })).status, 400);
    assert.equal((await call('/coordinator/model', { model: 'alpha-1', effort: 'max' })).status, 400);

    const chosen = await call('/coordinator/model', { model: 'beta-2', effort: 'high' });
    assert.equal(chosen.status, 200); assert.deepEqual(chosen.body.saved, { model: 'beta-2', effort: 'high' });
    assert.equal(chosen.body.running, null, 'saving a choice starts nothing');
    assert.deepEqual({ model: (await saved()).coordinatorModel, effort: (await saved()).coordinatorEffort }, { model: 'beta-2', effort: 'high' });
    // The effort alone, from Settings, as before.
    assert.equal((await call('/settings', { coordinatorEffort: 'medium' })).body.coordinatorEffort, 'medium');
    assert.equal((await call('/coordinator/runtime')).body.status.saved.effort, 'medium');

    // Where Mr. Mak shows: two values, saved.
    assert.equal((await call('/settings', { coordinatorPresentation: 'chats' })).body.coordinatorPresentation, 'chats');
    assert.equal((await call('/settings', { coordinatorPresentation: 'window' })).body.coordinatorPresentation, 'chats', 'an unknown value changes nothing');
    assert.equal((await saved()).coordinatorPresentation, 'chats');

    // Mr. Mak's entry is not a chat: no pathway groups, renames, pins, closes or writes to it.
    assert.equal(COORDINATOR_ENTRY, 'mr-mak');
    for (const [route, data, method] of [
      [`/sessions/${COORDINATOR_ENTRY}`, { group: 'Work' }, 'PATCH'], [`/sessions/${COORDINATOR_ENTRY}`, { name: 'Renamed' }, 'PATCH'], [`/sessions/${COORDINATOR_ENTRY}`, { pinned: true }, 'PATCH'],
      [`/sessions/${COORDINATOR_ENTRY}`, {}, 'DELETE'], [`/sessions/${COORDINATOR_ENTRY}/input`, { text: 'hello' }, 'POST'], [`/sessions/${COORDINATOR_ENTRY}/focus`, {}, 'POST'],
      ['/groups/move', { group: 'Work', targetId: COORDINATOR_ENTRY, position: 'before' }, 'POST'],
    ]) {
      const result = await call(route, data, method);
      assert.equal(result.status, 400, `${method} ${route}`); assert.match(result.body.error, /Mr\. Mak is the coordinator, not a chat/);
    }
    boot = (await call('/bootstrap')).body;
    assert.ok(!boot.sessions.some(item => item.id === COORDINATOR_ENTRY || /mr\.? ?mak/i.test(item.name)), 'no chat stands in for the coordinator');

    // A request through the service, on the saved model, with the runtime reported.
    const answer = await call('/coordinator', { id: 'service-operation-1', text: 'summarise the planning notes for the autumn release in detail' });
    assert.equal(answer.body.status, 'completed'); assert.equal(answer.body.result, 'Answer from beta-2 at medium reasoning.');
    const runtime = (await call('/coordinator/runtime')).body;
    assert.equal(runtime.status.running.model, 'beta-2'); assert.ok(runtime.log.some(entry => /Conversation started on beta-2\./.test(entry.text)));
    assert.equal((await call('/coordinator/model', { model: null })).body.saved.model, null);
    assert.equal((await call('/coordinator/model', { model: 'beta-2', effort: 'high' })).status, 200);
  } finally { await service.close(); }

  // The choices outlive the service.
  service = await createService(options);
  try {
    const boot = (await call('/bootstrap')).body;
    assert.deepEqual({ model: boot.settings.coordinatorModel, effort: boot.settings.coordinatorEffort, presentation: boot.settings.coordinatorPresentation }, { model: 'beta-2', effort: 'high', presentation: 'chats' });
    assert.deepEqual(boot.coordinatorRuntime.status.saved, { model: 'beta-2', effort: 'high' });
    assert.equal(boot.coordinatorRuntime.status.running, null, 'a restarted service runs nothing until asked');
  } finally { await service.close(); }
});
