// Tasks: one Markdown file per task in `tasks/`, its fields in a small front
// matter and its notes in the body. Used by the service and by scripts/tasks.mjs,
// so it needs nothing beyond Node's own modules.
import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { watch } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { readJson, saveText } from './util.mjs';
import { formatFrontMatter, parseFrontMatter, splitFrontMatter } from './front-matter.mjs';

export { formatFrontMatter, parseFrontMatter };

export const TASK_STATUSES = ['todo', 'doing', 'done', 'dismissed'];
export const TASK_LEVELS = ['high', 'medium', 'low'];
export const TASK_TYPES = ['manual', 'email', 'agent'];
export const DEFAULT_TASK_SETTINGS = {
  areas: ['Personal', 'Work', 'Home', 'Family'],
  categories: ['Finance', 'Health', 'Travel', 'Admin', 'Shopping', 'Personal', 'Work', 'Legal', 'Subscription'],
  people: [],
  defaultAssignee: null,
};
const FIELDS = ['title', 'status', 'project', 'area', 'assignee', 'categories', 'urgency', 'importance', 'due', 'needsReview', 'type', 'source', 'links', 'created', 'updated', 'completed'];
const SOURCE_FIELDS = ['from', 'account', 'subject', 'received', 'messageId', 'link', 'followUps'];
const invalid = message => Object.assign(new Error(message), { status: 400 });
const conflict = message => Object.assign(new Error(message), { status: 409 });
const missing = message => Object.assign(new Error(message), { status: 404 });
const pad = value => String(value).padStart(2, '0');
export const taskRevision = text => createHash('sha256').update(text).digest('hex');

/** Local time with its offset, as people read it: 2026-03-14T14:30:00+00:00. */
export function localStamp(date = new Date()) {
  const offset = -date.getTimezoneOffset(), sign = offset < 0 ? '-' : '+', abs = Math.abs(offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
const localDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export function taskSlug(title) {
  const words = String(title).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (words.length <= 48) return words || 'task';
  const cut = words.slice(0, 48);
  return cut.slice(0, cut.lastIndexOf('-') > 20 ? cut.lastIndexOf('-') : 48).replace(/-+$/, '');
}

/** Splits a task file. A file without front matter is a to-do named by its first heading. */
export function parseTask(text, id = 'task') {
  const split = splitFrontMatter(text);
  if (!split) {
    const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
    return { fields: { title: heading || id.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/-/g, ' '), status: 'todo' }, body: text };
  }
  return { fields: parseFrontMatter(split.front), body: split.body };
}
// Empty fields are left out; a missing field reads back as empty.
const compact = fields => Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== null && value !== undefined && !(Array.isArray(value) && !value.length) && !(key === 'needsReview' && value === false)));
export const formatTask = (fields, body = '') => `---\n${formatFrontMatter(compact(fields), FIELDS)}---\n${body}`;

// ---- Validation ----

const text = (value, name, max = 300) => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' && typeof value !== 'number') throw invalid(`${name} must be text.`);
  const clean = String(value).replace(/\s+/g, ' ').trim();
  if (clean.length > max) throw invalid(`${name} is longer than ${max} characters.`);
  return clean || null;
};
const strings = (value, name) => {
  if (value === null || value === undefined || value === '') return [];
  const items = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(items.map(item => text(item, name, 500)).filter(Boolean))];
};
const level = (value, name) => {
  const clean = text(value, name)?.toLowerCase() ?? null;
  if (clean !== null && !TASK_LEVELS.includes(clean)) throw invalid(`${name} must be high, medium or low.`);
  return clean;
};
const day = (value, name) => {
  const clean = text(value, name);
  if (clean === null) return null;
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!date || localDate(new Date(Number(date[1]), Number(date[2]) - 1, Number(date[3]))) !== clean) throw invalid(`${name} must be a date like 2026-11-05.`);
  return clean;
};
const flag = (value, name) => {
  if (value === undefined || value === null || value === '') return false;
  if (typeof value === 'boolean') return value;
  if (/^(?:true|yes|1)$/i.test(String(value))) return true;
  if (/^(?:false|no|0)$/i.test(String(value))) return false;
  throw invalid(`${name} must be true or false.`);
};

