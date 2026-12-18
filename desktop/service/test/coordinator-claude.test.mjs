// Claude Code as Mr. Mak's coordinator, and the choice between it and Codex, against stand-ins
// for both programs. No account, network or model is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Coordinator, coordinatorTools } from '../coordinator.mjs';
import { createService } from '../server.mjs';

const fixture = name => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const command = () => ({ file: process.execPath, args: [fixture('fake-codex-app-server.mjs')] });
const claudeCommand = () => ({ file: process.execPath, args: [fixture('fake-claude-cli.mjs')] });
const until = async (check, what = 'condition') => { for (const end = Date.now() + 8000; Date.now() < end;) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 20)); } throw new Error(`Timed out waiting for ${what}`); };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvWQAAAAASUVORK5CYII=', 'base64');

async function coordinator({ provider = 'claude', model = null, claudeModel = null, effort = 'medium', available = () => true } = {}) {
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'mrmak-coordinator-claude-'));
  const settings = { coordinatorProvider: provider, coordinatorModel: model, coordinatorClaudeModel: claudeModel, coordinatorEffort: effort }, executed = [];
  const environment = () => { const env = { ...process.env }; delete env.FAKE_CONFIG_MODEL; return env; };
  const instance = await new Coordinator({ repo: stateDir, stateDir, settings: () => settings, context: () => ({}), orientation: async () => 'ORIENTATION-TEXT', command, claudeCommand, environment, available, execute: async (name, args) => { executed.push({ name, args }); return { ok: true }; } }).init();
  const claude = instance.sides.claude;
  // What the stand-in was started with and asked for.
  const seen = () => claude.control({ subtype: 'test_calls' });
  return { instance, settings, executed, claude, seen, stateDir };
}
const after = (list, name) => list[list.indexOf(name) + 1];

