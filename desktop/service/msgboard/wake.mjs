import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { terminalPrompt } from '../terminal-prompt.mjs';

const debounce = 2000;
const bounds = { limit: 500, cooldown: 3600, concurrency: 20 };
const defaults = { limit: 5, cooldown: 30, concurrency: 2, paused: false, tripped: false, count: 0, total: 0 };
const positive = n => Number.isSafeInteger(n) && n > 0;
const nonnegative = n => Number.isSafeInteger(n) && n >= 0;
const validId = id => typeof id === 'string' && id.length > 0;
const dictionary = obj => obj && typeof obj === 'object' && !Array.isArray(obj);

const reachedLimit = p => p.limit !== null && p.count >= p.limit;

function validate(settings) {
  for (const [field, max] of Object.entries(bounds)) {
    if (field === 'limit' && settings.limit === null) continue;
    if (!positive(settings[field]) || settings[field] > max) throw new Error(`Choose a ${field} between 1 and ${max}.`);
  }
}

function restore(data) {
  const { paused, projects, queue } = data;
  if (typeof paused !== 'boolean' || !dictionary(projects) || !Array.isArray(queue) ||
      !queue.every(e => validId(e.groupId) && validId(e.sessionId) && nonnegative(e.at) &&
        promptFor(e) && Object.hasOwn(projects, e.groupId))) throw new Error('Invalid board queue.');
  for (const p of Object.values(projects)) {
    validate(p);
    if (!nonnegative(p.count) || !nonnegative(p.total) || p.total < p.count ||
        typeof p.paused !== 'boolean' || typeof p.tripped !== 'boolean' ||
        !dictionary(p.cooldowns) || !Object.values(p.cooldowns).every(nonnegative) ||
        !dictionary(p.flights) || !Object.values(p.flights).every(nonnegative)) throw new Error('Invalid project wake state.');
    if (reachedLimit(p)) p.tripped = true;
    if (p.tripped) p.paused = true;
    p.cooldowns = Object.assign(Object.create(null), p.cooldowns);
    p.flights = Object.assign(Object.create(null), p.flights);
  }
  return { paused, projects: Object.assign(Object.create(null), projects), queue };
}
const matches = (entry, groupId, sessionId) =>
  entry.groupId === groupId && (sessionId === undefined || sessionId === entry.sessionId);

// Neither the author's text nor a user-chosen board name belongs in a PTY.
function promptFor({ channelId, threadId, messageId }) {
  if (![channelId, threadId, messageId].every(positive)) return null;
  return `Board channel ${channelId} thread ${threadId} msg ${messageId}. Use MSGBOARD_INSTRUCTIONS.`;
}

function idle(session, now) {
  return session?.open && session.status === 'running' && session.process &&
    !session.observed && !session.restoreError && !session.boardDraft &&
    (!session.lastCoordinatorInputAt || now - session.lastCoordinatorInputAt >= 6000) &&
    session.activity === 'idle' && !session.pendingOutput &&
    now - session.startedAt >= 3000 && Date.parse(session.lastOutputAt) >= session.startedAt &&
    (!session.lastInputAt || now - Date.parse(session.lastInputAt) >= 3000);
}

