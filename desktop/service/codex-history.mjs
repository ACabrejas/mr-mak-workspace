import { open, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const sameFolder = (a, b) => typeof a === 'string' && typeof b === 'string' && path.resolve(a).replaceAll('\\', '/').toLowerCase() === path.resolve(b).replaceAll('\\', '/').toLowerCase();

// Metadata can contain large instructions. Read the whole first record, bounded,
// without loading the transcript or accepting a partially written JSON record.
export async function readCodexMetadata(file) {
  let handle;
  try {
    handle = await open(file, 'r');
    const chunks = [];
    for (let offset = 0; offset < 2 * 1024 * 1024;) {
      const buffer = Buffer.alloc(16384);
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
      if (!bytesRead) return null;
      const end = buffer.subarray(0, bytesRead).indexOf(10);
      chunks.push(buffer.subarray(0, end < 0 ? bytesRead : end));
      if (end >= 0) {
        const record = JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
        const meta = record.payload;
        if (record.type !== 'session_meta' || !uuid.test(meta?.id || '')) return null;
        return { id: meta.id, created: Date.parse(meta.timestamp), cwd: meta.cwd, source: meta.source, originator: meta.originator, threadSource: meta.thread_source, historyBase: meta.history_base, forkParent: meta.forked_from_id };
      }
      offset += bytesRead;
    }
  } catch { /* Missing, migrating or incomplete metadata can be retried. */ }
  finally { await handle?.close(); }
  return null;
}

function recentFolders(home, timestamps) {
  const folders = new Set();
  for (const timestamp of timestamps) {
    if (!Number.isFinite(timestamp)) continue;
    // Codex uses local calendar dates. Include UTC and adjacent dates too, so
    // midnight, time-zone changes and long-running terminals cannot hide a chat.
    for (const day of [-1, 0, 1]) {
      const date = new Date(timestamp + day * 86400000);
      const local = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')];
      folders.add(path.join(home, 'sessions', ...local.map(String)));
      folders.add(path.join(home, 'sessions', ...date.toISOString().slice(0, 10).split('-')));
    }
  }
  return [...folders];
}

async function* transcriptFiles(folders, recursive) {
  const pending = [...folders];
  while (pending.length) {
    const folder = pending.pop();
    for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      const file = path.join(folder, entry.name);
      if (recursive && entry.isDirectory()) pending.push(file);
      else if (entry.isFile() && entry.name.endsWith('.jsonl')) yield file;
    }
  }
}

// The per-terminal owner is proof. Never substitute another recent chat in the
// same folder, or a subagent, merely because its timestamp looks close.
const ownedBy = (meta, session, cwds = [session.cwd]) => meta?.originator === `mrmak_chat_${session.id}` && meta.source === 'cli' && (meta.threadSource ?? 'user') === 'user' && cwds.some(cwd => sameFolder(meta.cwd, cwd));
const byName = (a, b) => path.basename(a).toLowerCase().localeCompare(path.basename(b).toLowerCase());

export async function findCodexChat(session, { full = false, now = Date.now(), home = codexHome() } = {}) {
  const folders = full ? [path.join(home, 'sessions')] : recentFolders(home, [now, session.startedAt, Date.parse(session.createdAt)]);
  // Codex records getcwd(). Chats saved before working folders were stored
  // resolved may still hold a symlinked or differently normalised spelling.
  const cwds = [session.cwd];
  if (process.platform !== 'win32' && typeof session.cwd === 'string') cwds.push(await realpath(session.cwd).catch(() => session.cwd));
  const matches = [];
  for await (const file of transcriptFiles(folders, full)) {
    const meta = await readCodexMetadata(file);
    if (!meta?.forkParent && ownedBy(meta, session, cwds)) matches.push({ ...meta, file });
  }
  // Rewind segments share their thread's ID; two different threads are ambiguous.
  if (new Set(matches.map(match => match.id.toLowerCase())).size !== 1) return null;
  return matches.sort((a, b) => byName(a.file, b.file)).at(-1);
}

// A Codex thread is its rollout file plus one file per rewind, named
// `…-<thread>_<segment>.jsonl`, which continues the previous segment's history up
// to its `history_base`. Oldest first; empty unless the original file is unique.
export async function codexSegments(nativeId, { home = codexHome() } = {}) {
  if (!uuid.test(nativeId || '')) return [];
  const id = nativeId.toLowerCase(), segment = new RegExp(`-${id}_[a-f0-9-]{36}\\.jsonl$`);
  const files = [];
  for await (const file of transcriptFiles([path.join(home, 'sessions')], true)) {
    const name = path.basename(file).toLowerCase();
    if (!name.endsWith(`-${id}.jsonl`) && !segment.test(name)) continue;
    const meta = await readCodexMetadata(file);
    if (meta?.id.toLowerCase() === id) files.push(file);
  }
  return files.filter(file => path.basename(file).toLowerCase().endsWith(`-${id}.jsonl`)).length === 1 ? files.sort(byName) : [];
}

export async function codexTranscript(nativeId, options) {
  return (await codexSegments(nativeId, options)).at(-1) || null;
}