test('Claude Code is started as a coordinator and nothing more', async () => {
  const { instance, seen, stateDir } = await coordinator();
  try {
    const answer = await instance.ask({ id: 'op-first', text: 'hello' });
    assert.equal(answer.status, 'completed'); assert.equal(answer.result, 'Answer from claude-opus-9 at medium reasoning.');
    const started = await seen(), argv = started.argv;
    // Programmatic mode, with nothing of its own: no built-in tool, no settings, plugins or MCP servers of the person, no history.
    for (const flag of ['-p', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--restricted', '--disable-slash-commands', '--no-chrome']) assert.ok(argv.includes(flag), flag);
    assert.equal(after(argv, '--input-format'), 'stream-json'); assert.equal(after(argv, '--output-format'), 'stream-json');
    assert.equal(after(argv, '--tools'), '', 'no built-in tool');
    assert.equal(after(argv, '--setting-sources'), '', 'no user, project or local settings');
    assert.equal(after(argv, '--permission-prompts'), 'none', 'anything that would ask is refused');
    assert.equal(after(argv, '--allowedTools'), 'mcp__mak');
    assert.equal(after(argv, '--effort'), 'medium');
    assert.deepEqual(JSON.parse(after(argv, '--mcp-config')), { mcpServers: { mak: { type: 'sdk', name: 'mak' } } });
    for (const flag of ['--model', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--add-dir', '--resume', '--continue', '--settings', '--plugin-dir', '--chrome']) assert.ok(!argv.includes(flag), `${flag} must not be passed`);
    assert.equal(path.resolve(started.cwd), path.join(stateDir, 'claude-coordinator'), 'it runs in a folder of its own, not in a project');
    // Mr. Mak's instructions replace Claude Code's own; its only tools are the Workspace tools, all allowed beforehand.
    assert.deepEqual(started.initialize.sdkMcpServers, ['mak']);
    assert.equal(started.initialize.systemPrompt.length, 1);
    assert.match(started.initialize.systemPrompt[0], /^You are Mr\. Mak, the user's practical voice and text coordinator\./);
    assert.match(started.initialize.systemPrompt[0], /ORIENTATION-TEXT$/);
    assert.deepEqual(started.tools, coordinatorTools.map(item => item.name));
    assert.deepEqual(started.initialize.policies.mak.tools, coordinatorTools.map(item => ({ name: item.name, permission_policy: 'always_allow' })));
    assert.deepEqual(started.turns.map(item => [item.model, item.effort, item.blocks]), [['claude-opus-9', 'medium', ['text']]]);
    assert.match(started.turns[0].request, /^hello$/);
  } finally { instance.close(); }
});

test('the saved choice, the Claude Code default and the running model are told apart', async () => {
  const { instance } = await coordinator();
  try {
    let status = instance.status();
    assert.deepEqual({ id: status.provider.id, label: status.provider.label, account: status.provider.account, runtime: status.provider.runtime }, { id: 'claude', label: 'Claude Code', account: null, runtime: 'Claude Code running in its programmatic mode' });
    assert.equal(status.saved.model, null); assert.equal(status.default, null); assert.equal(status.running, null); assert.equal(status.process, null);
    // Asking for the models starts the process: Claude Code then says who is signed in and what it applies by default.
    const models = await instance.models();
    assert.deepEqual(models.map(item => item.id), ['opus', 'fable', 'haiku', 'claude-ghost-0', 'claude-late-0', 'claude-low-0'], 'the default is a choice of its own, not a model');
    assert.deepEqual(models.find(item => item.id === 'fable'), { id: 'fable', name: 'Fable 9.2', description: 'For your toughest challenges', catalogDefault: false, efforts: ['low', 'medium', 'high', 'xhigh', 'max'], images: true, resolved: 'claude-fable-9-2' });
    status = instance.status();
    assert.deepEqual(status.provider.account, { type: 'subscription', plan: 'Claude Max' });
    assert.deepEqual(status.default, { model: 'claude-opus-9', source: 'session' });
    assert.deepEqual({ model: status.running.model, provider: status.running.provider, effort: status.running.effort }, { model: 'claude-opus-9', provider: 'Anthropic', effort: 'medium' });
    assert.equal(status.process.cli, '9.9.1');
    assert.deepEqual(status.names, { 'claude-opus-9': 'Opus 9' });
    assert.deepEqual(status.limits, ['built-in tools none', 'permission prompts refused', 'own settings, plugins and MCP servers not loaded', `${coordinatorTools.length} Workspace tools`]);
    assert.equal(status.pending, null);
    for (const secret of ['private@example.com', 'Private Org', 'settings-secret-value', 'SECRET-TOKEN']) assert.ok(!JSON.stringify({ status, log: instance.log }).includes(secret), secret);
    await instance.ask({ id: 'op-first', text: 'hello' });
    status = instance.status();
    assert.deepEqual(status.usage, { total: null, window: 500000, context: 1200 });
    assert.equal(status.running.model, 'claude-opus-9');
  } finally { instance.close(); }
});

test('a Claude Code request uses the Workspace tools only, and its record carries nothing private', async () => {
  const { instance, executed, seen, stateDir } = await coordinator();
  try {
    const small = path.join(stateDir, 'small.png'), large = path.join(stateDir, 'large.png'), other = path.join(stateDir, 'picture.bmp');
    await writeFile(small, png); await writeFile(large, Buffer.alloc(3_600_000)); await writeFile(other, png);
    const answer = await instance.ask({ id: 'operation-12345678', text: 'my password is hunter2. warn, retry, use a tool, forbidden tool', images: [small, large, other] });
    assert.equal(answer.status, 'completed'); assert.equal(answer.result, 'Answer from claude-opus-9 at medium reasoning. Images seen: 1.');
    const started = await seen();
    // A picture Claude can take is sent as a picture; one that is too large or of another format is named instead.
    assert.deepEqual(started.turns[0].blocks, ['text', 'image', 'text', 'text']);
    assert.deepEqual(started.toolResult, { content: [{ type: 'text', text: '{"ok":true}' }], isError: false });
    assert.deepEqual(started.forbidden, { content: [{ type: 'text', text: 'No active authorized request or unknown tool.' }], isError: true });
    assert.deepEqual(started.permission, { behavior: 'deny', message: 'Mr. Mak\'s coordinator uses only its Workspace tools.' });
    assert.equal(started.hook, 'error');
    assert.deepEqual(executed, [{ name: 'list_chats', args: { note: 'tool-argument-text' } }], 'only a registered tool ran, once');
    const status = instance.status(), record = JSON.stringify({ log: instance.log, status });
    for (const secret of ['hunter2', 'SECRET-TOKEN', 'private@example.com', 'Private Org', 'someone', 'tool-argument-text', 'whoami', '.credentials.json', 'settings-secret-value']) assert.ok(!record.includes(secret), `the record must not contain ${secret}`);
    const text = instance.log.map(entry => entry.text).join('\n');
    for (const expected of [
      /Claude Code process started \(Claude Code 9\.9\.1\) in its programmatic mode\. It exchanges JSON messages on its standard streams and has no terminal\./,
      /Conversation ready on claude-opus-9 \(the Claude Code default\)\. Built-in tools: none\. Permission prompts: refused\. Own settings, plugins and MCP servers: not loaded\./,
      /Request 12345678 sent to Claude Code: claude-opus-9, medium reasoning\./,
      /Claude Code is trying again \(attempt 1, overloaded\)\./,
      /Tool list_chats: done in \d+ ms\./,
      /Claude Code asked for a tool the coordinator does not have\. Refused\./,
      /Claude Code asked to use Bash, which the coordinator does not have\. Refused\./,
      /Claude Code asked for hook_callback, which the coordinator does not allow\. Refused\./,
      /Reply written \(\d+ characters\)\./,
      /Request 12345678 completed in 0\.0 s\./,
    ]) assert.match(text, expected);
    assert.ok(status.diagnostics >= 2, 'diagnostic lines are counted, not kept');
    // A tool asked for outside a request does nothing.
    assert.deepEqual(await instance.toolCall('list_chats', {}, 'stray'), { success: false, text: 'No active authorized request or unknown tool.' });
    assert.equal(executed.length, 1);
    instance.close();
    await until(() => instance.state === 'offline', 'the process to end');
    assert.match(instance.log.at(-1).text, /Claude Code process ended/);
    assert.equal(instance.status().running, null);
  } finally { instance.close(); }
});

test('a model or reasoning change applies to the next request in the same Claude Code conversation', async () => {
  const { instance, settings, claude, seen } = await coordinator({ claudeModel: 'fable' });
  try {
    // An alias and the model it resolves to are one model: it is set once, when the conversation starts.
    assert.equal((await instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from claude-fable-9-2 at medium reasoning.');
    const pid = claude.child.pid;
    assert.equal((await instance.ask({ id: 'op-b', text: 'second' })).result, 'Answer from claude-fable-9-2 at medium reasoning.');
    assert.deepEqual((await seen()).setModels, ['fable']);
    let status = instance.status();
    assert.equal(status.saved.model, 'fable'); assert.equal(status.running.model, 'claude-fable-9-2'); assert.equal(status.pending, null);
    assert.deepEqual(status.default, { model: 'claude-opus-9', source: 'session' });
    assert.equal(status.names.fable, 'Fable 9.2');

    // A choice made while a request runs waits for it.
    const slow = instance.ask({ id: 'op-slow', text: 'slow request' });
    await until(() => instance.state === 'working' && instance.active?.turnId, 'a running request');
    settings.coordinatorClaudeModel = 'haiku'; settings.coordinatorEffort = 'high';
    status = instance.status();
    assert.equal(status.pending, 'haiku'); assert.equal(status.running.model, 'claude-fable-9-2');
    assert.equal((await slow).result, 'Answer from claude-fable-9-2 at medium reasoning.');
    assert.equal((await instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from claude-haiku-9 at high reasoning.');
    // Back to the Claude Code default.
    settings.coordinatorClaudeModel = null;
    assert.equal(instance.status().pending, 'claude-opus-9');
    assert.equal((await instance.ask({ id: 'op-d', text: 'fourth' })).result, 'Answer from claude-opus-9 at high reasoning.');
    const calls = await seen();
    assert.deepEqual(calls.setModels, ['fable', 'haiku', 'claude-opus-9']);
    assert.deepEqual(calls.efforts, ['high']);
    assert.equal(calls.pid, pid, 'one process, one conversation throughout');
    assert.match(instance.log.map(entry => entry.text).join('\n'), /Model changed from claude-fable-9-2 to claude-haiku-9, from this request on\./);
  } finally { instance.close(); }
});

test('a model Claude Code refuses costs neither the request nor the conversation', async () => {
  // Claude Code does not know the saved model: it says so at once, mid-conversation or at the start.
  let run = await coordinator();
  try {
    await run.instance.ask({ id: 'op-a', text: 'first' });
    run.settings.coordinatorClaudeModel = 'claude-gone-1';
    const answer = await run.instance.ask({ id: 'op-b', text: 'second' });
    assert.equal(answer.status, 'completed'); assert.equal(answer.result, 'Answer from claude-opus-9 at medium reasoning.');
    let status = run.instance.status();
    assert.equal(status.failure.model, 'claude-gone-1'); assert.match(status.failure.message, /Model 'claude-gone-1' not found/);
    assert.equal(status.saved.model, 'claude-gone-1'); assert.equal(status.running.model, 'claude-opus-9'); assert.equal(status.pending, null);
    assert.equal((await run.instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from claude-opus-9 at medium reasoning.');
    const calls = await run.seen();
    assert.deepEqual(calls.turns.map(item => item.request), ['first', 'second', 'third'], 'the refused request reached the model once');
    assert.equal(calls.setModels.filter(item => item === 'claude-gone-1').length, 1, 'the refused model is not tried again by itself');
    // Choosing again is a new attempt.
    await run.instance.checkChoice({ provider: 'claude', model: 'haiku', effort: 'medium' }); run.settings.coordinatorClaudeModel = 'haiku';
    assert.equal(run.instance.status().failure, null);
    assert.equal((await run.instance.ask({ id: 'op-d', text: 'fourth' })).result, 'Answer from claude-haiku-9 at medium reasoning.');
  } finally { run.instance.close(); }
  run = await coordinator({ claudeModel: 'claude-gone-1' });
  try {
    assert.equal((await run.instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from claude-opus-9 at medium reasoning.');
    assert.equal(run.instance.status().failure.model, 'claude-gone-1'); assert.equal(run.instance.status().running.model, 'claude-opus-9');
  } finally { run.instance.close(); }
  // Listed, but the account cannot run it: nothing was done, so the same request runs again on the model that worked.
  run = await coordinator();
  try {
    await run.instance.ask({ id: 'op-a', text: 'first' });
    run.settings.coordinatorClaudeModel = 'claude-ghost-0';
    const answer = await run.instance.ask({ id: 'op-b', text: 'second' });
    assert.equal(answer.status, 'completed'); assert.equal(answer.result, 'Answer from claude-opus-9 at medium reasoning.');
    assert.equal(run.instance.status().failure.model, 'claude-ghost-0'); assert.match(run.instance.status().failure.message, /does not exist or you do not have access/);
    const calls = await run.seen();
    assert.deepEqual(calls.turns.map(item => [item.request, item.model]), [['first', 'claude-opus-9'], ['second', 'claude-ghost-0'], ['second', 'claude-opus-9']]);
  } finally { run.instance.close(); }
  // Work that has begun is never run twice; a plain failure is not blamed on the model.
  run = await coordinator();
  try {
    await run.instance.ask({ id: 'op-a', text: 'first' });
    run.settings.coordinatorClaudeModel = 'claude-late-0';
    const failed = await run.instance.ask({ id: 'op-b', text: 'second' });
    assert.equal(failed.status, 'failed'); assert.match(failed.result, /claude-late-0 does not exist/);
    assert.equal(run.executed.length, 1, 'the tool ran once');
    assert.equal((await run.seen()).turns.filter(item => item.request === 'second').length, 1);
    assert.equal(run.instance.status().failure.model, 'claude-late-0');
    assert.equal((await run.instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from claude-opus-9 at medium reasoning.');
    const overloaded = await run.instance.ask({ id: 'op-d', text: 'fail plainly' });
    assert.equal(overloaded.status, 'failed'); assert.match(overloaded.result, /overloaded/);
    assert.equal(run.instance.status().failure.model, 'claude-late-0', 'an overloaded service refuses no model');
    assert.equal((await run.seen()).turns.filter(item => item.request === 'fail plainly').length, 1);
  } finally { run.instance.close(); }
});

test('a provider or a model is checked before it is saved', async () => {
  const { instance } = await coordinator({ available: id => id !== 'codex' });
  try {
    for (const [choice, reason] of [
      [{ provider: 'claude', model: 'made-up-9', effort: 'medium' }, /Claude Code does not list made-up-9/],
      [{ provider: 'claude', model: 'default', effort: 'medium' }, /Claude Code does not list default/],
      [{ provider: 'claude', model: 'claude-low-0', effort: 'medium' }, /Low 0 does not offer medium reasoning/],
      [{ provider: 'claude', model: 'fable', effort: 'max' }, /medium or high reasoning/],
      [{ provider: 'claude', model: 'alpha-1', effort: 'medium' }, /Claude Code does not list alpha-1/],
      [{ provider: 'gemini', model: null, effort: 'medium' }, /runs on Codex or on Claude Code/],
      [{ provider: 'codex', model: null, effort: 'medium' }, /Codex is not installed on this computer/],
    ]) await assert.rejects(instance.checkChoice(choice), error => { assert.match(error.message, reason); assert.equal(error.status, 400); return true; });
    assert.throws(() => instance.checkProvider('codex'), /not installed/);
    assert.equal(instance.checkProvider('claude').id, 'claude');
    await instance.checkChoice({ provider: 'claude', model: 'fable', effort: 'high' });
    await instance.checkChoice({ provider: 'claude', model: 'claude-fable-9-2[1m]'.replace('[1m]', ''), effort: 'medium' }).then(() => assert.fail('an ID Claude Code does not list as such is refused'), error => assert.match(error.message, /does not list/));
    await instance.checkChoice({ provider: 'claude', model: null, effort: 'medium' });
    assert.deepEqual(instance.status().provider.options, [{ id: 'codex', label: 'Codex', available: false }, { id: 'claude', label: 'Claude Code', available: true }]);
  } finally { instance.close(); }
});

test('changing provider waits for the running request, starts a new conversation and stops the other process', async () => {
  const { instance, settings, claude, seen } = await coordinator({ provider: 'codex' });
  try {
    assert.equal((await instance.ask({ id: 'op-a', text: 'first' })).result, 'Answer from alpha-1 at medium reasoning.');
    const slow = instance.ask({ id: 'op-slow', text: 'slow request' });
    await until(() => instance.state === 'working' && instance.active?.turnId, 'a running request');
    settings.coordinatorProvider = 'claude';
    let status = instance.status();
    assert.equal(status.provider.id, 'claude'); assert.equal(status.provider.busyOn, 'Codex', 'the running request stays with Codex');
    assert.equal(status.running, null, 'nothing runs on Claude Code yet');
    assert.equal((await slow).result, 'Answer from alpha-1 at medium reasoning.');
    assert.equal(claude.child, null, 'Claude Code is not started before a request needs it');
    assert.equal((await instance.ask({ id: 'op-b', text: 'second' })).result, 'Answer from claude-opus-9 at medium reasoning.');
    await until(() => !instance.child, 'the Codex process to stop');
    status = instance.status();
    assert.equal(status.provider.busyOn, null); assert.equal(status.running.model, 'claude-opus-9'); assert.equal(status.state, 'idle');
    assert.match(instance.log.map(entry => entry.text).join('\n'), /Mr\. Mak's coordinator is now Claude Code\. The Codex process was stopped; its conversation is not carried over, the last requests are passed along\./);
    assert.deepEqual((await seen()).turns.map(item => item.request), ['second'], 'no request was sent to both');
    // And back: a new Codex conversation, the Claude Code process stopped, the same list of requests.
    settings.coordinatorProvider = 'codex';
    assert.equal((await instance.ask({ id: 'op-c', text: 'third' })).result, 'Answer from alpha-1 at medium reasoning.');
    await until(() => !claude.child, 'the Claude Code process to stop');
    assert.equal(instance.state, 'idle', 'the provider in use decides the state, not the one that was stopped');
    assert.deepEqual([...instance.operations.values()].map(item => [item.id, item.status]), [['op-a', 'completed'], ['op-slow', 'completed'], ['op-b', 'completed'], ['op-c', 'completed']]);
    assert.equal(instance.status().provider.id, 'codex'); assert.equal(instance.status().running.model, 'alpha-1');
  } finally { instance.close(); }
});

test('the service saves the provider and a model for each provider', async () => {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-coordinator-providers-'));
  await mkdir(path.join(repo, 'workspace'));
  await writeFile(path.join(repo, 'workspace/workspace.json'), '{"entities":[]}');
  const options = { repo, uiDir: repo, mcpOptions: { home: repo, env: {} }, coordinatorOptions: { command, claudeCommand, available: () => true } };
  let service = await createService(options);
  const call = async (route, data, method = data === undefined ? 'GET' : 'POST') => {
    const response = await fetch(service.origin + '/api' + route, { method, headers: { Authorization: `Bearer ${service.token}`, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: data === undefined ? undefined : JSON.stringify(data) });
    return { status: response.status, body: await response.json() };
  };
  const saved = async () => JSON.parse(await readFile(path.join(repo, '.mrmak/settings.json'), 'utf8'));
  try {
    let boot = (await call('/bootstrap')).body;
    assert.equal(boot.settings.coordinatorProvider, 'codex', 'Codex stays the coordinator until Claude Code is chosen');
    assert.equal(boot.coordinatorRuntime.status.provider.id, 'codex');
    assert.equal((await call('/coordinator/model', { model: 'beta-2', effort: 'medium' })).status, 200);

    // The other provider's models can be read before it is chosen; a model is saved for its own provider only.
    const listed = await call('/coordinator/models?provider=claude');
    assert.equal(listed.status, 200); assert.equal(listed.body.provider, 'claude'); assert.ok(listed.body.models.some(item => item.id === 'fable'));
    assert.equal((await call('/coordinator/models?provider=gemini')).status, 400);
    assert.equal((await call('/coordinator/model', { provider: 'claude', model: 'beta-2' })).status, 400, 'a Codex model is not a Claude Code model');
    assert.equal((await call('/coordinator/model', { provider: 'codex', model: 'fable' })).status, 400);
    assert.equal((await call('/coordinator/model', { provider: 'claude', model: 'fable', effort: 'high' })).status, 200);
    assert.deepEqual({ codex: (await saved()).coordinatorModel, claude: (await saved()).coordinatorClaudeModel, provider: (await saved()).coordinatorProvider }, { codex: 'beta-2', claude: 'fable', provider: 'codex' }, 'saving a model does not change the provider');

    const refused = await call('/coordinator/provider', { provider: 'gemini' });
    assert.equal(refused.status, 400); assert.match(refused.body.error, /runs on Codex or on Claude Code/);
    const chosen = await call('/coordinator/provider', { provider: 'claude' });
    assert.equal(chosen.status, 200); assert.equal(chosen.body.provider.id, 'claude'); assert.deepEqual(chosen.body.saved, { model: 'fable', effort: 'high' });
    assert.equal((await saved()).coordinatorProvider, 'claude');
    const answer = await call('/coordinator', { id: 'service-claude-1', text: 'summarise the planning notes for the autumn release in detail' });
    assert.equal(answer.body.status, 'completed'); assert.equal(answer.body.result, 'Answer from claude-fable-9-2 at high reasoning.');
    const runtime = (await call('/coordinator/runtime')).body;
    assert.equal(runtime.status.running.model, 'claude-fable-9-2'); assert.deepEqual(runtime.status.provider.account, { type: 'subscription', plan: 'Claude Max' });
    assert.ok(runtime.log.some(entry => /Claude Code process started/.test(entry.text)));
    // What Mr. Mak is told about itself when it asks.
    assert.deepEqual(await service.coordinator.execute('get_app_settings', {}, 'service-claude-1'), { voice: 'cedar', style: boot.settings.voiceStyle, provider: 'Claude Code', model: 'fable', runningModel: 'claude-fable-9-2', effort: 'high', billing: 'Claude Code sign-in for the coordinator; OpenAI API key for voice' });
  } finally { await service.close(); }

  service = await createService(options);
  try {
    const boot = (await call('/bootstrap')).body;
    assert.deepEqual({ provider: boot.settings.coordinatorProvider, codex: boot.settings.coordinatorModel, claude: boot.settings.coordinatorClaudeModel }, { provider: 'claude', codex: 'beta-2', claude: 'fable' });
    assert.equal(boot.coordinatorRuntime.status.provider.id, 'claude'); assert.equal(boot.coordinatorRuntime.status.running, null);
  } finally { await service.close(); }

  // A provider whose CLI is not installed cannot be chosen, and nothing changes.
  service = await createService({ ...options, coordinatorOptions: { command, claudeCommand, available: id => id !== 'codex' } });
  try {
    const refused = await call('/coordinator/provider', { provider: 'codex' });
    assert.equal(refused.status, 400); assert.match(refused.body.error, /Codex is not installed on this computer/);
    assert.equal((await call('/bootstrap')).body.settings.coordinatorProvider, 'claude');
  } finally { await service.close(); }
});
