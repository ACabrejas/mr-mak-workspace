// Routines: agent instructions in routines/<id>.md that run on a schedule as
// ordinary Mr. Mak chats, in a "Routines" group, watchable and kept in History.
//
// The file holds what to do and when; the app alone decides whether it runs and
// with which permissions. Turning a routine on and granting it bypass are choices
// made in the Routines panel and stored under .mrmak/, and a bypass grant covers
// exactly the file it was given for: an agent that edits or writes a routine file
// cannot schedule itself an unattended run with permissions skipped.
import { readdir, readFile, mkdir, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { readJson, saveJson, saveText } from './util.mjs';
import { formatFrontMatter, parseFrontMatter, splitFrontMatter } from './front-matter.mjs';
import { localStamp, taskRevision as revisionOf, taskSlug } from './tasks.mjs';

export const SCHEDULES = ['manual', 'hourly', 'daily', 'weekdays', 'weekly', 'cron'];
export const ROUTINE_AGENTS = ['claude', 'codex'];
const EFFORTS = ['medium', 'high', 'xhigh', 'max'];
const FIELDS = ['name', 'description', 'schedule', 'time', 'days', 'minute', 'cron', 'agent', 'effort', 'folder', 'catchUp'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MINUTE = 60000, CATCH_UP = 24 * 60 * MINUTE, ON_TIME = 2 * MINUTE;
const invalid = message => Object.assign(new Error(message), { status: 400 });
const conflict = message => Object.assign(new Error(message), { status: 409 });
const missing = message => Object.assign(new Error(message), { status: 404 });

// ---- Cron: minute hour day-of-month month day-of-week, as in crontab ----

function field(text, min, max, names = []) {
  const values = new Set();
  for (const part of String(text).toLowerCase().split(',')) {
    const match = /^(\*|([a-z0-9]+)(?:-([a-z0-9]+))?)(?:\/(\d+))?$/.exec(part.trim());
    if (!match) throw invalid(`"${part}" is not a cron value.`);
    const number = value => { const index = names.indexOf(value); const result = index >= 0 ? index + min : Number(value); if (!Number.isInteger(result) || result < min || result > max) throw invalid(`"${value}" is outside ${min}–${max}.`); return result; };
    const start = match[1] === '*' ? min : number(match[2]);
    const end = match[1] === '*' ? max : match[3] ? number(match[3]) : match[4] ? max : start;
    const step = match[4] ? Number(match[4]) : 1;
    if (step < 1 || end < start) throw invalid(`"${part}" is not a cron range.`);
    for (let value = start; value <= end; value += step) values.add(value);
  }
  return values;
}
export function parseCron(expression) {
  const parts = String(expression || '').trim().split(/\s+/);
  if (parts.length !== 5) throw invalid('A cron line has five parts: minute hour day month weekday.');
  const dow = field(parts[4], 0, 7, DAYS);
  if (dow.has(7)) { dow.delete(7); dow.add(0); }
  return { minute: field(parts[0], 0, 59), hour: field(parts[1], 0, 23), dom: field(parts[2], 1, 31), month: field(parts[3], 1, 12, ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']), dow, anyDom: parts[2] === '*', anyDow: parts[4] === '*' };
}
// Like crontab: with both day fields restricted, either one matching is enough.
const dayMatches = (cron, date) => {
  const dom = cron.dom.has(date.getDate()), dow = cron.dow.has(date.getDay());
  return cron.anyDom && cron.anyDow ? true : cron.anyDom ? dow : cron.anyDow ? dom : dom || dow;
};
/** The latest scheduled minute at or before `at`, in local time; null if none within two years. */
export function previousRun(cron, at) {
  const date = new Date(at); date.setSeconds(0, 0);
  for (let guard = 0; guard < 800 * 24 * 60; guard++) {
    if (!cron.month.has(date.getMonth() + 1)) { date.setDate(1); date.setHours(0, 0, 0, 0); date.setMinutes(-1); continue; }
    if (!dayMatches(cron, date)) { date.setHours(0, 0, 0, 0); date.setMinutes(-1); continue; }
    if (!cron.hour.has(date.getHours())) { date.setMinutes(0, 0, 0); date.setMinutes(-1); continue; }
    if (!cron.minute.has(date.getMinutes())) { date.setMinutes(date.getMinutes() - 1); continue; }
    return date;
    // Each skip lands on the last minute of the previous month, day or hour.
  }
  return null;
}
/** The first scheduled minute after `at`; null if none within two years. */
export function nextRun(cron, at) {
  const date = new Date(at); date.setSeconds(0, 0); date.setMinutes(date.getMinutes() + 1);
  for (let guard = 0; guard < 800 * 24 * 60; guard++) {
    if (!cron.month.has(date.getMonth() + 1)) { date.setMonth(date.getMonth() + 1, 1); date.setHours(0, 0, 0, 0); continue; }
    if (!dayMatches(cron, date)) { date.setDate(date.getDate() + 1); date.setHours(0, 0, 0, 0); continue; }
    if (!cron.hour.has(date.getHours())) { date.setHours(date.getHours() + 1, 0, 0, 0); continue; }
    if (!cron.minute.has(date.getMinutes())) { date.setMinutes(date.getMinutes() + 1); continue; }
    return date;
  }
  return null;
}

/** The cron line behind a routine's schedule, or null for a routine run by hand. */
export function scheduleCron(routine) {
  const [hour, minute] = (routine.time || '07:00').split(':').map(Number);
  switch (routine.schedule) {
    case 'manual': return null;
    case 'hourly': return `${routine.minute ?? 0} * * * *`;
    case 'daily': return `${minute} ${hour} * * *`;
    case 'weekdays': return `${minute} ${hour} * * 1-5`;
    case 'weekly': return `${minute} ${hour} * * ${(routine.days || []).map(day => DAYS.indexOf(day)).join(',')}`;
    case 'cron': return routine.cron;
    default: return null;
  }
}

// ---- Routine files ----

const text = (value, name, max) => {
  if (value === null || value === undefined || value === '') return null;
  const clean = String(value).replace(/\s+/g, ' ').trim();
  if (clean.length > max) throw invalid(`${name} is longer than ${max} characters.`);
  return clean || null;
};
/** Checks a routine's fields; unknown fields from a hand-edited file are kept. */
export function cleanRoutine(fields) {
  const result = { ...fields };
  result.name = text(fields.name, 'Name', 80);
  if (!result.name) throw invalid('A routine needs a name.');
  // The name becomes the chat's title and part of the first message.
  if (/[^\x20-\x7e]|"/.test(result.name)) throw invalid('Use plain English letters, digits and punctuation, without double quotes, in the name.');
  result.description = text(fields.description, 'Description', 300);
  result.schedule = text(fields.schedule, 'Schedule', 20)?.toLowerCase() || 'manual';
  if (!SCHEDULES.includes(result.schedule)) throw invalid(`Schedule must be one of ${SCHEDULES.join(', ')}.`);
  result.time = text(fields.time, 'Time', 5);
  if (['daily', 'weekdays', 'weekly'].includes(result.schedule)) {
    const time = /^(\d{1,2}):(\d{2})$/.exec(result.time || '');
    if (!time || Number(time[1]) > 23 || Number(time[2]) > 59) throw invalid('Time must be like 07:00.');
    result.time = `${time[1].padStart(2, '0')}:${time[2]}`;
  }
  const days = Array.isArray(fields.days) ? fields.days : fields.days ? String(fields.days).split(',') : [];
  result.days = [...new Set(days.map(day => String(day).trim().toLowerCase().slice(0, 3)))].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
  if (result.days.some(day => !DAYS.includes(day))) throw invalid('Days are mon, tue, wed, thu, fri, sat and sun.');
  if (result.schedule === 'weekly' && !result.days.length) throw invalid('A weekly routine needs at least one day.');
  result.minute = fields.minute === undefined || fields.minute === null || fields.minute === '' ? null : Number(fields.minute);
  if (result.minute !== null && (!Number.isInteger(result.minute) || result.minute < 0 || result.minute > 59)) throw invalid('Minute must be 0 to 59.');
  result.cron = text(fields.cron, 'Cron', 100);
  if (result.schedule === 'cron') parseCron(result.cron);
  result.agent = text(fields.agent, 'Agent', 20)?.toLowerCase() || 'claude';
  if (!ROUTINE_AGENTS.includes(result.agent)) throw invalid('Routines run in Claude Code or Codex, which can start with a message.');
  result.effort = text(fields.effort, 'Effort', 10)?.toLowerCase() || null;
  if (result.effort && !EFFORTS.includes(result.effort)) throw invalid('Effort must be medium, high, xhigh or max.');
  result.folder = text(fields.folder, 'Folder', 400);
  if (result.folder && !path.isAbsolute(result.folder)) throw invalid('The working folder must be a full path, such as C:\\Projects\\garden.');
  result.catchUp = fields.catchUp === undefined || fields.catchUp === null ? true : fields.catchUp === true || /^(?:true|yes)$/i.test(String(fields.catchUp));
  return result;
}
const compact = fields => Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== null && value !== undefined && !(Array.isArray(value) && !value.length) && !(key === 'catchUp' && value === true)));
export const formatRoutine = (fields, body) => `---\n${formatFrontMatter(compact(fields), FIELDS)}---\n${body}`;

export function scheduleLabel(routine) {
  const days = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  switch (routine.schedule) {
    case 'hourly': return `Every hour at :${String(routine.minute ?? 0).padStart(2, '0')}`;
    case 'daily': return `Every day at ${routine.time}`;
    case 'weekdays': return `Weekdays at ${routine.time}`;
    case 'weekly': return `${routine.days.map(day => days[day]).join(', ')} at ${routine.time}`;
    case 'cron': return `Cron ${routine.cron}`;
    default: return 'By hand';
  }
}

/** The first message of a run: one line, no double quotes, as the CLIs need. */
export function runPrompt(routine, file, { trigger, due, now }) {
  const when = trigger === 'manual' ? 'started by hand' : trigger === 'catch-up' ? `catching up the run due ${localStamp(due).slice(0, 16).replace('T', ' ')}` : `scheduled for ${localStamp(due).slice(11, 16)}`;
  const day = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `This is the routine ${routine.name}, ${when}, on ${day}. Read the routine file ${file} and carry out the instructions below its front matter now, on your own, without asking questions. Finish with a short summary of what you did.`
    .replace(/["\x00-\x1f\x7f]/g, ' ').slice(0, 3900);
}

const routineName = /^(?!_)[A-Za-z0-9][\w.-]*\.md$/;
export class Routines {
  constructor({ repo, stateDir, sessions, agents = () => [], now = () => new Date(), changed = () => {}, started = () => {} }) {
    Object.assign(this, { repo, sessions, agents, now, changed, started });
    this.dir = path.join(repo, 'routines');
    this.stateFile = path.join(stateDir, 'routines.json');
    this.writes = Promise.resolve();
    this.state = null;
  }
  file(id) {
    if (typeof id !== 'string' || !routineName.test(`${id}.md`)) throw invalid('Choose a routine by its id.');
    return path.join(this.dir, `${id}.md`);
  }
  async loadState() { if (!this.state) { const saved = await readJson(this.stateFile, {}); this.state = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}; } return this.state; }
  async saveState() { await saveJson(this.stateFile, this.state); }
  entry(id) { this.state[id] ||= { enabled: false, bypass: null, firstSeen: this.now().toISOString(), lastDue: null, runs: [] }; return this.state[id]; }
  write(operation) { const next = this.writes.catch(() => {}).then(operation); this.writes = next; return next; }

  async read(id) {
    const file = this.file(id);
    let raw;
    try { raw = await readFile(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') throw missing(`Routine "${id}" was not found.`); throw error; }
    const base = { id, path: file, revision: revisionOf(raw) };
    try {
      const split = splitFrontMatter(raw);
      if (!split) throw invalid('The file has no front matter (--- name: … ---) at the top.');
      const routine = cleanRoutine(parseFrontMatter(split.front));
      return { ...routine, ...base, instructions: split.body };
    } catch (error) { return { ...base, name: id, schedule: 'manual', days: [], error: error.message, instructions: raw }; }
  }
  /** Every routine with its on/off state, next run, bypass grant and recent runs. */
  async list() {
    const state = await this.loadState();
    const names = await readdir(this.dir).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
    const routines = await Promise.all(names.filter(name => routineName.test(name)).map(name => this.read(name.slice(0, -3)).catch(() => null)));
    let added = false;
    const result = routines.filter(Boolean).map(routine => {
      if (!state[routine.id]) added = true;
      const entry = this.entry(routine.id);
      const cron = !routine.error && scheduleCron(routine);
      let next = null;
      try { next = entry.enabled && cron ? nextRun(parseCron(cron), this.now())?.toISOString() || null : null; } catch { /* Checked when the file was read. */ }
      return { ...routine, label: routine.error ? 'Cannot be read' : scheduleLabel(routine), enabled: !!entry.enabled && !routine.error, bypass: !!entry.bypass && entry.bypass === routine.revision, bypassChanged: !!entry.bypass && entry.bypass !== routine.revision, next, runs: entry.runs.slice(-10).reverse() };
    }).sort((a, b) => a.name.localeCompare(b.name));
    if (added) await this.saveState();
    return result;
  }
  async create(fields, instructions = '') {
    return this.write(async () => {
      const clean = cleanRoutine(fields);
      await mkdir(this.dir, { recursive: true });
      const body = `\n${String(instructions || 'Describe what the agent should do on each run.').replace(/^\s*\n/, '').replace(/\s*$/, '\n')}`;
      for (let attempt = 1; attempt < 100; attempt++) {
        const id = attempt === 1 ? taskSlug(clean.name) : `${taskSlug(clean.name)}-${attempt}`;
        if (await stat(this.file(id)).then(() => true, () => false)) continue;
        await saveText(this.file(id), formatRoutine(clean, body));
        // Created in the panel, so it is on from now; nothing before this is missed.
        await this.loadState();
        this.state[id] = { enabled: true, bypass: null, firstSeen: this.now().toISOString(), lastDue: this.now().toISOString(), runs: [] };
        await this.saveState(); this.changed();
        return (await this.list()).find(item => item.id === id);
      }
      throw new Error('Too many routines share this name.');
    });
  }
  /** Changes the file's fields or instructions (with its revision), or the app's on/off and bypass choices. */
  async update(id, { fields, instructions, revision, enabled, bypass } = {}) {
    return this.write(async () => {
      const current = await this.read(id);
      await this.loadState();
      const entry = this.entry(id);
      if (fields || typeof instructions === 'string') {
        if (current.error) throw invalid(`Routine "${id}" cannot be read: ${current.error} Fix the file first.`);
        if (revision && revision !== current.revision) throw conflict('This routine changed meanwhile. It has been reloaded; make the change again.');
        const { id: _id, path: _path, revision: _revision, instructions: body, ...old } = current;
        const unknown = Object.keys(fields || {}).filter(key => !FIELDS.includes(key));
        if (unknown.length) throw invalid(`Unknown field "${unknown[0]}".`);
        const next = cleanRoutine({ ...old, ...(fields || {}) });
        const text = formatRoutine(next, typeof instructions === 'string' ? `\n${instructions.replace(/^\s*\n/, '').replace(/\s*$/, '\n')}` : body);
        await saveText(this.file(id), text);
        // A grant covers one version of the file. An edit made here, in the panel,
        // on top of the granted version keeps it; any other change asks again.
        if (entry.bypass && entry.bypass === current.revision) entry.bypass = revisionOf(text);
      }
      if (typeof enabled === 'boolean') {
        if (enabled && current.error) throw invalid('Fix this routine file before turning it on.');
        if (enabled && !entry.enabled) entry.lastDue = this.now().toISOString();
        entry.enabled = enabled;
      }
      if (typeof bypass === 'boolean') entry.bypass = bypass ? (await this.read(id)).revision : null;
      await this.saveState(); this.changed();
      return (await this.list()).find(item => item.id === id);
    });
  }

  /** Starts a run now as a chat. `trigger` is manual, schedule or catch-up. */
  async run(id, { trigger = 'manual', due = this.now() } = {}) {
    const routine = await this.read(id);
    await this.loadState();
    const entry = this.entry(id);
    const record = { id: randomUUID(), at: this.now().toISOString(), due: new Date(due).toISOString(), trigger, revision: routine.revision };
    const finish = async values => { entry.runs.push({ ...record, ...values }); entry.runs = entry.runs.slice(-30); await this.saveState(); this.changed(); return { ...record, ...values }; };
    try {
      if (routine.error) throw new Error(`The routine file cannot be read: ${routine.error}`);
      const previous = [...entry.runs].reverse().find(run => run.sessionId);
      const running = previous && this.sessions.items?.get(previous.sessionId);
      if (running?.process && running.activity === 'working') throw new Error('The previous run is still working.');
      const agent = this.agents().find(item => item.id === routine.agent);
      if (agent && !agent.available) throw new Error(`${agent.label || routine.agent} is not installed on this computer.`);
      const bypass = !!entry.bypass && entry.bypass === routine.revision;
      const now = this.now();
      const session = await this.sessions.create({
        agent: routine.agent, cwd: routine.folder || this.repo, effort: routine.effort || undefined, bypass, group: 'Routines',
        name: `${routine.name} ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`,
        initialPrompt: runPrompt(routine, this.file(id), { trigger, due: new Date(due), now }), readDir: this.dir,
      });
      this.started(session, routine);
      return await finish({ sessionId: session.id, chat: session.name, bypass });
    } catch (error) { return finish({ error: error.message }); }
  }

  runNow(id) { return this.write(() => this.run(id, { trigger: 'manual' })); }

  /** Starts what is due: on time, or once after a miss while the app was closed or asleep. */
  async tick() {
    const now = this.now();
    for (const routine of await this.list()) {
      if (!routine.enabled || routine.error) continue;
      const cron = scheduleCron(routine);
      if (!cron) continue;
      const due = previousRun(parseCron(cron), now);
      const entry = this.entry(routine.id);
      const baseline = Math.max(Date.parse(entry.lastDue || 0) || 0, Date.parse(entry.firstSeen || 0) || 0);
      if (!due || due.getTime() <= baseline) continue;
      entry.lastDue = due.toISOString();
      const late = now - due;
      if (late <= ON_TIME) await this.run(routine.id, { trigger: 'schedule', due });
      else if (routine.catchUp && late <= CATCH_UP) await this.run(routine.id, { trigger: 'catch-up', due });
      else { entry.runs.push({ id: randomUUID(), at: now.toISOString(), due: due.toISOString(), trigger: 'schedule', missed: true }); entry.runs = entry.runs.slice(-30); await this.saveState(); this.changed(); }
    }
  }
  start({ interval = 30000, delay = 15000 } = {}) {
    const tick = () => this.write(() => this.tick()).catch(() => {});
    this.startTimer = setTimeout(tick, delay); this.startTimer.unref?.();
    this.timer = setInterval(tick, interval); this.timer.unref?.();
  }
  async watch(changed) {
    await mkdir(this.dir, { recursive: true });
    let timer;
    const watcher = watch(this.dir, () => { clearTimeout(timer); timer = setTimeout(changed, 150); });
    watcher.on('error', () => {});
    return { close: () => { clearTimeout(timer); watcher.close(); } };
  }
  close() { clearTimeout(this.startTimer); clearInterval(this.timer); }
}