// The CLI also shares its originator with independent create_thread tasks.
// Only a submitted /new can authorize switching a bound terminal to another ID.
export function trackCodexCommand(session, data, submit = false, now = Date.now()) {
  const input = (session.commandPrefix ?? '') + data.replaceAll('\x1b[200~', '').replaceAll('\x1b[201~', '') + (submit ? '\r' : '');
  const lines = input.split(/[\r\n]/);
  const tail = lines.pop();
  // Retain only a possible command prefix, never a draft or arbitrary input.
  session.commandPrefix = '/new'.startsWith(tail) ? tail : '-';
  if (lines.some(line => line.trim() === '/new')) session.newRequestedAt = now;
}

function requestedNew(session, meta, now) {
  return session.newRequestedAt > 0 && now - session.newRequestedAt < 15000 &&
    meta.created >= session.newRequestedAt && meta.created <= now && !meta.forkParent && !meta.historyBase;
}

const metadataCache = new Map();
async function cachedMetadata(file) {
  // Several sidebar rows may discover the same new files concurrently.
  if (metadataCache.has(file)) return metadataCache.get(file);
  const pending = readCodexMetadata(file);
  metadataCache.set(file, pending);
  if (metadataCache.size > 1000) metadataCache.delete(metadataCache.keys().next().value);
  const meta = await pending;
  if (!meta && metadataCache.get(file) === pending) metadataCache.delete(file);
  return meta;
}

// Forks inherit the original terminal's originator. Require both the exact
// parent and the owner's marker. A shared working directory isn't enough.
export async function* codexForks(sessions, { now = Date.now(), home = codexHome(), full = false, since = Infinity } = {}) {
  const parents = new Map(sessions.map(s => [s.nativeId, s]));
  const owners = new Map(sessions.map(s => ['mrmak_chat_' + s.id, s]));
  const folders = full ? [path.join(home, 'sessions')] : recentFolders(home, [now]);
  for await (const file of transcriptFiles(folders, full)) {
    const meta = await cachedMetadata(file);
    const parent = parents.get(meta?.forkParent);
    if (parent && ownedBy(meta, parent)) yield { parent, id: meta.id, file, fork: true };
    const owner = owners.get(meta?.originator);
    if (owner && !meta.forkParent && !meta.historyBase && meta.created >= since &&
        !parents.has(meta.id) && ownedBy(meta, owner) && !requestedNew(owner, meta, now)) {
      yield { parent: owner, id: meta.id, file, fork: false };
    }
  }
}

// Windows rejects even a one-byte read under Codex's exclusive byte-range
// lock. A leftover empty file is readable. Never acquire or remove the lock.
export async function codexWriterBusy(id, home = codexHome()) {
  if (process.platform !== 'win32' || !uuid.test(id)) return false;
  let handle;
  try {
    handle = await open(path.join(home, 'thread-writer-locks', id + '.lock'), 'r');
    await handle.read(Buffer.alloc(1), 0, 1, 0);
    return false;
  } catch (error) { return error.code === 'EBUSY'; }
  finally { await handle?.close(); }
}

// Child rollouts live alongside unrelated chats. Only a native spawn record
// establishes ownership, even when multiple chats share a working directory.
export async function* codexChildren(session, { now = Date.now(), home = codexHome() } = {}) {
  const folders = recentFolders(home, [now, session.startedAt]);
  for await (const file of transcriptFiles(folders, false)) {
    const meta = await cachedMetadata(file);
    const source = meta?.source?.subagent;
    const spawn = source?.thread_spawn ?? source;
    if (spawn?.parent_thread_id === session.nativeId) yield { id: meta.id, file, spawn };
  }
}

export async function newerCodexRollout(session, current, { now = Date.now(), home = codexHome() } = {}) {
  const bound = session.nativeId || (await cachedMetadata(current))?.id;
  if (!bound) return null;
  let newest = null;
  const candidates = new Map();
  for await (const file of transcriptFiles(recentFolders(home, [now]), false)) {
    if (byName(file, newest?.file || current) <= 0) continue;
    const meta = await cachedMetadata(file);
    if (!ownedBy(meta, session)) continue;
    if (meta.id === bound) newest = { ...meta, file };
    else if (requestedNew(session, meta, now)) candidates.set(meta.id, { ...meta, file });
  }
  return candidates.size === 1 ? candidates.values().next().value : newest;
}

// Folders where Codex ran recently, newest first. Bounded: only the latest day
// folders and files are opened, and only each file's first metadata record is read.
export async function codexProjects({ home = codexHome(), days = 60, files = 400 } = {}) {
  const names = async folder => (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter(entry => entry.isDirectory() && /^\d+$/.test(entry.name)).map(entry => entry.name).sort().reverse();
  const folders = [];
  for (const year of await names(path.join(home, 'sessions')))
    for (const month of await names(path.join(home, 'sessions', year)))
      for (const day of await names(path.join(home, 'sessions', year, month))) {
        if (folders.length >= days) break;
        folders.push(path.join(home, 'sessions', year, month, day));
      }
  const projects = new Map();
  let opened = 0;
  for (const folder of folders) {
    const transcripts = (await readdir(folder).catch(() => [])).filter(name => name.endsWith('.jsonl')).sort().reverse();
    for (const name of transcripts) {
      if (opened++ >= files) return [...projects.values()];
      const meta = await readCodexMetadata(path.join(folder, name));
      // File names begin rollout-YYYY-MM-DDTHH-MM-SS; newest files are read first.
      const stamp = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(name);
      if (typeof meta?.cwd === 'string' && !projects.has(meta.cwd)) projects.set(meta.cwd, { path: meta.cwd, source: 'codex', at: stamp ? new Date(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}`).toISOString() : null });
    }
  }
  return [...projects.values()];
}
