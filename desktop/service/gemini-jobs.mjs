import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { secret, publicError } from './util.mjs';
import { listGeminiModels, startGeminiWorker } from './gemini-worker.mjs';

// Only a running parent's terminal gets this capability. Never serialize it
// into session metadata or give it access to the general desktop API.
export class GeminiJobs {
  grants = new Map();
  history = new Map();
  running = new Map();
  closed = false;

  constructor({ start = startGeminiWorker, models = listGeminiModels } = {}) {
    this.start = start;
    this.models = models;
  }

  environment(id, origin) {
    const grant = secret();
    this.grants.set(id, grant);
    return {
      MRMAK_GEMINI_GRANT: grant,
      MRMAK_GEMINI_URL: `${origin}/api/sessions/${id}/gemini`,
      MRMAK_GEMINI_NODE: process.execPath,
      MRMAK_GEMINI_CLI: fileURLToPath(new URL('./gemini-cli.mjs', import.meta.url)),
    };
  }

  jobs(id) { return this.history.get(id) || []; }

  agents(id) {
    return this.jobs(id).filter(job => job.status === 'running').map(({ id, model, startedAt, step }) =>
      ({ id, name: model, type: 'Gemini', startedAt, updatedAt: startedAt, step }));
  }

  launch(session, { model, prompt }) {
    if (this.closed || session.agent !== 'codex' || !session.open || !session.process) throw new Error('Open a running Codex chat first.');
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32000) throw new Error('Enter a task of up to 32,000 characters.');
    if (typeof model !== 'string' || !/^gemini-[a-z0-9.-]{1,100}$/i.test(model)) throw new Error('Select a Gemini model.');
    const jobs = this.jobs(session.id);
    const job = { id: randomUUID(), model, prompt: prompt.trim(), status: 'running', step: 'Starting', result: '', startedAt: new Date().toISOString() };
    const worker = this.start({ cwd: session.cwd, model, prompt: job.prompt, onStep: step => {
      if (job.status === 'running') job.step = step;
    } });
    this.running.set(job.id, worker);
    jobs.unshift(job);
    this.history.set(session.id, jobs);
    const finish = (status, result) => {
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
    if (!job) throw new Error('Unknown Gemini task.');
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
