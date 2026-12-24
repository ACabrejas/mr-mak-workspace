import { mkdir, rm, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import path from 'node:path';
import { readJson, saveJson, within } from './util.mjs';

// Review notes on a Workspace tab, made with the annotation panel. Each tab has
// workspace/<card folder>/reviews/<tab>/review.json, with each note's screenshot
// and pasted images beside it. The app adds and edits notes; an agent marks them
// done with a reply in the same file, which is watched so the panel follows.
// Requests name a card id and tab number; the folder always comes from the
// Workspace registry, so nothing outside a card's reviews folder is written.

const STATUSES = new Set(['open', 'sent', 'done']);
const KINDS = new Set(['element', 'box', 'text', 'point', 'image', 'model']);
const IMAGE_TYPES = [[[0x89, 0x50, 0x4e, 0x47], '.png'], [[0xff, 0xd8, 0xff], '.jpg'], [[0x47, 0x49, 0x46, 0x38], '.gif'], [[0x52, 0x49, 0x46, 0x46], '.webp']];
export const MAX_REVIEW_IMAGE = 25 * 1024 * 1024;

const text = (value, max) => typeof value === 'string' ? value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').slice(0, max) : '';
const number = value => Number.isFinite(value) ? Math.round(value * 1000) / 1000 : undefined;
const slug = file => file.replace(/\.[^./\\]+$/, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'tab';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

/** Keep only the anchor fields the panel and the prompt use, as plain values. */
export function cleanAnchor(anchor = {}) {
  const out = {};
  for (const [key, max] of [['page', 120], ['pageTitle', 200], ['source', 400], ['heading', 300], ['selector', 800], ['role', 60], ['quote', 1200], ['context', 600], ['url', 600]]) {
    const value = text(anchor[key], max).trim();
    if (value) out[key] = value;
  }
  for (const key of ['rect', 'point']) {
    const value = anchor[key];
    if (value && typeof value === 'object') out[key] = Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, number(value[k])]).filter(([, v]) => v !== undefined));
  }
  if (anchor.image && typeof anchor.image === 'object') out.image = { src: text(anchor.image.src, 600), x: number(anchor.image.x), y: number(anchor.image.y) };
  if (anchor.model && typeof anchor.model === 'object') {
    const m = anchor.model;
    const triple = v => Array.isArray(v) ? v.slice(0, 3).map(number) : undefined;
    out.model = { id: text(m.id, 120), label: text(m.label, 200), url: text(m.url, 600), point: triple(m.point),
      camera: m.camera && typeof m.camera === 'object' ? { pos: triple(m.camera.pos), target: triple(m.camera.target) } : undefined };
  }
  return out;
}

function cleanNote(note) {
  if (!note || typeof note !== 'object' || !/^n\d{1,5}$/.test(note.id)) return null;
  return {
    id: note.id,
    status: STATUSES.has(note.status) ? note.status : 'open',
    kind: KINDS.has(note.kind) ? note.kind : 'element',
    anchor: cleanAnchor(note.anchor),
    text: text(note.text, 8000),
    screenshot: /^n\d+\.png$/.test(note.screenshot || '') ? note.screenshot : null,
    images: Array.isArray(note.images) ? note.images.filter(f => /^n\d+-img\d+\.(png|jpg|gif|webp)$/.test(f)).slice(0, 12) : [],
    links: Array.isArray(note.links) ? note.links.map(l => ({ label: text(l?.label, 200), target: text(l?.target, 600) })).filter(l => l.target).slice(0, 12) : [],
    reply: text(note.reply, 4000) || null,
    error: text(note.error, 300) || null,
    created: text(note.created, 40) || null,
    sent: text(note.sent, 40) || null,
    sentTo: text(note.sentTo, 200) || null,
    done: text(note.done, 40) || null,
  };
}

export class Reviews {
  constructor({ repo, registry, capture, broadcast }) {
    this.repo = repo;
    this.registry = registry;
    this.capture = capture;
    this.broadcast = broadcast;
    this.queues = new Map();
    this.watchers = new Map();
  }

  async target(entityId, step) {
    const registry = await this.registry();
    const entity = (registry.entities || []).find(item => item.id === entityId);
    const tab = entity?.steps?.[Number(step)];
    if (!entity || !tab || typeof tab.path !== 'string' || typeof entity.folder !== 'string') throw fail('This tab is not in the Workspace.', 404);
    const card = path.join(this.repo, 'workspace', entity.folder);
    const name = slug(tab.path);
    const dir = path.join(card, 'reviews', name);
    if (!within(path.join(this.repo, 'workspace'), card) || !within(card, dir)) throw fail('This card folder is outside the Workspace.');
    return {
      entity, tab, step: Number(step), dir, file: path.join(dir, 'review.json'), key: `${entity.id}:${Number(step)}`,
      folder: `workspace/${entity.folder}/reviews/${name}/`, page: `workspace/${entity.folder}/${tab.path}`,
    };
  }

