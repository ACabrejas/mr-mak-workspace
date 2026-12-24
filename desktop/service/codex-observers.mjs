import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { codexForks, codexTranscript, codexWriterBusy, readCodexMetadata } from './codex-history.mjs';
import { codexChildState } from './mobile-transcript.mjs';

// Older versions could follow a fork as though it were /new. Only repair
// a pre-existing owner row when both rollouts confirm the same terminal.
export async function repairForkBinding(session, items) {
  const file = await codexTranscript(session.nativeId);
  const fork = file && await readCodexMetadata(file);
  if (!fork?.forkParent || fork.originator !== 'mrmak_chat_' + session.id) return;
  const original = await codexTranscript(fork.forkParent);
  const parent = original && await readCodexMetadata(original);
  if (parent?.originator !== fork.originator || parent.cwd !== fork.cwd || parent.source !== 'cli') return;
  if (![...items.values()].some(item => item.nativeId === parent.id)) {
    session.nativeId = parent.id;
    session.lastCompletedId = null;
    session.preview = '';
    return true;
  }
}

export class CodexObservers {
  constructor(sessions, busy = codexWriterBusy) {
    this.sessions = sessions;
    this.busy = busy;
    this.since = Date.now();
  }

  async observe(item) {
    const sessions = this.sessions;
    const id = item.nativeId;
    if (!id || item.process || item.launching || item.stopping) return false;
    const busy = await this.busy(id);
    if (sessions.closed || item.process || item.launching || item.nativeId !== id || !item.open) return false;
    if (!busy) {
      if (item.status === 'observing') {
        item.status = 'stopped';
        item.activity = 'idle';
        item.observation = null;
        item.restoreError = 'The other Codex session disconnected.';
        sessions.changed(item);
      }
      return false;
    }
    // Reuse the resolved path between checks. Periodically rediscover segments
    // so rewinds can switch files without rescanning all of Codex every poll.
    const cached = item.observation;
    const reuse = cached?.id === id && Date.now() < cached.checkAt;
    const file = reuse ? cached.file : await codexTranscript(id);
    const info = file && await stat(file).catch(() => null);
    const prior = item.observation?.file === file ? item.observation : null;
    const next = info && (prior?.size === info.size ? prior : await codexChildState(file, info.size, prior));
    if (sessions.closed || item.process || item.launching || item.nativeId !== id || !item.open) return true;
    item.observation = next && { ...next, file, id, checkAt: reuse ? cached.checkAt : Date.now() + 10000 };
    const activity = next?.state ? 'working' : 'idle';
    if (item.status !== 'observing' || item.activity !== activity) {
      const finished = item.status === 'observing' && item.activity === 'working' && next && !next.state;
      item.observed = true;
      item.status = 'observing';
      item.exitCode = null;
      item.restoreError = null;
      item.startedAt = Date.parse(next?.state?.startedAt) || Date.now();
      item.activity = activity;
      if (finished) {
        item.unread = true;
        item.completionVersion++;
      }
      sessions.changed(item);
    }
    return true;
  }

  async refresh(full = false) {
    if (this.checking) return;
    this.checking = true;
    try {
      const sessions = this.sessions;
      const chats = [...sessions.items.values()].filter(s => s.agent === 'codex' && s.nativeId);
      if (!chats.length) return;
      for (const item of chats) {
        if (item.open && !item.process && item.status !== 'starting') {
          await this.observe(item).catch(error => sessions.emit('service-error', error));
        }
      }
      for await (const { parent, id, fork } of codexForks(chats, { full, since: this.since })) {
        if (chats.some(s => s.nativeId === id)) continue;
        const live = await this.busy(id);
        if (fork && !live && !full) continue;
        if (sessions.closed || [...sessions.items.values()].some(s => s.nativeId === id)) continue;
        const open = (live || !fork) && sessions.active().length < 80;
        const now = new Date().toISOString();
        const item = sessions.make({
          id: randomUUID(), nativeId: id, agent: 'codex', cwd: parent.cwd,
          name: parent.name.slice(0, 80) + (fork ? ' · Fork ' : ' · Task ') + id.slice(-6),
          group: parent.group, pinned: false, bypass: false, open, observed: true,
          status: 'stopped', createdAt: now, updatedAt: now, hasConversation: true,
          cols: 90, rows: 32, attention: false, preview: '', lastInputAt: null, lastOutputAt: null,
        });
        sessions.items.set(item.id, item);
        if (!open || !await this.observe(item)) sessions.changed(item);
      }
    } finally { this.checking = false; }
  }
}