// A transcript can say idle during startup, in a picker or while the owner
// has a draft. Require the live editor at the cursor, between its two rules.
function editor(session, screen, expected = '') {
  const marker = { codex: '›', antigravity: '>', claude: '❯' }[session.agent];
  const term = session.terminal;
  if (!marker || !term?.modes.bracketedPasteMode || terminalPrompt(screen)) return false;
  const buffer = term.buffer.active, y = buffer.baseY + buffer.cursorY;
  const line = i => buffer.getLine(i)?.translateToString(true) || '';
  const rule = i => /^[─━]{10,}$/.test(line(i).trim());
  if (y < buffer.length - 6 || !rule(y + 1)) return false;
  let start = y;
  while (expected && start > y - 6 && !rule(start - 1)) start--;
  if (!rule(start - 1) || buffer.getLine(start)?.isWrapped) return false;
  const row = line(start);
  if (row !== marker && !row.startsWith(marker + ' ')) return false;
  const footer = Array.from({ length: buffer.length - start + 2 }, (_, i) => line(start - 2 + i)).join('\n');
  if (/esc(?:ape)?\s+(?:to\s+)?(?:interrupt|cancel|stop)|enter to (?:select|confirm)|↑\/↓/i.test(footer)) return false;
  let text = row.slice(2);
  if (expected) {
    for (let i = start + 1; i <= y; i++) {
      if (expected[text.length] === ' ') text += ' ';
      text += line(i).trim();
    }
    return text === expected;
  }
  if (buffer.cursorX !== 2 && !(session.agent === 'antigravity' && buffer.cursorX === 1)) return false;
  if (session.agent === 'antigravity' && buffer.cursorX === 1 &&
      row === '> Auto mode: edits & safe commands auto-approved (shift+tab to cycle)') return true;
  // Codex renders a dim example at the insertion point. Moving Home in
  // manually typed text must not make that text look like a placeholder.
  for (let i = 2; i < row.length; i++) {
    if (!buffer.getLine(y).getCell(i)?.isDim()) return false;
  }
  return true;
}

