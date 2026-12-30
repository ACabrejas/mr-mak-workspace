import { execFile, spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { childEnvironment, commandPath, wrapCommand } from './agents.mjs';
import { toolProgress } from './agent-progress.mjs';

const execute = promisify(execFile);

function cli() {
  const file = commandPath('agy');
  if (!file) throw new Error('Install Antigravity CLI and sign in before delegating to Gemini.');
  return args => wrapCommand(file, args);
}

function environment() {
  const env = childEnvironment();
  for (const name of Object.keys(env)) if (/^MRMAK_/i.test(name)) delete env[name];
  return env;
}

export async function listGeminiModels(command = cli(), signal) {
  const { file, args } = command(['models']);
  const { stdout } = await execute(file, args, { env: environment(), windowsHide: true, timeout: 20000, signal });
  // Orchestrator IDs also start with gemini- but can delegate to another family.
  const models = [];
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^(gemini-[a-z0-9.-]+)\s+(Gemini\s+.+)$/i.exec(line.trim());
    if (match && !/orchestrator/i.test(match[1])) models.push({ id: match[1], label: match[2] });
  }
  if (!models.length) throw new Error('Antigravity reported no Gemini models. Check agy models and your sign-in.');
  return models;
}

// Pin the model (including its effort suffix) and send exactly one turn over
// stdin. Embedded server mode keeps cancellation local to this worker.
export function startGeminiWorker({ model, cwd, prompt, boardEnv, parentAgent, bypass, onStep = () => {} }, command) {
  const controller = new AbortController();
  const { signal } = controller;
  async function run() {
    if (!isAbsolute(cwd) || typeof prompt !== 'string' || !prompt.trim()) throw new Error('A project folder and prompt are required.');
    const agy = command || cli();
    const models = await listGeminiModels(agy, signal);
    if (!models.some(item => item.id === model)) throw new Error('Select an available Gemini model from agy models.');
    signal.throwIfAborted();
    const { file, args } = agy(['--model', model, '--no-server', '--disable-slash-commands',
      ...(parentAgent === 'antigravity' && bypass === true ? ['--dangerously-skip-permissions'] : []),
      '--input-format', 'stream-json', '--output-format', 'stream-json']);
    const child = spawn(file, args, { cwd, env: { ...environment(), ...boardEnv }, windowsHide: true, signal });
    let result, lastStep, diagnostic = '', denied = false;
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('line', line => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      if (event?.event === 'result') result = event.result;
      const update = event?.step_update;
      if (!update || signal.aborted) return;
      // Never forward tool arguments, tool output or model thought text.
      const step = update.state === 'ACTIVE' && update.step_type === 'tool'
        ? toolProgress(update.tool_name)
        : update.step_type === 'agent_response' && update.text_delta ? 'Writing'
          : ['thought', 'thinking'].includes(update.step_type) ? 'Thinking' : 'Working';
      if (step !== lastStep) { lastStep = step; onStep(step); }
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      diagnostic = (diagnostic + chunk).slice(-2000);
      if (/denied|permissions\.allow|requires approval/i.test(diagnostic)) denied = true;
    });
    // An early CLI exit can close stdin. Its result or exit code gives the reason.
    child.stdin.on('error', () => {});
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
      child.stdin.end(JSON.stringify({ event: 'user', message: { content: prompt } }) + '\n');
    });
    signal.throwIfAborted();
    // Headless agy can report SUCCESS with an empty reply after a denied tool.
    if (parentAgent === 'antigravity' && denied) {
      throw new Error('Antigravity denied a worker tool request. Check for partial work before retrying.');
    }
    if (code !== 0 || result?.status !== 'SUCCESS' || typeof result.response !== 'string') {
      throw new Error(result?.error || diagnostic.trim() || 'Antigravity exited without a successful result.');
    }
    return denied ? 'Antigravity denied a tool request. Verify the work before relying on it.\n' + result.response : result.response;
  }
  return { cancel: () => controller.abort(), done: run() };
}
