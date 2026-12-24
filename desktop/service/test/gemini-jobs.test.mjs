import test from 'node:test';
import assert from 'node:assert/strict';
import { Delegation } from '../delegation.mjs';

test('overlapping Gemini jobs retain their chat, step and result and stop with the parent', async () => {
  const workers = [];
  const parent = { id: 'parent', agent: 'codex', open: true, process: {}, cwd: process.cwd() };
  const tasks = new Delegation('gemini', { start(options) {
    const worker = Promise.withResolvers();
    assert.equal(options.cwd, parent.cwd);
    workers.push(worker);
    options.onStep('Reading');
    return { done: worker.promise, cancel: () => worker.reject(new Error('Stopped')) };
  } });
  const launch = prompt => tasks.launch(parent, { model: 'gemini-example', prompt });
  const first = launch('A'), second = launch('B');
  assert.equal(tasks.agents(parent.id)[0].step, 'Reading');
  assert.deepEqual(tasks.agents('other'), []);
  assert.throws(() => tasks.cancel('other', first.id));
  workers[1].resolve('OK');
  await workers[1].promise;
  assert.equal(second.result, 'OK');
  const third = launch('C');
  workers[0].reject(new Error('Unavailable'));
  await assert.rejects(workers[0].promise);
  assert.equal(first.status, 'failed');
  assert.equal(tasks.agents(parent.id)[0].id, third.id);
  tasks.stop(parent.id);
  await assert.rejects(workers[2].promise);
  assert.equal(third.status, 'cancelled');
  assert.equal(tasks.agents(parent.id).length, 0);
  assert.throws(() => launch(' '));
  tasks.close();
  assert.throws(() => launch('Closed'));
});