  async load(t) {
    const data = await readJson(t.file, null);
    const notes = Array.isArray(data?.notes) ? data.notes.map(cleanNote).filter(Boolean) : [];
    const highest = Math.max(0, ...notes.map(n => Number(n.id.slice(1))));
    return { version: 1, card: { id: t.entity.id, title: t.entity.title }, tab: { name: t.tab.name, path: t.tab.path }, page: t.page,
      next: Math.max(Number(data?.next) || 1, highest + 1), notes };
  }

  view(t, data) {
    return { key: t.key, card: data.card, tab: data.tab, page: t.page, folder: t.folder, dir: t.dir, notes: data.notes };
  }

  /** Run one change at a time per tab, always on the file as it is now (an agent may have edited it). */
  change(t, apply) {
    const run = (this.queues.get(t.key) || Promise.resolve()).catch(() => {}).then(async () => {
      const data = await this.load(t);
      const result = await apply(data);
      await mkdir(t.dir, { recursive: true });
      await saveJson(t.file, data);
      this.watch(t);
      this.broadcast('review-changed', { key: t.key });
      return { review: this.view(t, data), result };
    });
    this.queues.set(t.key, run);
    return run;
  }

  async get(entityId, step) {
    const t = await this.target(entityId, step);
    this.watch(t);
    return this.view(t, await this.load(t));
  }

  /** A new note from a mark on the page; the screenshot of `clip` follows as soon as the shell answers. */
  async add(entityId, step, { kind, anchor, clip }) {
    const t = await this.target(entityId, step);
    const { result: id, review } = await this.change(t, data => {
      const note = cleanNote({ id: `n${data.next}`, status: 'open', kind, anchor, created: new Date().toISOString() });
      data.next += 1;
      data.notes.push(note);
      return note.id;
    });
    if (clip && this.capture) {
      const box = Object.fromEntries(['x', 'y', 'width', 'height', 'scale'].map(k => [k, Number(clip[k])]));
      if (Object.values(box).every(Number.isFinite) && box.width >= 4 && box.height >= 4) {
        const shot = await this.capture.capture({ clip: box, file: path.join(t.dir, `${id}.png`) }).then(() => null, error => error.message);
        return (await this.change(t, data => {
          const note = data.notes.find(n => n.id === id);
          if (note) { if (shot) note.error = shot; else note.screenshot = `${id}.png`; }
        })).review;
      }
    }
    return review;
  }

  async update(entityId, step, id, patch = {}) {
    const t = await this.target(entityId, step);
    return (await this.change(t, data => {
      const note = data.notes.find(n => n.id === id);
      if (!note) throw fail('This note no longer exists.', 404);
      if (typeof patch.text === 'string') note.text = text(patch.text, 8000);
      if (Array.isArray(patch.links)) note.links = cleanNote({ ...note, links: patch.links }).links;
      if (patch.status === 'done') { note.status = 'done'; note.done = new Date().toISOString(); }
      if (patch.status === 'open') { note.status = 'open'; note.sent = note.sentTo = note.done = note.reply = null; }
    })).review;
  }

  async remove(entityId, step, id) {
    const t = await this.target(entityId, step);
    let files = [];
    const { review } = await this.change(t, data => {
      const note = data.notes.find(n => n.id === id);
      if (!note) return;
      files = [note.screenshot, ...note.images].filter(Boolean);
      data.notes = data.notes.filter(n => n.id !== id);
    });
    await Promise.all(files.map(f => rm(path.join(t.dir, f), { force: true })));
    return review;
  }

  async clearDone(entityId, step) {
    const t = await this.target(entityId, step);
    let files = [];
    const { review } = await this.change(t, data => {
      const done = data.notes.filter(n => n.status === 'done');
      files = done.flatMap(n => [n.screenshot, ...n.images]).filter(Boolean);
      data.notes = data.notes.filter(n => n.status !== 'done');
    });
    await Promise.all(files.map(f => rm(path.join(t.dir, f), { force: true })));
    return review;
  }

  /** A pasted reference image for one note. */
  async image(entityId, step, id, bytes) {
    if (!bytes.length || bytes.length > MAX_REVIEW_IMAGE) throw fail('Choose an image smaller than 25 MB.', 413);
    const type = IMAGE_TYPES.find(([magic]) => magic.every((b, i) => bytes[i] === b));
    if (!type) throw fail('Paste a PNG, JPEG, GIF or WebP image.');
    const t = await this.target(entityId, step);
    return (await this.change(t, async data => {
      const note = data.notes.find(n => n.id === id);
      if (!note) throw fail('This note no longer exists.', 404);
      if (note.images.length >= 12) throw fail('A note keeps up to 12 images.');
      const used = new Set(note.images);
      let k = 1;
      while (used.has(`${id}-img${k}${type[1]}`)) k += 1;
      const name = `${id}-img${k}${type[1]}`;
      await mkdir(t.dir, { recursive: true });
      await writeFile(path.join(t.dir, name), bytes);
      note.images.push(name);
    })).review;
  }