export class WakeQueue {
  constructor({ stateDir, sessions, now = Date.now, settle = () => delay(550) }) {
    this.sessions = sessions;
    this.now = now;
    this.settle = settle;
    // The old global queue predates project opt-in. Never replay it.
    this.file = path.join(stateDir, 'wake-projects.json');
    this.generation = 0;
    this.state = { paused: false, projects: Object.create(null), queue: [] };
    mkdirSync(stateDir, { recursive: true });
    try {
      this.state = restore(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  save() {
    try {
      writeFileSync(this.file + '.tmp', JSON.stringify(this.state), { flush: true });
      renameSync(this.file + '.tmp', this.file);
    } catch (error) {
      this.state.paused = true;
      this.generation++;
      throw error;
    }
  }

  project(groupId) {
    if (!validId(groupId)) throw new Error('Choose a project.');
    return this.state.projects[groupId] ??= { ...defaults, cooldowns: Object.create(null), flights: Object.create(null) };
  }

  status(groupId) {
    if (groupId === undefined) return { paused: this.state.paused };
    const { paused, tripped, count, limit, cooldown, concurrency, total, flights } = this.project(groupId);
    return { paused, tripped, count, limit, cooldown, concurrency, total, active: Object.keys(flights).length };
  }

  // PTY and dashboard event handlers must keep running if a disk error
  // disables wakeups. save() already applies the global pause on failure.
  saveEvent() {
    try { this.save(); }
    catch (error) { this.sessions.emit?.('service-error', error); }
  }

  human(groupId) {
    const p = this.project(groupId);
    if (!p.tripped && p.count) {
      p.count = 0;
      this.saveEvent();
    }
  }

  // Keep the reservation through the gap between Enter and the native start
  // event, across pauses, and through permission prompts. Never time it out.
  finished(id) {
    let changed = false;
    for (const p of Object.values(this.state.projects)) {
      if (Object.hasOwn(p.flights, id)) {
        delete p.flights[id];
        changed = true;
      }
    }
    if (changed) this.saveEvent();
  }

  configure(groupId, opts) {
    const p = this.project(groupId);
    const next = {};
    for (const field of Object.keys(bounds)) next[field] = opts[field] === undefined ? p[field] : opts[field];
    validate(next);
    Object.assign(p, next);
    if (reachedLimit(p)) p.paused = p.tripped = true;
    if (p.paused && this.sending?.groupId === groupId) this.generation++;
    this.save();
    return this.status(groupId);
  }

  control(action, groupId) {
    const global = groupId === undefined;
    const state = global ? this.state : this.project(groupId);
    if (action === 'pause') state.paused = true;
    else if (action === 'resume') {
      if (!global && state.tripped) { state.count = 0; state.tripped = false; }
      state.paused = false;
    } else throw new Error('Choose pause or resume.');
    if (state.paused && (global || this.sending?.groupId === groupId)) this.generation++;
    this.save();
    return this.status(groupId);
  }

  enqueue(groupId, sessionId, { channelId, threadId, messageId }) {
    const next = { groupId, sessionId, channelId, threadId, messageId, at: this.now() };
    if (!validId(groupId) || !validId(sessionId) || !promptFor(next)) return false;
    this.project(groupId);
    const { queue } = this.state;
    const i = queue.findIndex(entry => matches(entry, groupId, sessionId));
    if (i < 0) queue.push(next);
    else queue[i] = next;
    this.save();
    return true;
  }

  pending(groupId, sessionId) {
    return this.state.queue.filter(entry => matches(entry, groupId, sessionId)).length;
  }

  drop(groupId, sessionId) {
    if (this.sending && matches(this.sending, groupId, sessionId)) this.generation++;
    if (!this.pending(groupId, sessionId)) return;
    this.state.queue = this.state.queue.filter(entry => !matches(entry, groupId, sessionId));
    this.save();
  }

  tick(enabled) {
    if (this.closed || this.state.paused || !this.state.queue.length) return;
    // One dispatcher for all groups, even when two polls overlap.
    this.running ??= this.dispatch(enabled).catch(error => {
      this.state.paused = true;
      this.sessions.emit?.('service-error', error);
    }).finally(() => { this.running = this.sending = null; });
    return this.running;
  }

  async dispatch(enabled) {
    const { sessions, state, generation } = this;
    // Handle a completion that was persisted before the service shut down.
    for (const p of Object.values(state.projects)) {
      for (const [id, version] of Object.entries(p.flights)) {
        if (sessions.items.get(id)?.completionVersion > version) this.finished(id);
      }
    }
    for (const entry of [...state.queue]) {
      if (state.paused || this.closed || generation !== this.generation) break;
      const { groupId, sessionId: id } = entry;
      const session = sessions.items.get(id);
      const p = this.project(groupId);
      if (this.now() - entry.at < debounce || p.cooldowns[id] > this.now() || !idle(session, this.now())) continue;
      const { process, nativeId, lastInputAt, completionVersion } = session;
      const safe = () => !this.closed && !sessions.closed && !state.paused && generation === this.generation &&
        !p.paused && !p.tripped && !reachedLimit(p) && Object.keys(p.flights).length < p.concurrency &&
        !Object.values(state.projects).some(project => Object.hasOwn(project.flights, id)) &&
        sessions.items.get(id) === session && session.process === process && session.nativeId === nativeId &&
        session.lastInputAt === lastInputAt && session.completionVersion === completionVersion &&
        idle(session, this.now()) && enabled(groupId, id) === true;
      if (!safe()) continue;
      this.sending = entry;
      const prompt = promptFor(entry);
      try {
        const { screen } = await sessions.read(id, 60);
        if (!safe() || !state.queue.includes(entry) || !editor(session, screen)) continue;
        // Consume before paste. A crash or uncertain echo must never retry
        // automatically or press Enter on behalf of a changed conversation.
        state.queue.splice(state.queue.indexOf(entry), 1);
        this.save();
        session.boardSending = true;
        sessions.input(id, prompt, { coordinator: true, submit: false });
        await this.settle();
        if (!safe()) continue;
        const echo = await sessions.read(id, 60);
        if (!safe() || !editor(session, echo.screen, prompt)) continue;
        // Persist the debit before submitting. Only manual resume clears a trip.
        p.flights[id] = completionVersion ?? 0;
        for (const [key, until] of Object.entries(p.cooldowns)) if (until <= this.now()) delete p.cooldowns[key];
        p.cooldowns[id] = this.now() + p.cooldown * 1000;
        p.total++;
        p.count++;
        if (reachedLimit(p)) p.paused = p.tripped = true;
        this.save();
        sessions.keys(id, '\r');
      } catch (error) {
        this.sessions.emit?.('service-error', error);
      } finally {
        this.sending = null;
        session.boardSending = false;
      }
    }
  }

  close() { this.closed = true; }
}
