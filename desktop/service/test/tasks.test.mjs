import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TaskStore, appendSection, formatTask, localStamp, parseTask, references, subjectRoot, taskSlug } from '../tasks.mjs';

const execute = promisify(execFile);
const cli = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../scripts/tasks.mjs');
const day = new Date(2026, 9, 29, 7, 5, 12);
async function setup() {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'mrmak-tasks-'));
  await mkdir(path.join(repo, 'workspace'), { recursive: true });
  await writeFile(path.join(repo, 'workspace', 'workspace.json'), JSON.stringify({ entities: [
    { id: 'home-move', title: 'Home Move', status: 'active', area: 'Family', matchHints: ['movers', 'removals.example'] },
    { id: 'old', title: 'Old card', status: 'archived' },
  ] }));
  let now = day;
  const store = new TaskStore(repo, { now: () => now });
  return { repo, store, later: date => { now = date; } };
}

test('front matter round-trips every field in one readable form', () => {
  const fields = {
    title: 'Pay Acme Health invoice', status: 'todo', project: 'home-move', area: 'Personal', assignee: 'Alex Doe',
    categories: ['Finance', 'Health, Insurance'], urgency: 'high', due: '2026-11-05', needsReview: true, type: 'email',
    source: { from: 'Acme Health <noreply@acmehealth.example>', subject: 'Re: "Facture" #42: rappel', messageId: '<abc@acme.example>', link: 'http://127.0.0.1:9/mail?id=abc', followUps: ['<def@acme.example>'] },
    created: '2026-03-14T14:30:00+00:00', note: 'yes',
  };
  const text = formatTask(fields, '\n## Action\n- Pay\n');
  assert.match(text, /^---\ntitle: Pay Acme Health invoice\nstatus: todo\n/);
  assert.match(text, /categories: \[Finance, "Health, Insurance"\]/);
  assert.match(text, /due: 2026-11-05\n/);
  assert.match(text, /created: 2026-03-14T14:30:00\+00:00\n/);
  assert.match(text, /note: "yes"\n/, 'a word YAML reads as a boolean stays text');
  const { fields: back, body } = parseTask(text);
  assert.deepEqual(back, fields);
  assert.equal(body, '\n## Action\n- Pay\n');
});

test('hand-written front matter: block lists, quotes, comments and CRLF', () => {
  const text = "---\r\ntitle: 'Call the plumber'\r\n# a comment\r\ncategories:\r\n- House\r\n  - Admin\r\nsource:\r\n  from: plumber@example.com   # who\r\ndue:\r\n---\r\nBody\r\n";
  const { fields, body } = parseTask(text);
  assert.deepEqual(fields, { title: 'Call the plumber', categories: ['House', 'Admin'], source: { from: 'plumber@example.com' }, due: null });
  assert.equal(body, 'Body\r\n');
  assert.throws(() => parseTask('---\ntitle: "open\n---\n'), /Line 2: a quoted value/);
  assert.throws(() => parseTask('---\njust words\n---\n'), /Line 2: expected/);
  assert.deepEqual(parseTask('# Renew passport\n\nBefore May.').fields, { title: 'Renew passport', status: 'todo' }, 'a file without front matter is a to-do');
});

test('ids, subject roots and references', () => {
  assert.equal(taskSlug('Pay Acme Health invoice (Oct.)'), 'pay-acme-health-invoice-oct');
  assert.equal(taskSlug('Réservation à Nîmes'), 'reservation-a-nimes');
  assert.ok(taskSlug('A very long title that goes on and on about many things to do this week').length <= 48);
  assert.equal(subjectRoot('Re: AW: [Reminder] Your invoice 2026-10-01 is due (2nd notice)'), 'your invoice is due');
  assert.deepEqual(references('Invoice INV-2026-00123 for order 98765, 2026-10-29'), ['INV-2026-00123', '98765']);
});

test('sections are extended in place or added at the end', () => {
  const body = '## ▶️ Action\n- Pay\n\n## 🔁 Follow-ups\n- 2026-10-28 first\n\n## ✉️ Source\n- link\n';
  assert.equal(appendSection(body, '🔁 Follow-ups', '- 2026-10-29 second'), '## ▶️ Action\n- Pay\n\n## 🔁 Follow-ups\n- 2026-10-28 first\n- 2026-10-29 second\n\n## ✉️ Source\n- link\n');
  assert.equal(appendSection('## Action\n- Pay\n', 'Follow-ups', '- new'), '## Action\n- Pay\n\n## Follow-ups\n- new\n');
  assert.equal(appendSection('', '📎 Attachments', '- a.pdf'), '## 📎 Attachments\n- a.pdf\n');
});

