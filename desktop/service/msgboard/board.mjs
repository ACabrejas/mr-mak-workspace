import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { dashboard } from './gateway.mjs';

const script = fileURLToPath(new URL('./daemon.py', import.meta.url));

export class Board {
  constructor(manager, config) {
    this.manager = manager;
    this.config = config;
    this.dir = path.join(manager.dir, config.id);
    this.status = 'stopped';
    this.tokens = new Map();
    this.unread = this.tasks = 0;
  }

  async api(route, token = this.operator, body) {
    const response = await fetch(this.upstream + '/v1/' + route, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'X-Msgboard-Token': token },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Board request failed (' + response.status + ').');
    return response.json();
  }

  async start(restart = false) {
    if (this.config.mode === 'disabled') throw new Error('This project board is disabled.');
    if (this.starting) return this.starting;
    if (this.manager.closed) throw new Error('Workspace closing.');
    if (this.status === 'running' && !restart) return;
    this.starting = this.launch().catch(async error => {
      await this.stop();
      this.status = 'error';
      this.error = error.code === 'ENOENT' ? 'Run scripts/setup-msgboard.ps1 first.' : 'Board startup failed. Check the local runtime and board lock.';
      throw new Error(this.error);
    }).finally(() => { this.starting = null; });
    return this.starting;
  }

  async launch() {
    await this.stop();
    this.error = undefined;
    this.status = 'starting';
    const child = this.child = spawn(this.manager.python, ['-I', '-u', script, '--data-dir', this.dir], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
      env: Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(SystemRoot|Path|USERPROFILE|LOCALAPPDATA|TEMP|TMP|APPDATA|WINDIR)$/i.test(key))),
    });
    child.stdin.on('error', () => {});
    this.exited = once(child, 'close').catch(() => {}).then(() => {
      if (this.child === child) {
        this.status = 'error';
        this.error = 'Board stopped unexpectedly.';
        this.web?.dispose();
      }
    });
    const lines = createInterface({ input: child.stdout });
    const { port } = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Board startup timeout')), 20000);
      child.once('error', reject);
      child.once('close', () => { clearTimeout(timer); reject(new Error('Board unavailable')); });
      lines.once('line', line => {
        clearTimeout(timer);
        try { resolve(JSON.parse(line)); } catch (error) { reject(error); }
      });
    });
    if (!Number.isInteger(port)) throw new Error('Invalid board port.');
    this.upstream = 'http://127.0.0.1:' + port;
    this.operator = (await readFile(path.join(this.dir, 'operator.token'), 'utf8')).trim();
    await this.api('me');
    this.web = await dashboard(this, this.manager.origin, () => this.manager.wake.human(this.config.id));
    await Promise.all(this.manager.members(this).map(m => this.identity(m)));
    if (child.exitCode !== null) throw new Error('Board exited.');
    if (this.config.mode === 'disabled') throw new Error('Board disabled during startup.');
    this.status = 'running';
    this.config.started = true;
    await this.manager.save();
  }

  async stop() {
    this.epoch = (this.epoch || 0) + 1;
    const child = this.child;
    this.child = undefined;
    this.status = 'stopped';
    this.web?.dispose();
    this.web = null;
    this.tokens.clear();
    child?.stdin.end('stop\n');
    await this.exited;
  }

  identity(m) {
    const handle = m.handle;
    if (!this.tokens.has(handle)) {
      const creating = this.provision(m, handle).catch(error => {
        if (this.tokens.get(handle) === creating) this.tokens.delete(handle);
        throw error;
      });
      this.tokens.set(handle, creating);
    }
    return this.tokens.get(handle);
  }

  async provision(m, handle) {
    const { code } = await this.api('invites', this.operator, {
      kind: 'agent', role: 'member', max_uses: 1, expires_in_seconds: 60, join_open_channels: true,
    });
    const { token } = await this.api('join', this.operator, { code, name: handle });
    if (m.cursor == null) {
      const page = await this.api('activity?limit=1', token);
      m.cursor = page.next_cursor;
      if (!m.worker) await this.manager.save();
    }
    return token;
  }

  async poll() {
    if (this.config.mode === 'disabled' || this.transition || this.status !== 'running' || this.polling) return;
    const epoch = this.epoch;
    const stale = () => this.epoch !== epoch || this.transition || this.status !== 'running';
    this.polling = true;
    try {
      const [activity, tasks] = await Promise.all([this.api('activity?unread=true&limit=200'), this.api('tasks/unread')]);
      if (stale()) return;
      this.unread = activity.messages.length;
      this.tasks = tasks.open;
      let changed = false;
      for (const m of this.manager.members(this)) {
        const token = await this.identity(m);
        if (stale()) return;
        if (this.config.mode !== 'autonomous') continue;
        const page = await this.api('activity?after=' + m.cursor, token);
        if (stale()) return;
        if (!this.manager.members(this).includes(m)) continue;
        if (this.manager.enabled(this.config.id, m.id)) for (const msg of page.messages) {
          this.manager.wake.enqueue(this.config.id, m.id, {
            channelId: msg.channel_id, threadId: msg.thread_id || msg.id, messageId: msg.id,
          });
        }
        changed ||= page.next_cursor !== m.cursor;
        m.cursor = page.next_cursor;
      }
      if (changed) await this.manager.save();
      this.error = undefined;
    } catch { if (!stale()) this.error = 'Board sync interrupted. Restart the board if this persists.'; }
    finally { this.polling = false; }
  }
}