/** Checks and cleans fields; keeps unknown fields so a hand-added note survives. */
export function cleanFields(fields, { projects } = {}) {
  const result = { ...fields };
  result.title = text(fields.title, 'Title', 200);
  if (!result.title) throw invalid('A task needs a title.');
  const status = text(fields.status, 'Status')?.toLowerCase() || 'todo';
  if (!TASK_STATUSES.includes(status)) throw invalid('Status must be todo, doing, done or dismissed.');
  result.status = status;
  result.project = text(fields.project, 'Project', 120);
  if (result.project && projects && !projects.has(result.project)) throw invalid(`There is no Workspace card "${result.project}". Use a card id from "tasks projects", or no project.`);
  result.area = text(fields.area, 'Area', 60);
  result.assignee = text(fields.assignee, 'Assignee', 120);
  result.categories = strings(fields.categories, 'Category');
  result.urgency = level(fields.urgency, 'Urgency');
  result.importance = level(fields.importance, 'Importance');
  result.due = day(fields.due, 'Due');
  result.needsReview = flag(fields.needsReview, 'Needs review');
  const type = text(fields.type, 'Type')?.toLowerCase() || 'manual';
  if (!TASK_TYPES.includes(type)) throw invalid('Type must be manual, email or agent.');
  result.type = type;
  if (fields.source !== undefined && fields.source !== null && (typeof fields.source !== 'object' || Array.isArray(fields.source))) throw invalid('Source must be a set of named values.');
  const source = fields.source || {};
  result.source = Object.fromEntries([...SOURCE_FIELDS, ...Object.keys(source).filter(key => !SOURCE_FIELDS.includes(key))].filter(key => key in source)
    .map(key => [key, key === 'followUps' ? strings(source[key], 'Follow-up') : text(source[key], `Source ${key}`, 2000)]));
  result.links = strings(fields.links, 'Link');
  for (const key of ['created', 'updated', 'completed']) result[key] = text(fields[key], key, 40);
  return result;
}

// Fields arriving from the app or the command line must be known ones; a file
// may still carry extra fields written by hand, and those are kept.
function knownFields(fields) {
  const unknown = Object.keys(fields).filter(key => !FIELDS.includes(key));
  if (unknown.length) throw invalid(`Unknown field "${unknown[0]}". Fields: ${FIELDS.slice(0, -3).join(', ')}.`);
  return fields;
}

// ---- Body sections ----