test('the store creates, updates and refuses stale or invalid changes', async () => {
  const { store, later } = await setup();
  const task = await store.create({ title: 'Pay Acme Health invoice', project: 'home-move', urgency: 'High', categories: 'Finance, Health' }, '## ▶️ Action\n- Pay');
  assert.equal(task.id, '2026-10-29-pay-acme-health-invoice');
  assert.equal(task.status, 'todo');
  assert.equal(task.urgency, 'high');
  assert.deepEqual(task.categories, ['Finance', 'Health']);
  assert.equal(task.created, task.updated);
  const raw = await readFile(task.path, 'utf8');
  assert.doesNotMatch(raw, /importance|needsReview|links/, 'empty fields are left out');
  assert.match(raw, /---\n\n## ▶️ Action\n- Pay\n$/);
  assert.equal((await store.create({ title: 'Pay Acme Health invoice' })).id, '2026-10-29-pay-acme-health-invoice-2');
  await assert.rejects(store.create({ title: 'x', project: 'nope' }), /no Workspace card "nope"/);
  await assert.rejects(store.create({ title: ' ' }), /needs a title/);
  await assert.rejects(store.create({ title: 'x', due: '2026-02-30' }), /Due must be a date/);
  await assert.rejects(store.create({ title: 'x', status: 'blocked' }), /Status must be/);

  later(new Date(2026, 9, 30, 9, 0, 0));
  const done = await store.update(task.id, { fields: { status: 'done', due: '2026-11-05', source: { from: 'gm@acmehealth.example' } }, append: { heading: '🔁 Follow-ups', text: '- 2026-10-30 reminder' }, revision: task.revision });
  assert.equal(done.completed, localStamp(new Date(2026, 9, 30, 9, 0, 0)));
  assert.match(done.completed, /^2026-10-30T09:00:00[+-]\d{2}:\d{2}$/);
  assert.equal(done.created, task.created);
  assert.equal(done.source.from, 'gm@acmehealth.example');
  assert.match(done.body, /## ▶️ Action\n- Pay\n\n## 🔁 Follow-ups\n- 2026-10-30 reminder\n$/);
  await assert.rejects(store.update(task.id, { fields: { status: 'todo' }, revision: task.revision }), error => error.status === 409);
  const reopened = await store.update(task.id, { fields: { status: 'todo', due: null } });
  assert.equal(reopened.completed, null);
  assert.equal(reopened.due, null);

  const file = store.file('2026-10-29-broken');
  await writeFile(file, '---\ntitle: "open\n---\n');
  const broken = (await store.list({ status: 'all' })).find(item => item.id === '2026-10-29-broken');
  assert.match(broken.error, /quoted value/);
  await assert.rejects(store.update(broken.id, { fields: { status: 'done' } }), /Fix the file first/);
  assert.equal(await readFile(file, 'utf8'), '---\ntitle: "open\n---\n', 'an unreadable task is never rewritten');
  await assert.rejects(store.read('../workspace/workspace'), /Choose a task/);
});

test('find ranks the same email, references and similar reminders', async () => {
  const { store } = await setup();
  const invoice = await store.create({ title: 'Pay Acme Health invoice', type: 'email', source: { from: 'Acme Health <noreply@acmehealth.example>', subject: 'Votre facture 2026-10', messageId: '<a1@acme.example>', followUps: ['<a2@acme.example>'] } }, '- Reference INV-77812');
  await store.create({ title: 'Renew the domain name', type: 'email', source: { from: 'Registrar <no-reply@registrar.example>', subject: 'Your domain expires soon' } });
  await store.create({ title: 'Book dentist', type: 'manual' });
  assert.deepEqual((await store.find({ messageId: '<a2@acme.example>' })).map(item => item.id), [invoice.id]);
  const reference = await store.find({ subject: 'Rappel: facture INV-77812', from: 'billing@acmehealth.example' });
  assert.equal(reference[0].id, invoice.id);
  assert.ok(reference[0].reasons.includes('reference INV-77812'));
  assert.ok(reference[0].reasons.includes('same sender domain'));
  const nag = await store.find({ from: 'no-reply@registrar.example', subject: 'Reminder: your domain expires soon' });
  assert.equal(nag[0].title, 'Renew the domain name');
  assert.deepEqual(nag[0].reasons, ['same sender', 'same subject']);
  const translated = await store.find({ from: 'Registrar <no-reply@registrar.example>', subject: 'Tu dominio caduca pronto' });
  assert.equal(translated[0].title, 'Renew the domain name');
  assert.deepEqual(translated[0].reasons, ['same sender']);
  assert.deepEqual(await store.find({ from: 'someone@gmail.com', subject: 'Holiday photos' }), []);
  assert.deepEqual(await store.find({ from: 'billing@acmehealth.example', subject: 'Newsletter October' }), []);
});

test('the command line adds, finds, updates and lists tasks', async () => {
  const { repo } = await setup();
  const run = async (...args) => (await execute(process.execPath, [cli, ...args, '--repo', repo])).stdout;
  await writeFile(path.join(repo, 'wrong.json'), JSON.stringify({ title: 'x', review: true }));
  await assert.rejects(run('add', '--json', path.join(repo, 'wrong.json')), error => /Unknown field "review"/.test(error.stderr));
  await writeFile(path.join(repo, 'task.json'), JSON.stringify({ title: 'Renew library membership', type: 'email', area: 'Personal', source: { from: 'info@library.example', subject: 'Membership 2027', messageId: '<s1@library.example>' }, body: '## ▶️ Action\n- Read the terms' }));
  const created = JSON.parse(await run('add', '--json', path.join(repo, 'task.json'), '--review'));
  assert.equal(created.needsReview, true);
  assert.equal(created.source.messageId, '<s1@library.example>');
  const found = JSON.parse(await run('find', '--from', 'info@library.example', '--subject', 'Fwd: Membership 2027', '--json'));
  assert.equal(found[0].id, created.id);
  await writeFile(path.join(repo, 'follow.md'), '- 2026-10-30 card attached');
  assert.match(await run('update', created.id, '--follow-up', '<s2@library.example>', '--append', '🔁 Follow-ups', '--text-file', path.join(repo, 'follow.md'), '--due', '2026-11-15', '--project', 'home-move'), /Updated/);
  const shown = JSON.parse(await run('show', created.id, '--json'));
  assert.deepEqual(shown.source.followUps, ['<s2@library.example>']);
  assert.equal(shown.project, 'home-move');
  assert.match(shown.body, /## 🔁 Follow-ups\n- 2026-10-30 card attached\n$/);
  assert.match(await run('list'), /\[todo\] due 2026-11-15 \(needs review\)  Renew library membership  · home-move/);
  assert.match(await run('projects'), /home-move  Home Move  · Family  · hints: movers, removals\.example/);
  assert.doesNotMatch(await run('projects'), /Old card/);
  await assert.rejects(run('add', '--title', 'x', '--project', 'nope'), error => error.code === 1 && /no Workspace card/.test(error.stderr));
  await assert.rejects(run('frobnicate'), error => error.code === 2);
});

test('the voice tools list, add and update tasks without their notes', async () => {
  const { createService } = await import('../server.mjs');
  const { repo, store } = await setup();
  await store.create({ title: 'Pay the invoice', urgency: 'high' }, '- IBAN GB82 WEST 1234 5698 7654 32');
  const service = await createService({ repo, uiDir: repo, mcpOptions: { home: repo, env: {} }, routineOptions: { start: false } });
  const tool = (name, args) => service.coordinator.execute(name, args, 'op', 'request');
  try {
    const added = await tool('add_task', { title: 'Call the plumber', project: 'home-move', due: '2026-11-03' });
    assert.equal(added.project, 'home-move');
    assert.equal(added.body, undefined);
    await assert.rejects(tool('add_task', { title: 'Paint', project: 'invented' }), /no Workspace card "invented"/);
    const open = await tool('list_tasks', {});
    assert.deepEqual(open.map(task => task.title).sort(), ['Call the plumber', 'Pay the invoice']);
    assert.ok(open.every(task => !('body' in task) && !('source' in task)), 'notes never reach the coordinator');
    assert.deepEqual((await tool('list_tasks', { query: 'plumber' })).map(task => task.id), [added.id]);
    const done = await tool('update_task', { id: added.id, status: 'done', due: '' });
    assert.equal(done.status, 'done');
    assert.equal(done.due, null);
    assert.deepEqual((await tool('list_tasks', { status: 'done' })).map(task => task.id), [added.id]);
    // The panel's routes refuse what the store refuses.
    const response = await fetch(`${service.origin}/api/tasks`, { method: 'PATCH', headers: { Authorization: `Bearer ${service.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ id: added.id, revision: 'stale', fields: { status: 'todo' } }) });
    assert.equal(response.status, 409);
  } finally { await service.close(); }
});
