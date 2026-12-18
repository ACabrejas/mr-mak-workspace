import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Reviews, cleanAnchor } from '../reviews.mjs';

async function setup({ capture } = {}) {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-reviews-'));
  await mkdir(path.join(repo, 'workspace', '2026-01-01_game'), { recursive: true });
  const registry = async () => ({ entities: [{ id: 'game', title: 'My Game', folder: '2026-01-01_game', steps: [{ name: 'Wiki', path: 'wiki.html' }, { name: 'Plan', path: 'notes/plan.md' }] }] });
  const events = [];
  const reviews = new Reviews({ repo, registry, capture, broadcast: (type, value) => events.push({ type, ...value }) });
  return { repo, reviews, events, dir: path.join(repo, 'workspace', '2026-01-01_game', 'reviews', 'wiki') };
}

test('reviews resolve only real card tabs and keep each tab in its own folder', async () => {
  const { reviews } = await setup();
  await assert.rejects(reviews.get('nope', 0), /not in the Workspace/);
  await assert.rejects(reviews.get('game', 5), /not in the Workspace/);
  const empty = await reviews.get('game', 1);
  assert.equal(empty.folder, 'workspace/2026-01-01_game/reviews/notes-plan/');
  assert.deepEqual(empty.notes, []);
  reviews.close();
});

test('notes are numbered, cleaned, screenshotted and merged with an agent\'s edits', async () => {
  const shots = [];
  const capture = { capture: async ({ clip, file }) => { shots.push(clip); await mkdir(path.dirname(file), { recursive: true }); await writeFile(file, 'png'); return { file }; } };
  const { reviews, dir, events } = await setup({ capture });
  const anchor = { page: 'places', pageTitle: 'Places', source: 'projects/game/docs/wiki/sections/02-places.html', heading: 'Market', role: 'paragraph', quote: 'Stalls open early', selector: '#places > p:nth-of-type(2)', rect: { x: 10, y: 20, width: 300, height: 40 }, evil: '<script>' };
  let review = await reviews.add('game', 0, { kind: 'element', anchor, clip: { x: 1, y: 2, width: 340, height: 100, scale: 1.5 } });
  assert.equal(review.notes[0].id, 'n1');
  assert.equal(review.notes[0].screenshot, 'n1.png');
  assert.equal(review.notes[0].anchor.evil, undefined);
  assert.equal(shots[0].scale, 1.5);
  review = await reviews.add('game', 0, { kind: 'text', anchor: { quote: 'old words' } });
  assert.equal(review.notes[1].id, 'n2');
  assert.ok(events.some(e => e.type === 'review-changed' && e.key === 'game:0'));

  // An agent marks note 1 done in the file; the next change from the app keeps that.
  const file = path.join(dir, 'review.json');
  const data = JSON.parse(await readFile(file, 'utf8'));
  data.notes[0].status = 'done'; data.notes[0].reply = 'Rewrote the paragraph.';
  await writeFile(file, JSON.stringify(data));
  review = await reviews.update('game', 0, 'n2', { text: 'Use "patrol in pairs".' });
  assert.equal(review.notes[0].status, 'done');
  assert.equal(review.notes[0].reply, 'Rewrote the paragraph.');
  assert.equal(review.notes[1].text, 'Use "patrol in pairs".');

  // A deleted note's number is not reused.
  review = await reviews.remove('game', 0, 'n2');
  review = await reviews.add('game', 0, { kind: 'box', anchor: { rect: { width: 50, height: 60 } } });
  assert.equal(review.notes.at(-1).id, 'n3');
  reviews.close();
});

test('the prompt names sources, numbers, screenshots and how to report back; sending marks notes sent', async () => {
  const { reviews, dir } = await setup();
  await reviews.add('game', 0, { kind: 'element', anchor: { page: 'places', pageTitle: 'Places', source: 'projects/game/docs/wiki/sections/02-places.html', heading: 'Market', role: 'paragraph', quote: 'Stalls open early' } });
  await reviews.update('game', 0, 'n1', { text: 'Shorter, please.\nKeep the numbers.', links: [{ label: 'Stalls', target: 'wiki page "Stalls" (market-stalls)' }] });
  const { t, ids, prompt } = await reviews.draft('game', 0);
  assert.deepEqual(ids, ['n1']);
  assert.match(prompt, /"My Game › Wiki" \(workspace\/2026-01-01_game\/wiki\.html\): 1 note\./);
  assert.match(prompt, /is generated: change the source each note names/);
  assert.match(prompt, /^1\. page "Places" \(places\), source projects\/game\/docs\/wiki\/sections\/02-places\.html, under "Market"$/m);
  assert.match(prompt, /Marked: paragraph "Stalls open early"/);
  assert.match(prompt, /Note: Shorter, please\.\n {9}Keep the numbers\./);
  assert.match(prompt, /See also: Stalls \(wiki page "Stalls" \(market-stalls\)\)/);
  assert.ok(prompt.includes(path.join(dir, 'review.json')));
  const sent = await reviews.markSent(t, ids, 'Game chat');
  assert.equal(sent.notes[0].status, 'sent');
  assert.equal(sent.notes[0].sentTo, 'Game chat');
  await assert.rejects(reviews.draft('game', 0), /no open notes/);
  reviews.close();
});

test('pasted images must be real images; clearing done notes removes their files', async () => {
  const { reviews, dir } = await setup();
  await reviews.add('game', 0, { kind: 'point', anchor: {} });
  await assert.rejects(reviews.image('game', 0, 'n1', Buffer.from('not an image')), /PNG, JPEG, GIF or WebP/);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  let review = await reviews.image('game', 0, 'n1', png);
  assert.deepEqual(review.notes[0].images, ['n1-img1.png']);
  await access(path.join(dir, 'n1-img1.png'));
  await reviews.update('game', 0, 'n1', { status: 'done' });
  review = await reviews.clearDone('game', 0);
  assert.deepEqual(review.notes, []);
  await assert.rejects(access(path.join(dir, 'n1-img1.png')));
  reviews.close();
});

test('anchors keep only known fields and plain values', () => {
  const a = cleanAnchor({ quote: 'x'.repeat(5000), rect: { x: 1.23456, y: 'no', width: 3 }, model: { id: 'm', label: 'M', url: 'u', point: [1, 2, 3, 4], camera: { pos: [0, 1, 2], target: [0, 0, 0] } }, onclick: 'alert(1)' });
  assert.equal(a.quote.length, 1200);
  assert.deepEqual(a.rect, { x: 1.235, width: 3 });
  assert.deepEqual(a.model.point, [1, 2, 3]);
  assert.equal(a.onclick, undefined);
});