const headingKey = value => value.replace(/^#+\s*/, '').replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase();
/** Adds text at the end of a "## Heading" section, creating the section at the end when it is missing. */
export function appendSection(body, heading, addition) {
  const lines = body.replace(/\s+$/, '').split('\n'), key = headingKey(heading), block = String(addition).replace(/\s+$/, '');
  const start = lines.findIndex(line => /^##\s/.test(line) && headingKey(line) === key);
  if (start < 0) return `${lines.join('\n')}${lines.join('').trim() ? '\n\n' : ''}## ${heading.replace(/^#+\s*/, '')}\n${block}\n`;
  let end = lines.findIndex((line, index) => index > start && /^#{1,2}\s/.test(line));
  if (end < 0) end = lines.length;
  while (end > start + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, block);
  return lines.join('\n') + '\n';
}

// ---- Duplicate search ----

const freeMail = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'gmx.net', 'gmx.de', 'protonmail.com', 'proton.me']);
const stop = new Set('the a an and or of to for your you our on in at is are be by with from this that it re fw fwd aw wg tr de la le les des du et pour votre vos un une der die das und fur für ihr ihre ein eine el los las y del su sus il di per'.split(' '));
const noise = /\b(?:reminder|reminders|rappel|erinnerung|mahnung|recordatorio|promemoria|notice|final|last|urgent|new|nouveau|neu|update|updated|2nd|3rd|\d+(?:st|nd|rd|th))\b/g;
export const senderAddress = from => (/<([^>]+)>/.exec(String(from || ''))?.[1] || String(from || '')).trim().toLowerCase();
export function subjectRoot(subject) {
  let value = String(subject || '').toLowerCase();
  for (let guard = 0; guard < 5; guard++) value = value.replace(/^\s*(?:re|fw|fwd|aw|wg|tr|rif|sv|vs)\s*(?:\[\d+\]|\(\d+\))?\s*:\s*/, '');
  return value.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\b\d{1,4}[./-]\d{1,2}[./-]\d{1,4}\b/g, ' ').replace(noise, ' ').replace(/\d+/g, ' ').replace(/[^\p{L}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
}
const tokens = value => new Set(subjectRoot(value).split(' ').filter(word => word.length > 1 && !stop.has(word)));
const overlap = (a, b) => { if (!a.size || !b.size) return 0; let shared = 0; for (const word of a) if (b.has(word)) shared++; return shared / (a.size + b.size - shared); };
const referenceKey = value => String(value || '').toLowerCase().replace(/[\s-]/g, '');
/** Long numbers and codes in a subject: invoice, booking and order references. */
export const references = value => [...new Set((String(value || '').match(/\b(?=[A-Za-z0-9-]*\d)[A-Za-z0-9][A-Za-z0-9-]{4,}\b/g) || []).filter(item => (item.match(/\d/g) || []).length >= 4 && !/^\d{4}-\d{2}-\d{2}$/.test(item)))];

export function scoreTask(task, query) {
  const reasons = []; let score = 0;
  const source = task.source || {};
  if (query.messageId && [source.messageId, ...(source.followUps || [])].includes(query.messageId)) { score += 100; reasons.push('same email'); }
  const haystack = referenceKey(`${task.title} ${source.subject || ''} ${task.body || ''}`);
  for (const reference of [...(query.references || []), ...references(query.subject)]) {
    if (referenceKey(reference).length >= 5 && haystack.includes(referenceKey(reference))) { score += 60; reasons.push(`reference ${reference}`); break; }
  }
  const from = senderAddress(query.from), mine = senderAddress(source.from);
  if (from && mine && from === mine) { score += 25; reasons.push('same sender'); }
  else if (from.includes('@') && mine.includes('@') && from.split('@')[1] === mine.split('@')[1] && !freeMail.has(from.split('@')[1])) { score += 12; reasons.push('same sender domain'); }
  const subject = tokens(query.subject || query.text || '');
  const similar = Math.max(overlap(subject, tokens(source.subject || '')), overlap(subject, tokens(task.title)));
  if (similar >= 0.4) { score += Math.round(45 * similar); reasons.push(similar >= 0.99 ? 'same subject' : 'similar subject'); }
  return { score, reasons };
}

// ---- Store ----

const taskName = /^(?!_)[A-Za-z0-9][\w.-]*\.md$/;
export class TaskStore {
  constructor(repo, { now = () => new Date() } = {}) {
    this.repo = repo; this.dir = path.join(repo, 'tasks'); this.now = now; this.writes = Promise.resolve();
  }
  file(id) {
    if (typeof id !== 'string' || !taskName.test(`${id}.md`)) throw invalid('Choose a task by its id.');
    return path.join(this.dir, `${id}.md`);
  }
  async settings() {
    const saved = await readJson(path.join(this.dir, '_settings.json'), {});
    return { ...DEFAULT_TASK_SETTINGS, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
  }
  /** Workspace cards a task can belong to, with the routing hints of their registry entry. */
  async projects() {
    const registry = await readJson(path.join(this.repo, 'workspace', 'workspace.json'), { entities: [] });
    return (Array.isArray(registry.entities) ? registry.entities : []).map(({ id, title, description, category, status, pinned, area, matchHints }) => ({
      id, title, category: category || null, status: status || 'active', pinned: !!pinned, area: area || null,
      matchHints: Array.isArray(matchHints) ? matchHints : [], description: String(description || '').slice(0, 240),
    }));
  }
  async read(id) {
    const file = this.file(id);
    let raw;
    try { raw = await readFile(file, 'utf8'); } catch (error) { if (error.code === 'ENOENT') throw missing(`Task "${id}" was not found.`); throw error; }
    const base = { id, path: file, revision: taskRevision(raw) };
    try {
      const { fields, body } = parseTask(raw, id);
      return { ...cleanFields(fields), ...base, body };
    } catch (error) {
      return { ...base, title: id, status: 'todo', categories: [], links: [], source: {}, needsReview: false, type: 'manual', error: error.message, body: raw };
    }
  }
  async list({ status, project } = {}) {
    const names = await readdir(this.dir).catch(error => { if (error.code === 'ENOENT') return []; throw error; });
    const tasks = await Promise.all(names.filter(name => taskName.test(name)).map(name => this.read(name.slice(0, -3)).catch(() => null)));
    const wanted = status === 'open' ? ['todo', 'doing'] : status && status !== 'all' ? [status] : null;
    return tasks.filter(task => task && (!wanted || wanted.includes(task.status)) && (project === undefined || (project === 'none' ? !task.project : task.project === project)))
      .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')) || String(b.created || '').localeCompare(String(a.created || '')));
  }
  async show(id) { const task = await this.read(id); if (task.error) throw invalid(`Task "${id}" cannot be read: ${task.error}`); return task; }
  write(operation) { const next = this.writes.catch(() => {}).then(operation); this.writes = next; return next; }
  async create(fields, body = '') {
    return this.write(async () => {
      const stamp = localStamp(this.now());
      const { id: _id, path: _path, revision: _revision, body: _body, error: _error, created: _created, updated: _updated, completed: _completed, ...given } = fields;
      knownFields(given);
      const clean = cleanFields({ ...given, created: stamp, updated: stamp, completed: ['done', 'dismissed'].includes(given.status) ? stamp : null }, { projects: await this.projectIds() });
      if (!clean.assignee) clean.assignee = (await this.settings()).defaultAssignee || null;
      const content = formatTask(clean, body ? `\n${String(body).replace(/^\s*\n/, '').replace(/\s*$/, '\n')}` : '');
      await mkdir(this.dir, { recursive: true });
      const base = `${stamp.slice(0, 10)}-${taskSlug(clean.title)}`;
      for (let attempt = 1; attempt < 100; attempt++) {
        const id = attempt === 1 ? base : `${base}-${attempt}`;
        try { await writeFile(this.file(id), content, { flag: 'wx' }); return this.read(id); }
        catch (error) { if (error.code !== 'EEXIST') throw error; }
      }
      throw new Error('Too many tasks share this title today.');
    });
  }
  /** Changes fields (null clears one), replaces or extends the body. A stale revision is refused. */
  async update(id, { fields = {}, body, append, revision } = {}) {
    return this.write(async () => {
      const current = await this.read(id);
      if (current.error) throw invalid(`Task "${id}" cannot be read: ${current.error}. Fix the file first.`);
      if (revision && revision !== current.revision) throw conflict('This task changed meanwhile. It has been reloaded; make the change again.');
      const { id: _id, path: _path, revision: _revision, body: oldBody, ...old } = current;
      const merged = { ...old };
      const { id: _given, path: _file, revision: _rev, body: _text, error: _error, created: _created, updated: _updated, completed: _completed, ...changes } = fields;
      // Nothing to change leaves the file, and its updated time, as it is.
      if (!Object.keys(changes).length && typeof body !== 'string' && !(append && [].concat(append).length)) return current;
      for (const [key, value] of Object.entries(knownFields(changes))) {
        if (key === 'source') merged.source = { ...(old.source || {}), ...(value || {}) };
        else merged[key] = value;
      }
      const stamp = localStamp(this.now());
      const finished = ['done', 'dismissed'].includes(merged.status);
      merged.completed = finished ? (['done', 'dismissed'].includes(old.status) && old.completed) || stamp : null;
      merged.updated = stamp;
      const clean = cleanFields(merged, { projects: fields.project ? await this.projectIds() : undefined });
      let nextBody = typeof body === 'string' ? `\n${body.replace(/^\s*\n/, '').replace(/\s*$/, '\n')}` : oldBody;
      for (const item of append ? [].concat(append) : []) {
        if (!item?.heading || !item?.text) throw invalid('An addition needs a heading and text.');
        nextBody = `\n${appendSection(nextBody.replace(/^\s*\n/, ''), item.heading, item.text)}`;
      }
      await saveText(this.file(id), formatTask(clean, nextBody));
      return this.read(id);
    });
  }
  async projectIds() { return new Set((await this.projects()).map(item => item.id)); }
  /** Tasks that may be about the same thing, best first, with the reasons. The same
   *  sender alone is enough to be listed: a reminder may come in another language. */
  async find(query = {}) {
    const tasks = await this.list({ status: 'all' });
    return tasks.map(task => ({ task, ...scoreTask(task, query) })).filter(item => item.score >= 25)
      .sort((a, b) => b.score - a.score).slice(0, Number(query.limit) || 10)
      .map(({ task, score, reasons }) => ({ id: task.id, title: task.title, status: task.status, due: task.due, project: task.project, score, reasons }));
  }
  /** Calls back, debounced, when a task file changes; creates the folder so it can be watched. */
  async watch(changed) {
    await mkdir(this.dir, { recursive: true });
    let timer;
    const watcher = watch(this.dir, () => { clearTimeout(timer); timer = setTimeout(changed, 150); });
    watcher.on('error', () => {});
    return { close: () => { clearTimeout(timer); watcher.close(); } };
  }
  async exists(id) { return stat(this.file(id)).then(() => true, () => false); }
}
