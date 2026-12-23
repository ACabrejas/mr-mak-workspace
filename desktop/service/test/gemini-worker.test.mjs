import assert from 'node:assert/strict';
import test from 'node:test';
import { listGeminiModels, startGeminiWorker } from '../gemini-worker.mjs';

const model = 'gemini-4-neon-low';
const options = { model, cwd: process.cwd(), prompt: '--model other\n"第二行"\n/exit' };
const mockCli = source => args => ({
  file: process.execPath,
  args: ['-e', args[0] === 'models'
    ? 'console.log("gemini-4-neon-low\\tGemini Neon (Low)\\nclaude-opus\\tClaude Opus\\ngemini-pro-orchestrator\\tOrchestrator")'
    : source, '--', ...args],
});

test('only direct Gemini models can start a worker', async () => {
  const cli = mockCli('throw Error("unexpected run")');
  assert.deepEqual(await listGeminiModels(cli), [{ id: model, label: 'Gemini Neon (Low)' }]);
  await assert.rejects(startGeminiWorker({ ...options, model: 'claude-opus' }, cli).done, /available Gemini/);
});

test('worker pins model, streams one literal prompt, and reports tool names and response only', async t => {
  const steps = [];
  const previous = process.env.MRMAK_GEMINI_TOKEN;
  process.env.MRMAK_GEMINI_TOKEN = 'test';
  t.after(() => {
    if (previous === undefined) delete process.env.MRMAK_GEMINI_TOKEN;
    else process.env.MRMAK_GEMINI_TOKEN = previous;
  });
  const cli = mockCli(`
    const assert = require('node:assert/strict');
    assert.equal(process.env.MRMAK_GEMINI_TOKEN, undefined);
    assert.deepEqual(process.argv.slice(1), ['--model', '${model}', '--no-server', '--disable-slash-commands',
      '--input-format', 'stream-json', '--output-format', 'stream-json']);
    const event = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    assert.equal(event.event, 'user');
    console.log(JSON.stringify({event:'step_update',step_update:{state:'ACTIVE',step_type:'tool',tool_name:'read_file',text_delta:'hidden'}}));
    console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:event.message.content}}));
  `);
  const worker = startGeminiWorker({ ...options, onStep: step => steps.push(step) }, cli);
  assert.equal(await worker.done, options.prompt);
  assert.deepEqual(steps, ['read_file']);
});

test('a failed result or a missing result never counts as success', async () => {
  const cli = mockCli("console.log(JSON.stringify({event:'result',result:{status:'ERROR',error:'Quota exceeded'}}))");
  await assert.rejects(startGeminiWorker(options, cli).done, /Quota exceeded/);
  await assert.rejects(startGeminiWorker(options, mockCli('')).done, /without a successful result/);
});

test('cancel stops the active process', async () => {
  const cli = mockCli(`
    console.log(JSON.stringify({event:'step_update',step_update:{state:'ACTIVE',step_type:'agent_response'}}));
    setTimeout(() => {}, 3000);
  `);
  const worker = startGeminiWorker({ ...options, onStep: () => worker.cancel() }, cli);
  await assert.rejects(worker.done, { name: 'AbortError' });
});
