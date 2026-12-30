import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { secret, publicError } from './util.mjs';
import { listGeminiModels, startGeminiWorker } from './gemini-worker.mjs';

import { listCodexModels, startCodexWorker, validCodexModel } from './codex-worker.mjs';

// Only a running parent's terminal gets this capability. Never serialize it
// into session metadata or give it access to the general desktop API.
export class Delegation {
  grants = new Map();
  history = new Map();
  running = new Map();
  closed = false;

  constructor(target, { start, models } = {}) {
    if (!['gemini', 'codex'].includes(target)) throw new Error('Unknown delegation target.');
    this.target = target;
    this.label = target === 'codex' ? 'Codex' : 'Gemini';
    this.start = start ?? (target === 'codex' ? startCodexWorker : startGeminiWorker);
    this.models = models ?? (target === 'codex' ? listCodexModels : listGeminiModels);
  }

  accepts(agent) {
    return agent === 'antigravity' || (agent === 'codex' && this.target === 'gemini');
  }

  environment(id, origin) {
    const grant = secret();
    this.grants.set(id, grant);
    const prefix = 'MRMAK_' + this.target.toUpperCase();
    return {
      [prefix + '_GRANT']: grant,
      [prefix + '_URL']: origin + '/api/sessions/' + id + '/' + this.target,
      [prefix + '_NODE']: process.execPath,
      [prefix + '_CLI']: fileURLToPath(new URL('./delegate-' + this.target + '.mjs', import.meta.url)),
    };
  }

  jobs(id) { return this.history.get(id) || []; }

  agents(id) {
    return this.jobs(id).filter(job => job.status === 'running').map(({ id, model, startedAt, step }) => {
      const [modelId, effort] = model.split(':');
      return { id, name: this.label + ' subagent', type: this.label, model: modelId, effort, startedAt, updatedAt: startedAt, step };
    });
  }

  launch(session, { model, prompt }) {
    if (this.closed || !this.accepts(session.agent) || !session.open || !session.process) throw new Error('Open a compatible running chat first.');
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32000) throw new Error('Enter a task of up to 32,000 characters.');
    const valid = this.target === 'codex' ? validCodexModel(model) : typeof model === 'string' && /^gemini-[a-z0-9.-]{1,100}$/i.test(model);
    if (!valid) throw new Error('Select a ' + this.label + ' model.');
    const jobs = this.jobs(session.id);
    const job = { id: randomUUID(), model, prompt: prompt.trim(), status: 'running', step: 'Starting', result: '', startedAt: new Date().toISOString() };
    const boardEnv = this.boards?.environment(session, job.id);
    let worker;
    try {
      const task = boardEnv?.MSGBOARD_INSTRUCTIONS ? job.prompt + '\n\n' + boardEnv.MSGBOARD_INSTRUCTIONS : job.prompt;
      // Only the owning session can grant bypass. Ignore any request-body flags.
      const bypass = this.target === 'gemini' && session.agent === 'antigravity' && session.bypass === true;
      worker = this.start({ boardEnv, parentAgent: session.agent, bypass, cwd: session.cwd, model, prompt: task, onStep: step => {
        if (job.status === 'running') job.step = step;
      } });
    } catch (error) { this.boards?.revoke(boardEnv); throw error; }
    this.running.set(job.id, worker);
    jobs.unshift(job);
    this.history.set(session.id, jobs);
    const finish = (status, result) => {
      this.boards?.revoke(boardEnv);
      this.running.delete(job.id);
      if (job.status === 'running') Object.assign(job, { status, step: '', result: String(result).slice(0, 64000) });
      let completed = 0;
      this.history.set(session.id, this.jobs(session.id).filter(item => item.status === 'running' || ++completed <= 20));
    };
    worker.done.then(text => finish('completed', text), error => finish('failed', publicError(error)));
    return job;
  }

  cancel(id, jobId) {
    const job = this.jobs(id).find(item => item.id === jobId);
    if (!job) throw new Error('Unknown ' + this.label + ' task.');
    if (job.status === 'running') {
      this.running.get(job.id)?.cancel();
      Object.assign(job, { status: 'cancelled', step: '', result: '' });
    }
    return job;
  }

  stop(id) {
    this.grants.delete(id);
    for (const job of this.jobs(id)) if (job.status === 'running') this.cancel(id, job.id);
  }

  close() {
    this.closed = true;
    for (const id of this.history.keys()) this.stop(id);
    this.grants.clear();
  }
}