  /** The prompt for the tab's open notes, and their ids. */
  async draft(entityId, step) {
    const t = await this.target(entityId, step);
    const data = await this.load(t);
    const notes = data.notes.filter(n => n.status === 'open');
    if (!notes.length) throw fail('There are no open notes on this tab.');
    return { t, ids: notes.map(n => n.id), prompt: reviewPrompt(t, notes) };
  }

  async markSent(t, ids, chat) {
    return (await this.change(t, data => {
      const now = new Date().toISOString();
      for (const note of data.notes) if (ids.includes(note.id) && note.status === 'open') { note.status = 'sent'; note.sent = now; note.sentTo = chat; }
    })).review;
  }

  watch(t) {
    if (this.watchers.has(t.key)) return;
    try {
      let timer = 0;
      const watcher = watch(t.dir, () => { clearTimeout(timer); timer = setTimeout(() => this.broadcast('review-changed', { key: t.key }), 150); });
      watcher.on('error', () => { watcher.close(); this.watchers.delete(t.key); });
      this.watchers.set(t.key, watcher);
    } catch { /* The folder appears with the first note. */ }
  }

  close() {
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
  }
}

function where(anchor, page) {
  const parts = [];
  if (anchor.pageTitle || anchor.page) parts.push(`page "${anchor.pageTitle || anchor.page}"${anchor.page && anchor.pageTitle ? ` (${anchor.page})` : ''}`);
  if (anchor.source && anchor.source !== page) parts.push(`source ${anchor.source}`);
  if (anchor.heading) parts.push(`under "${anchor.heading}"`);
  return parts.join(', ') || 'on the page';
}

function what(note) {
  const a = note.anchor;
  const quote = a.quote ? ` "${a.quote.length > 400 ? `${a.quote.slice(0, 400)}…` : a.quote}"` : '';
  if (note.kind === 'text') return `the selected text${quote}`;
  if (note.kind === 'box') return `an area of ${Math.round(a.rect?.width || 0)}×${Math.round(a.rect?.height || 0)} px${quote ? ` holding${quote}` : ''}`;
  if (note.kind === 'image' && a.image) return `a point at ${Math.round((a.image.x || 0) * 100)}% across and ${Math.round((a.image.y || 0) * 100)}% down the image ${a.image.src}`;
  if (note.kind === 'model' && a.model) {
    const p = a.model.point?.map(v => v?.toFixed(2)).join(', ');
    return `a point on the 3D model "${a.model.label || a.model.id}"${p ? ` at (${p}) in the viewer's units` : ''}${a.model.url ? `, file ${a.model.url}` : ''}`;
  }
  if (note.kind === 'point') return `a point on the page${quote ? ` near${quote}` : ''}`;
  return `${a.role || 'an element'}${quote}`;
}

export function reviewPrompt(t, notes) {
  const generated = notes.some(n => n.anchor.source && n.anchor.source !== t.page);
  const lines = [
    `Review notes on the Workspace tab "${t.entity.title} › ${t.tab.name}" (${t.page}): ${notes.length} note${notes.length === 1 ? '' : 's'}. Make the change each note asks for.`,
    `Review file: ${t.file}. Each note's screenshot and any reference images are in the same folder: open them to see exactly what the note is about.`,
    ...(generated ? [`${t.page} is generated: change the source each note names, never the generated file.`] : []),
    'When a note is done, set its "status" to "done" and write a one-line "reply" in the review file. If you cannot write that file, end your answer with one line per note: "<number>: <what you did>".',
    "Follow the project's own instructions (AGENTS.md, CLAUDE.md) for where changes go and how they are recorded.",
    '',
  ];
  for (const n of notes) {
    lines.push(`${n.id.slice(1)}. ${where(n.anchor, t.page)}`);
    lines.push(`   Marked: ${what(n)}`);
    lines.push(`   Note: ${(n.text.trim() || '(no text: see the screenshot)').replace(/\n/g, '\n         ')}`);
    if (n.screenshot) lines.push(`   Screenshot: ${path.join(t.dir, n.screenshot)}`);
    if (n.images.length) lines.push(`   Reference images: ${n.images.map(f => path.join(t.dir, f)).join(', ')}`);
    if (n.links.length) lines.push(`   See also: ${n.links.map(l => l.label && l.label !== l.target ? `${l.label} (${l.target})` : l.target).join('; ')}`);
  }
  return lines.join('\n');
}

