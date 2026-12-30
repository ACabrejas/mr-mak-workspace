import assert from 'node:assert/strict';
import test from 'node:test';
import { listCodexModels, startCodexWorker } from '../codex-worker.mjs';
import { Delegation } from '../delegation.mjs';

const options = { cwd: process.cwd(), prompt: '--resume\n"第二行" & echo', model: 'test-model:high' };
const cli = (source, expectBypass = false) => ({ file: process.execPath, args: ['-e', `
  const assert = require('node:assert/strict');
  const args = process.argv.slice(1);
  for (const name of ['MRMAK_CODEX_GRANT', 'MRMAK_GEMINI_GRANT', 'CODEX_THREAD_ID']) assert.equal(process.env[name], undefined);
  const emit = value => console.log(JSON.stringify(value));
  if (args[0] === 'debug') {
    assert.deepEqual(args, ['debug', 'models']);
    const item = {slug:'test-model', visibility:'list', supported_reasoning_levels:[{effort:'high'}]};
    emit({models:[item, {...item, visibility:'hide'}]});
  } else {
    assert.deepEqual(args, ['exec', '--json', '--ephemeral', '--ignore-user-config', '--skip-git-repo-check',
      ...${JSON.stringify(expectBypass ? ['--dangerously-bypass-approvals-and-sandbox'] : ['--sandbox', 'workspace-write'])},
      '--model', 'test-model', '--effort', 'high', '-']);
    assert.equal(require('node:fs').readFileSync(0, 'utf8'), ${JSON.stringify(options.prompt)});
    emit({type:'turn.started'});
    emit({type:'item.completed',item:{type:'reasoning',text:'private'}});
    ${source}
  }
`, '--'] });

test('Codex uses an available model and effort, stdin only, clean env and final answer only', async t => {
  const command = cli("emit({type:'item.completed',item:{type:'agent_message',text:'Done'}}); emit({type:'turn.completed'});");
  for (const key of ['MRMAK_CODEX_GRANT', 'MRMAK_GEMINI_GRANT', 'CODEX_THREAD_ID']) {
    const old = process.env[key];
    process.env[key] = 'parent-only';
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  }
  assert.deepEqual(await listCodexModels(command), [{ id: options.model }]);
  const steps = [];
  assert.equal(await startCodexWorker({ ...options, onStep: step => steps.push(step) }, command).done, 'Done');
  assert.deepEqual(steps, ['Working']);
  await assert.rejects(startCodexWorker({ ...options, model: 'unknown:high' }, command).done, /available Codex/);
});

test('only an explicitly bypassed Antigravity parent authorizes Codex bypass', async () => {
  const success = "emit({type:'item.completed',item:{type:'agent_message',text:'Done'}}); emit({type:'turn.completed'});";
  for (const bypass of [true, false, undefined, 'true']) {
    let done;
    const jobs = new Delegation('codex', { start(input) {
      const worker = startCodexWorker(input, cli(success, bypass === true));
      done = worker.done;
      return worker;
    } });
    const parent = { id: 'tab', open: true, process: {}, cwd: options.cwd, agent: 'antigravity', bypass };
    const job = jobs.launch(parent, { ...options, bypass: bypass !== true, parentAgent: 'codex' });
    assert.equal(await done, 'Done');
    assert.equal(job.status, 'completed');
    jobs.close();
  }
  for (const parentAgent of ['codex', undefined]) {
    assert.equal(await startCodexWorker({ ...options, parentAgent, bypass: true }, cli(success)).done, 'Done');
  }
});

test('Codex workers reject failed or incomplete turns, and can be cancelled', async () => {
  await assert.rejects(startCodexWorker(options, cli("emit({type:'turn.failed',error:{message:'Offline'}})")).done, /Offline/);
  await assert.rejects(startCodexWorker(options, cli("emit({type:'item.completed',item:{type:'agent_message',text:'Partial'}})")).done, /final answer/);
  const worker = startCodexWorker({ ...options, onStep: () => worker.cancel() }, cli('setTimeout(()=>{},10000)'));
  await assert.rejects(worker.done, { name: 'AbortError' });
});

test('Codex jobs are isolated by Antigravity parent and stop when its terminal exits', async () => {
  const tasks = new Delegation('codex', { start: () => {
    const worker = Promise.withResolvers();
    return { done: worker.promise, cancel: () => worker.reject(new Error('Cancelled')) };
  } });
  const parent = { id: 'one', agent: 'antigravity', open: true, process: {}, cwd: options.cwd };
  assert.throws(() => tasks.launch({ ...parent, agent: 'codex' }, options));
  assert.throws(() => tasks.launch(parent, { ...options, model: '--resume:high' }));
  const first = tasks.launch(parent, options);
  const second = tasks.launch({ ...parent, id: 'two' }, options);
  assert.throws(() => tasks.cancel('two', first.id));
  assert.equal(tasks.agents('one')[0].type, 'Codex');
  tasks.stop('one');
  assert.equal(first.status, 'cancelled');
  assert.equal(second.status, 'running');
  tasks.close();
  assert.equal(second.status, 'cancelled');
});
