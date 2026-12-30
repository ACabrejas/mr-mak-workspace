import { execFile, spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { childEnvironment, codexBinary } from './agents.mjs';
import { toolProgress } from './agent-progress.mjs';

const execute = promisify(execFile);

function environment() {
  const env = childEnvironment();
  for (const key of Object.keys(env)) {
    if (/^(MRMAK_|CODEX_INTERNAL_ORIGINATOR_OVERRIDE$)/i.test(key)) delete env[key];
  }
  return env;
}

export const validCodexModel = id => typeof id === 'string' && /^[a-z0-9][a-z0-9.-]{0,99}:[a-z][a-z0-9_-]{0,31}$/i.test(id);

export async function listCodexModels(command = codexBinary(), signal) {
  const { stdout } = await execute(command.file, [...command.args, 'debug', 'models'], {
    env: environment(), timeout: 30000, maxBuffer: 16 * 1024 * 1024, windowsHide: true, signal,
  });
  const { models } = JSON.parse(stdout);
  const options = models.filter(model => model.visibility === 'list')
    .flatMap(model => (model.supported_reasoning_levels || []).map(({ effort }) => ({ id: model.slug + ':' + effort })))
    .filter(({ id }) => validCodexModel(id));
  if (!options.length) throw new Error('Codex reported no available models. Check codex debug models and your sign-in.');
  return options;
}

// Each invocation owns a fresh turn. Never resume a workspace thread or pass
// the parent's prompt, service tokens or thread identity.
export function startCodexWorker({ model, cwd, prompt, boardEnv, parentAgent, bypass, onStep = () => {} }, command) {
  const controller = new AbortController();
  const { signal } = controller;
  async function run() {
    if (!isAbsolute(cwd) || !validCodexModel(model) || typeof prompt !== 'string' || !prompt.trim()) throw new Error('Invalid Codex task.');
    const { file, args } = command ?? codexBinary();
    const models = await listCodexModels({ file, args }, signal);
    if (!models.some(item => item.id === model)) throw new Error('Select an available Codex model and effort.');
    signal.throwIfAborted();
    const [slug, effort] = model.split(':');
    const permissions = parentAgent === 'antigravity' && bypass === true
      ? ['--dangerously-bypass-approvals-and-sandbox']
      : ['--sandbox', 'workspace-write'];
    const child = spawn(file, [...args, 'exec', '--json', '--ephemeral', '--ignore-user-config',
      '--skip-git-repo-check', ...permissions, '--model', slug, '--effort', effort, '-'],
    { cwd, env: { ...environment(), ...boardEnv }, windowsHide: true, signal });
    let result = '', failure = '', completed = false;
    const lines = createInterface({ input: child.stdout });
    lines.on('line', line => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event?.type === 'turn.started') onStep('Working');
      if (event?.type === 'item.started') {
        const item = event.item;
        if (item?.type === 'reasoning') onStep('Thinking');
        else if (item?.type === 'agent_message') onStep('Writing');
        else if (item) onStep(item.type === 'file_change' ? 'Editing' : toolProgress(item.tool || item.type));
      }
      if (event?.type === 'item.completed' && event.item?.type === 'agent_message') result = event.item.text;
      if (event?.type === 'turn.completed') completed = true;
      if (event?.type === 'turn.failed') failure = event.error?.message || 'Codex turn failed.';
    });
    // Diagnostics may contain private tool arguments. Only return structured output.
    child.stderr.resume();
    child.stdin.on('error', () => {});
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
      child.stdin.end(prompt);
    });
    signal.throwIfAborted();
    if (failure || code !== 0 || !completed || typeof result !== 'string' || !result.trim()) {
      throw new Error(failure || 'Codex exited without a final answer. Check your Codex CLI version and sign-in.');
    }
    return result;
  }
  return { done: run(), cancel: () => controller.abort() };
}
