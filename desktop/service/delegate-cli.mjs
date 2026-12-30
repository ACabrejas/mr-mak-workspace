// A workspace terminal can only manage its own children. Tasks arrive via stdin
// to keep user text out of the OS process list and shell quoting rules.
import { stdin } from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

export async function delegate(target) {
  const prefix = 'MRMAK_' + target.toUpperCase();
  const url = process.env[prefix + '_URL'], grant = process.env[prefix + '_GRANT'];
  async function request(path = '', data) {
    if (!grant || !url || !/^http:\/\/127\.0\.0\.1:\d+\/api\/sessions\/[\w-]+\/(gemini|codex)$/.test(url) || !url.endsWith('/' + target)) throw new Error('Use a running Mr. Mak Antigravity or Codex terminal.');
    const res = await fetch(url + path, {
      method: data ? 'POST' : 'GET', redirect: 'error',
      headers: { authorization: `Bearer ${grant}`, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    const value = await res.json();
    if (!res.ok) throw new Error(value.error || 'Delegation request failed.');
    return value;
  }

  async function run([command, arg]) {
    if (command === 'models') return (await request('?models=1')).models;
    if (command === 'list') return (await request()).jobs;
    if (command === 'start' && arg) {
      let prompt = '';
      for await (const chunk of stdin.setEncoding('utf8')) prompt += chunk;
      return request('', { model: arg, prompt });
    }
    if (command === 'cancel' && arg) return request('/' + encodeURIComponent(arg) + '/cancel', {});
    if (command === 'wait' && arg) {
      for (;;) {
        const job = (await request()).jobs.find(item => item.id === arg);
        if (!job) throw new Error('Unknown delegated task.');
        if (job.status !== 'running') return job;
        await sleep(1500);
      }
    }
    throw new Error('Use models, list, start MODEL < task.txt, wait ID, or cancel ID.');
  }

  try {
    const result = await run(process.argv.slice(2));
    console.log(JSON.stringify(result));
    if (['failed', 'cancelled'].includes(result.status) && process.argv[2] !== 'cancel') process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
