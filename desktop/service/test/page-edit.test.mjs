import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PageEdits, align, alignMarkdown, assemble, assembleMarkdown, marks as pageMarks, tokenize, tokenizeMarkdown } from '../page-edit.mjs';
import { pageEditLayerScript } from '../page-edit-layer.mjs';

const SOURCE = 'projects/demo/docs/wiki/sections/03-story.html';
const REPORT = 'workspace/demo/wiki.html';
const FRAGMENT = `<!-- wiki: id=story; title=Story -->
  <div class="page-heading"><h1>Story</h1><p>Lead &amp; more &mdash; written
  over two lines.</p></div>
  <p>See <a href="{{project}}/specs/a.md">the spec</a> and <span class="tag">Open</span> later.</p>
  <table><tr><td>Cell one</td><td>Two</td></tr></table>
`;

// What the wiki builder makes of a fragment: its content with the paths filled in, each
// paragraph and cell marked with the byte range of its content in the fragment.
function built(fragment) {
  const text = fragment.replace(/\r\n/g, '\n'), body = text.slice(text.indexOf('\n') + 1);
  const offsets = [];
  for (let i = 0, byte = 0; ; i++) {
    offsets.push(byte);
    if (i >= fragment.length) break;
    if (fragment[i] === '\r' && fragment[i + 1] === '\n') { byte += 2; i++; } else byte += Buffer.byteLength(fragment[i]);
  }
  assert.equal(offsets.length, text.length + 1);
  const shift = text.length - body.length;
  const marked = body.replace(/<(p|td)>([\s\S]*?)<\/\1>/g, (whole, tag, inner, at) => {
    const start = offsets[shift + at + tag.length + 2], end = offsets[shift + at + tag.length + 2 + inner.length];
    return `<${tag} data-edit="${start}-${end}">${inner}</${tag}>`;
  }).replace(/\{\{project\}\}/g, '../../projects/demo');
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>\n<section class="wiki-page" id="story" data-source="${SOURCE}">\n${marked}</section>\n<section class="wiki-page" id="other" data-source="projects/demo/docs/wiki/sections/04-other.html"><p data-edit="40-49">Elsewhere.</p></section>\n</body></html>\n`;
}

async function setup(fragment = FRAGMENT) {
  const repo = await mkdtemp(path.join(os.tmpdir(), 'page-edit-'));
  await mkdir(path.join(repo, path.dirname(SOURCE)), { recursive: true });
  await mkdir(path.join(repo, path.dirname(REPORT)), { recursive: true });
  await writeFile(path.join(repo, SOURCE), fragment);
  await writeFile(path.join(repo, REPORT), built(fragment));
  const read = async () => ({ source: await readFile(path.join(repo, SOURCE), 'utf8'), page: await readFile(path.join(repo, REPORT), 'utf8') });
  return { repo, edits: new PageEdits(repo), read, clean: () => rm(repo, { recursive: true, force: true }) };
}
const marks = page => [...page.matchAll(/<(\w+) data-edit="(\d+-\d+)">/g)].map(m => [m[1], m[2]]);
const rangeOf = (page, text) => new RegExp(`data-edit="(\\d+-\\d+)">${text}`).exec(page)[1];
const all = html => tokenize(html).map((_, k) => k);

test('the page layer is a valid inline script', () => {
  const script = pageEditLayerScript('http://127.0.0.1:1');
  assert.doesNotThrow(() => new Function(script));
  assert.doesNotMatch(script, /<\/|<!--/);
});

test('the tokenizer splits text, tags and comments with their positions', () => {
  const html = 'a <b>x</b><br>&amp; 1 < 2<!-- c --><img alt="a>b">';
  assert.deepEqual(tokenize(html).map(t => [t.kind, t.name || '', html.slice(t.start, t.end)]), [
    ['text', '', 'a '], ['open', 'b', '<b>'], ['text', '', 'x'], ['close', 'b', '</b>'], ['void', 'br', '<br>'],
    ['text', '', '&amp; 1 < 2'], ['comment', '', '<!-- c -->'], ['void', 'img', '<img alt="a>b">'],
  ]);
});

test('the fragment and the page must match token for token; only tags may differ', () => {
  assert.ok(align('See <a href="{{project}}/a.md">it</a>', 'See <a href="../../demo/a.md">it</a>'));
  assert.ok(align('one\r\ntwo', 'one\ntwo'));
  assert.equal(align('See <a href="{{project}}/a.md">it</a>', 'Saw <a href="../../demo/a.md">it</a>'), null);
  assert.equal(align('<b>x</b>', '<i>x</i>'), null);
});

test('new content may add only text and simple formatting', () => {
  const content = { source: 'x', built: 'x' }, tokens = align('x', 'x');
  const ok = parts => assemble(parts, tokens, content).built;
  assert.equal(ok([0, ' <strong>b</strong> <em>i</em> <code>c</code> <s>s</s><br><a href="https://e.com/?a=1&amp;b=2">l</a> 1 &lt; 2']),
    'x <strong>b</strong> <em>i</em> <code>c</code> <s>s</s><br><a href="https://e.com/?a=1&amp;b=2">l</a> 1 &lt; 2');
  for (const parts of [['<script>alert(1)</script>'], ['<img src=x onerror=alert(1)>'], ['<b>x</b>'], ['<strong onclick="x()">x</strong>'],
    ['<a href="javascript:alert(1)">x</a>'], ['<a href=" JaVa\tScript:alert(1)">x</a>'], ['<a href="&#106;avascript:alert(1)">x</a>'],
    ['<a href="data:text/html,x">x</a>'], ['<!-- x -->'], ['<!doctype x>'], [1], [-1], [0.5], ['<strong>x'], ['x</em>'], [{}]]) {
    assert.throws(() => ok(parts), /can be added here|could not be read/, JSON.stringify(parts));
  }
});

test('a save changes the fragment and the page, moves the later marks, and undo puts both back', async () => {
  const { repo, edits, read, clean } = await setup();
  try {
    const before = await read();
    const [lede, see, cell, two] = marks(before.page).slice(0, 4).map(([, range]) => range);
    const opened = await edits.open({ report: REPORT, source: SOURCE, range: see });
    assert.equal(opened.built, 'See <a href="../../projects/demo/specs/a.md">the spec</a> and <span class="tag">Open</span> later.');
    const parts = all(opened.built);
    parts.splice(parts.length - 1, 1, ' later, <strong>checked</strong> &amp; done.');
    const saved = await edits.save({ report: REPORT, source: SOURCE, range: see, parts, revision: opened.revision });
    const after = await read();
    assert.equal(after.source, before.source.replace(' later.</p>', ' later, <strong>checked</strong> &amp; done.</p>'));
    assert.equal(after.page, before.page
      .replace(' later.</p>', ' later, <strong>checked</strong> &amp; done.</p>')
      .replace(`"${see}"`, `"${saved.range}"`).replace(`"${cell}"`, `"${shifted(cell, saved.shift.by)}"`).replace(`"${two}"`, `"${shifted(two, saved.shift.by)}"`));
    assert.equal(marks(after.page)[0][1], lede);
    assert.equal(marks(after.page).at(-1)[1], '40-49', 'another page is untouched');
    // The moved marks still find their text.
    assert.equal((await edits.open({ report: REPORT, source: SOURCE, range: shifted(two, saved.shift.by) })).built, 'Two');
    assert.equal((await readdir(path.join(repo, '.mrmak/page-edit-backups'))).filter(name => name.endsWith('.html')).length, 1);
    const undone = await edits.undo({ id: saved.undo });
    assert.deepEqual(await read(), before);
    assert.equal(undone.from, saved.range);
    assert.equal(undone.range, see);
    await assert.rejects(edits.undo({ id: saved.undo }), /no edit to undo/);
  } finally { await clean(); }
});
const shifted = (range, by) => range.split('-').map(n => Number(n) + by).join('-');

test('a fragment with CRLF line ends keeps them', async () => {
  const { edits, read, clean } = await setup(FRAGMENT.replace(/\n/g, '\r\n'));
  try {
    const before = await read(), range = marks(before.page)[0][1];
    const opened = await edits.open({ report: REPORT, source: SOURCE, range });
    assert.equal(opened.built, 'Lead &amp; more &mdash; written\n  over two lines.');
    const saved = await edits.save({ report: REPORT, source: SOURCE, range, revision: opened.revision, parts: ['Lead &amp; more &mdash; written\n  over three lines.'] });
    const after = await read();
    assert.equal(after.source, before.source.replace('over two lines', 'over three lines'));
    assert.match(after.source, /written\r\n {2}over three/);
    assert.match(after.page, /written\n {2}over three lines\.<\/p>/);
    assert.equal((await edits.open({ report: REPORT, source: SOURCE, range: shifted(marks(before.page)[3][1], saved.shift.by) })).built, 'Two');
  } finally { await clean(); }
});

test('nothing is written when the files changed, the mark is stale or the page needs rebuilding', async () => {
  const { repo, edits, read, clean } = await setup();
  try {
    const before = await read(), range = rangeOf(before.page, 'See');
    const opened = await edits.open({ report: REPORT, source: SOURCE, range });
    const changed = before.source.replace('Story -->', 'Story; short=S -->');
    await writeFile(path.join(repo, SOURCE), changed);
    await assert.rejects(edits.save({ report: REPORT, source: SOURCE, range, parts: ['New'], revision: opened.revision }), error => error.status === 409);
    assert.equal((await read()).source, changed);
    assert.equal((await read()).page, before.page);
    await assert.rejects(edits.open({ report: REPORT, source: SOURCE, range }), /needs rebuilding/);
    await assert.rejects(edits.open({ report: REPORT, source: SOURCE, range: '1-2' }), /changed since it was opened/);
    await assert.rejects(edits.open({ report: REPORT, source: 'projects/demo/docs/wiki/sections/05-x.html', range }), /no longer shows that text|no such file|ENOENT/);
  } finally { await clean(); }
});

test('only HTML pages and fragments inside the repository can be edited', async () => {
  const { edits, read, clean } = await setup();
  try {
    const range = rangeOf((await read()).page, 'See');
    for (const [report, source] of [['../wiki.html', SOURCE], ['.mrmak/wiki.html', SOURCE], [REPORT, 'projects/demo/notes.md'],
      [REPORT, '../escape.html'], [REPORT, `projects/demo/.git/${path.basename(SOURCE)}`], [REPORT, path.join(os.tmpdir(), 'x.html')]]) {
      await assert.rejects(edits.open({ report, source, range }), /Only text|outside/, `${report} ${source}`);
    }
    await assert.rejects(edits.open({ report: REPORT, source: SOURCE, range: 'x' }), /Choose text/);
  } finally { await clean(); }
});

// ------------------------------------------------------------------ names: plain text read from a study or a page line, shown in many places
const STUDY = 'projects/demo/specs/items.md';
const SKILLS = '# Items\n\nThe study.\n\n## Lantern {#lantern}\n- summary: gives light.\n\n## Harbor & Co {#harbor}\n- summary: a cloud.\n';
const at = (text, part, from = 0) => { const i = text.indexOf(part, from); return `${Buffer.byteLength(text.slice(0, i))}-${Buffer.byteLength(text.slice(0, i + part.length))}`; };

// A page the way the wiki builder makes one: names marked where they are edited (the menu, a heading), copies keyed.
function namedPage(fragment, skills) {
  const name = (range, key, text, source = STUDY) => `data-source="${source}" data-edit="${range}" data-edit-as="text" data-name="${key}">${text}`;
  const lantern = at(skills, 'Lantern'), harbor = at(skills, 'Harbor & Co'), title = at(fragment, 'Story');
  return built(fragment).replace('<body>\n', `<body>\n<nav><button type="button" data-page="story" title="Story" data-title-name="page:story"><span class="nav-label" ${name(title, 'page:story', 'Story', SOURCE)}</span></button>`
    + `<button type="button" data-page="item-lantern" title="Lantern" data-title-name="kit:lantern"><span class="nav-label" ${name(lantern, 'kit:lantern', 'Lantern')}</span></button></nav>\n`)
    .replace('<section class="wiki-page" id="other"', `<section class="wiki-page" id="item-lantern" data-source="projects/demo/docs/wiki/sections/09-item-lantern.html">`
      + `<div class="eyebrow">The tools · <span data-name="kit:lantern">Lantern</span></div><h1 ${name(lantern, 'kit:lantern', 'Lantern')}</h1>`
      + `<p>Goes with <a class="ref" data-open="item-harbor" title="a cloud" data-name="kit:harbor">Harbor &amp; Co</a> and <a class="ref" data-name="kit:lantern">Lantern</a>.</p>`
      + `<h3 ${name(harbor, 'kit:harbor', 'Harbor &amp; Co')}</h3><p data-edit="9-11">Other.</p></section>\n<section class="wiki-page" id="other"`);
}

async function setupNames(fragment = FRAGMENT, skills = SKILLS) {
  const context = await setup(fragment);
  await mkdir(path.join(context.repo, path.dirname(STUDY)), { recursive: true });
  await writeFile(path.join(context.repo, STUDY), skills);
  await writeFile(path.join(context.repo, REPORT), namedPage(fragment, skills));
  const read = async () => ({ ...await context.read(), study: await readFile(path.join(context.repo, STUDY), 'utf8') });
  return { ...context, read };
}
const shown = (page, key) => [...page.matchAll(new RegExp(`data-name="${key}"[^>]*>([^<]*)<`, 'g'))].map(m => m[1]);

test('the marks of a page: a mark names its own file, or its section does', () => {
  const page = namedPage(FRAGMENT, SKILLS), list = pageMarks(page);
  const lantern = list.filter(mark => mark.key === 'kit:lantern');
  assert.deepEqual(lantern.map(mark => [mark.name, mark.source, mark.as]), [['span', STUDY, 'text'], ['span', null, ''], ['h1', STUDY, 'text'], ['a', null, '']]);
  assert.equal(list.find(mark => mark.range === '9-11').source, 'projects/demo/docs/wiki/sections/09-item-lantern.html');
  assert.equal(list.filter(mark => mark.source === SOURCE && !mark.as).length, 4);
});

test('a name: its file changes at the name only; every copy on the page changes; undo puts both back', async () => {
  const { edits, read, clean } = await setupNames();
  try {
    const before = await read(), range = at(SKILLS, 'Lantern');
    const opened = await edits.open({ report: REPORT, source: STUDY, range, as: 'text' });
    assert.deepEqual([opened.text, opened.places], ['Lantern', 4]);
    const saved = await edits.save({ report: REPORT, source: STUDY, range, as: 'text', text: 'Lamp & Wick', revision: opened.revision });
    assert.deepEqual([saved.text, saved.key, saved.places, saved.shift.by], ['Lamp & Wick', 'kit:lantern', 4, 4]);
    const after = await read();
    assert.equal(after.study, SKILLS.replace('## Lantern {#lantern}', '## Lamp & Wick {#lantern}'));
    assert.deepEqual(shown(after.page, 'kit:lantern'), Array(4).fill('Lamp &amp; Wick'));
    assert.match(after.page, /title="Lamp &amp; Wick" data-title-name="kit:lantern"/, 'the menu entry\'s tooltip too');
    assert.equal(after.source, before.source, 'the fragment is untouched');
    // The later name in the same file moved; marks of other files did not.
    const harbor = at(after.study, 'Harbor & Co');
    assert.equal(harbor, shifted(at(SKILLS, 'Harbor & Co'), 4));
    assert.match(after.page, new RegExp(`data-edit="${harbor}" data-edit-as="text" data-name="kit:harbor"`));
    assert.match(after.page, /<p data-edit="9-11">Other\.<\/p>/);
    assert.equal(after.page.replace(/Lamp &amp; Wick/g, 'Lantern').replace(new RegExp(`"${saved.range}"`, 'g'), `"${range}"`).replace(`"${harbor}"`, `"${at(SKILLS, 'Harbor & Co')}"`), before.page);
    assert.equal((await edits.open({ report: REPORT, source: STUDY, range: harbor, as: 'text' })).text, 'Harbor & Co');
    await edits.undo({ id: saved.undo });
    assert.deepEqual(await read(), before);
  } finally { await clean(); }
});

test('a page name in a fragment\'s first line: the text after it moves, and still opens', async () => {
  const fragment = FRAGMENT.replace('\n', '\r\n');
  const { edits, read, clean } = await setupNames(fragment);
  try {
    const before = await read(), range = at(fragment, 'Story');
    const opened = await edits.open({ report: REPORT, source: SOURCE, range, as: 'text' });
    assert.deepEqual([opened.text, opened.places], ['Story', 1]);
    const saved = await edits.save({ report: REPORT, source: SOURCE, range, as: 'text', text: 'Our story', revision: opened.revision });
    const after = await read();
    assert.equal(after.source, fragment.replace('title=Story', 'title=Our story'));
    assert.match(after.source, /-->\r\n/, 'the line end is kept');
    const lede = pageMarks(before.page).find(mark => mark.source === SOURCE && !mark.as).range;
    assert.match((await edits.open({ report: REPORT, source: SOURCE, range: shifted(lede, 4) })).built, /^Lead &amp; more/);
    assert.equal(saved.places, 1);
  } finally { await clean(); }
});

test('a name stays one line of plain text; nothing is written otherwise', async () => {
  const { edits, read, clean } = await setupNames();
  try {
    const before = await read(), lantern = at(SKILLS, 'Lantern'), story = at(FRAGMENT, 'Story');
    const tryName = async (source, range, text) => {
      const { revision } = await edits.open({ report: REPORT, source, range, as: 'text' });
      return edits.save({ report: REPORT, source, range, as: 'text', text, revision });
    };
    for (const text of ['Lan*tern', 'Lantern [2]', 'A `b`', 'a|b', 'two\nlines', '', ' Lantern', 'a <b>', 'x'.repeat(201)]) {
      await assert.rejects(tryName(STUDY, lantern, text), error => error.status === 400, JSON.stringify(text));
    }
    for (const text of ['Story; short=x', 'Story --> x', 'a--b']) await assert.rejects(tryName(SOURCE, story, text), error => error.status === 400, text);
    assert.deepEqual(await read(), before);
    // Formatting parts are not a name.
    await assert.rejects(edits.save({ report: REPORT, source: STUDY, range: lantern, as: 'text', parts: [0], revision: (await edits.open({ report: REPORT, source: STUDY, range: lantern, as: 'text' })).revision }), error => error.status === 400);
  } finally { await clean(); }
});

test('a name opens only when every copy shows its file\'s text, in a Markdown file or a comment, and never in an instruction file', async () => {
  const { repo, edits, clean } = await setupNames();
  try {
    const page = await readFile(path.join(repo, REPORT), 'utf8'), range = at(SKILLS, 'Lantern');
    await writeFile(path.join(repo, REPORT), page.replace('data-name="kit:lantern">Lantern</a>', 'data-name="kit:lantern">Lantrn</a>'));
    await assert.rejects(edits.open({ report: REPORT, source: STUDY, range, as: 'text' }), /needs rebuilding/);
    await writeFile(path.join(repo, REPORT), page.replace('title="Lantern" data-title-name', 'title="Lantrn" data-title-name'));
    await assert.rejects(edits.open({ report: REPORT, source: STUDY, range, as: 'text' }), /needs rebuilding/);
    // A text mark in an HTML file outside a comment, and one in an agent's instruction file.
    const two = at(FRAGMENT, 'Two');
    await writeFile(path.join(repo, REPORT), page.replace(`<td data-edit="${two}">`, `<td data-edit="${two}" data-edit-as="text">`));
    await assert.rejects(edits.open({ report: REPORT, source: SOURCE, range: two, as: 'text' }), /needs rebuilding/);
    for (const file of ['projects/demo/CLAUDE.md', 'projects/demo/AGENTS.md', 'projects/demo/skills/x/SKILL.md']) {
      await mkdir(path.dirname(path.join(repo, file)), { recursive: true });
      await writeFile(path.join(repo, file), SKILLS);
      await writeFile(path.join(repo, REPORT), page.replaceAll(`data-source="${STUDY}"`, `data-source="${file}"`));
      await assert.rejects(edits.open({ report: REPORT, source: file, range, as: 'text' }), /Only text/, file);
    }
    // A Markdown file is never edited as HTML.
    await assert.rejects(edits.open({ report: REPORT, source: STUDY, range }), /Only text/);
  } finally { await clean(); }
});

// ------------------------------------------------------------------ fields: inline Markdown a page shows rendered
const FIELDS = '# Items\n\n## Lantern {#lantern}\n- summary: Gives light in the dark.\n- does: Hold to shine: 10 m of light,\n  fading after 3 s. Pairs with the [[harbor]].\n- set: core\n\n## Harbor {#harbor}\n- summary: A safe *place* to rest.\n';
const HARBOR = '<a class="ref" data-open="item-harbor" title="A safe place" data-name="kit:harbor">Harbor</a>';
const field = (range, key, html, tag = 'p') => `<${tag} data-source="${STUDY}" data-edit="${range}" data-edit-as="md" data-name="${key}">${html}</${tag}>`;
const DOES = 'Hold to shine: 10 m of light,\n  fading after 3 s. Pairs with the [[harbor]].';
const fieldsPage = text => `<!doctype html><html><body>\n<section class="wiki-page" id="item-lantern" data-source="projects/demo/sections/09-item-lantern.html">`
  + field(at(text, 'Gives light in the dark.'), 'kit:lantern:summary', 'Gives light in the dark.')
  + `<dl><dt>Does</dt>${field(at(text, DOES), 'kit:lantern:does', `Hold to shine: 10 m of light, fading after 3 s. Pairs with the ${HARBOR}.`, 'dd')}</dl>`
  + '<table><tr><td data-name="kit:lantern:summary">Gives light in the dark.</td><td data-name="kit:harbor:summary">A safe <em>place</em> to rest.</td></tr></table>'
  + field(at(text, 'A safe *place* to rest.'), 'kit:harbor:summary', 'A safe <em>place</em> to rest.') + '</section>\n</body></html>\n';

async function setupFields(text = FIELDS) {
  const context = await setup();
  await mkdir(path.join(context.repo, path.dirname(STUDY)), { recursive: true });
  await writeFile(path.join(context.repo, STUDY), text);
  await writeFile(path.join(context.repo, REPORT), fieldsPage(text));
  const read = async () => ({ page: await readFile(path.join(context.repo, REPORT), 'utf8'), study: await readFile(path.join(context.repo, STUDY), 'utf8') });
  return { ...context, read };
}
const contents = (page, key) => [...page.matchAll(new RegExp(`data-name="${key}">(.*?)</(?:p|dd|td)>`, 'g'))].map(m => m[1]);

test('a field\'s Markdown and the page\'s rendering of it are matched token for token', () => {
  const md = 'A **b** *c* `d*e` [f `g`](wiki:x) [[h]]\n  i';
  assert.deepEqual(tokenizeMarkdown(md).map(t => [t.kind, t.name || '', md.slice(t.start, t.end)]), [
    ['text', '', 'A '], ['open', 'strong', '**'], ['text', '', 'b'], ['close', 'strong', '**'], ['text', '', ' '], ['open', 'em', '*'], ['text', '', 'c'],
    ['close', 'em', '*'], ['text', '', ' '], ['open', 'code', '`'], ['text', '', 'd*e'], ['close', 'code', '`'], ['text', '', ' '], ['open', 'a', '['],
    ['text', '', 'f '], ['open', 'code', '`'], ['text', '', 'g'], ['close', 'code', '`'], ['close', 'a', '](wiki:x)'], ['text', '', ' '], ['atom', '', '[[h]]'],
    ['text', '', '\n  i']]);
  const built = 'A <strong>b</strong> <em>c</em> <code>d*e</code> <a data-open="x">f <code>g</code></a> <a class="ref">H <b>!</b></a> i';
  const aligned = alignMarkdown(md, built);
  assert.ok(aligned);
  assert.deepEqual(aligned.atoms, [[20, 25]]);
  assert.equal(alignMarkdown(md, built.replace('<em>c</em>', 'c')), null);
  assert.equal(alignMarkdown('a & b', 'a &amp; b')?.written[0], 'a & b');
  assert.equal(alignMarkdown('a & b', 'a & b'), null);
});

test('words a builder links on its own stay whole in a field and are written back as the words', () => {
  const md = 'Lantern moss grows in R01 caves\n  and **Harbor reeds & rushes** beside it.';
  const built = '<a data-open="lantern">Lantern moss</a> grows in <a data-open="r01">R01</a> caves and <strong><a data-open="harbor">Harbor reeds</a> &amp; rushes</strong> beside it.';
  const aligned = alignMarkdown(md, built), keep = aligned.built.map((_, k) => k), content = { source: md, built };
  assert.deepEqual(aligned.atoms, [[0, 2], [4, 6], [9, 11]]);
  assert.deepEqual([0, 3, 4, 7, 12].map(k => aligned.written[k]), ['Lantern moss', ' grows in ', 'R01', ' caves\n  and ', ' & rushes']);
  assert.equal(assembleMarkdown([...keep.slice(0, 3), { k: 3, text: ' grew in ' }, ...keep.slice(4)], aligned, content).source, md.replace('grows', 'grew'));
  assert.deepEqual(assembleMarkdown(keep.filter(k => k < 4 || k > 6), aligned, content),
    { source: md.replace('R01', ''), built: built.replace('<a data-open="r01">R01</a>', '') }, 'a link goes whole, its words with it');
  assert.throws(() => assembleMarkdown([...keep.slice(0, 5), { k: 5, text: 'R02' }, ...keep.slice(6)], aligned, content), error => error.status === 400);
  for (const page of [built.replace('>R01<', '>R02<'), built.replace('<a data-open="r01">R01</a>', '<a data-open="r01"><b>R01</b></a>'),
    built.replace('<a data-open="r01">R01</a>', '<span>R01</span>'), built.replace(' grows in ', ' grows  in ')]) assert.equal(alignMarkdown(md, page), null, page);
});

test('a field\'s new content: changed text keeps its line breaks, new formatting becomes Markdown, its syntax is refused', () => {
  const built = `Hold to shine: 10 m of light, fading after 3 s. Pairs with the ${HARBOR}.`;
  const aligned = alignMarkdown(DOES, built), keep = aligned.built.map((_, k) => k), content = { source: DOES, built };
  assert.equal(assembleMarkdown([{ k: 0, text: 'Hold to shine: 12 m of light, fading after 3 s. Pairs with the ' }, ...keep.slice(1)], aligned, content).source,
    DOES.replace('10 m', '12 m'));
  assert.equal(assembleMarkdown([{ k: 0, text: 'Hold to shine: 10 m of light, fading after 4 s & more. Pairs with the ' }, ...keep.slice(1)], aligned, content).built,
    built.replace('3 s.', '4 s &amp; more.'));
  assert.deepEqual(assembleMarkdown([...keep, ' <strong>Bright</strong>, <em>warm</em> and <code>hot</code>.'], aligned, content),
    { source: `${DOES} **Bright**, *warm* and \`hot\`.`, built: `${built} <strong>Bright</strong>, <em>warm</em> and <code>hot</code>.` });
  assert.equal(assembleMarkdown(keep.filter(k => k < 1 || k > 3), aligned, content).source, DOES.replace('[[harbor]]', ''), 'an atom goes whole');
  for (const parts of [[...keep, ' 5 * 3'], [...keep, ' a [b]'], [...keep, ' a|b'], [...keep, '<br>'], [...keep, '<a href="https://e.com">x</a>'], [...keep, ' <strong>x</strong>y'],
    [...keep, '<strong><em>x</em></strong>'], [...keep, '<em></em>'], [{ k: 2, text: 'Other' }, ...keep], [{ k: 0, text: 'two\nlines' }, ...keep.slice(1)], [...keep, 'x<b>']]) {
    assert.throws(() => assembleMarkdown(parts, aligned, content), error => error.status === 400, JSON.stringify(parts.at(-1)));
  }
});

test('a field: its line changes in place, every copy shows it, later marks move, and undo puts both back', async () => {
  const { edits, read, clean } = await setupFields();
  try {
    const before = await read(), range = at(FIELDS, 'Gives light in the dark.');
    const opened = await edits.open({ report: REPORT, source: STUDY, range, as: 'md' });
    assert.deepEqual([opened.built, opened.places, opened.locked], ['Gives light in the dark.', 2, []]);
    const saved = await edits.save({ report: REPORT, source: STUDY, range, as: 'md', parts: [{ k: 0, text: 'Gives light in the deep dark.' }, ' <strong>Always</strong>.'], revision: opened.revision });
    assert.deepEqual([saved.as, saved.key, saved.places, saved.shift.by], ['md', 'kit:lantern:summary', 2, 17]);
    const after = await read();
    assert.equal(after.study, FIELDS.replace('Gives light in the dark.', 'Gives light in the deep dark. **Always**.'));
    assert.deepEqual(contents(after.page, 'kit:lantern:summary'), Array(2).fill('Gives light in the deep dark. <strong>Always</strong>.'));
    // The field after it, with a line break and an entry link inside, moved and still opens; the link is kept whole.
    const does = at(after.study, DOES);
    const second = await edits.open({ report: REPORT, source: STUDY, range: does, as: 'md' });
    assert.deepEqual(second.locked, [1]);
    const parts = tokenize(second.built).map((_, k) => k);
    const moved = await edits.save({ report: REPORT, source: STUDY, range: does, as: 'md',
      parts: [{ k: 0, text: 'Hold to shine: 10 m of light, fading after 5 s. Pairs with the ' }, ...parts.slice(1)], revision: second.revision });
    assert.equal(moved.places, 1);
    assert.match((await read()).study, /10 m of light,\n {2}fading after 5 s\. Pairs with the \[\[harbor\]\]\./);
    assert.match((await read()).page, /fading after 5 s\. Pairs with the <a class="ref" data-open="item-harbor"/);
    // The later entry's field, with italics, still opens.
    assert.equal((await edits.open({ report: REPORT, source: STUDY, range: at((await read()).study, 'A safe *place* to rest.'), as: 'md' })).places, 2);
    // Undo in any order: an edit still to undo moves with the file.
    await edits.undo({ id: saved.undo });
    await edits.undo({ id: moved.undo });
    assert.deepEqual(await read(), before);
  } finally { await clean(); }
});

test('a field opens only when every copy shows the same rendering, and only from a Markdown file', async () => {
  const { repo, edits, clean } = await setupFields();
  try {
    const page = await readFile(path.join(repo, REPORT), 'utf8'), range = at(FIELDS, 'Gives light in the dark.');
    await writeFile(path.join(repo, REPORT), page.replace('<td data-name="kit:lantern:summary">Gives light in the dark.', '<td data-name="kit:lantern:summary">Gives light in the dark!'));
    await assert.rejects(edits.open({ report: REPORT, source: STUDY, range, as: 'md' }), /needs rebuilding/);
    await writeFile(path.join(repo, REPORT), page.replaceAll('>Gives light in the dark.<', '>Gives <em>light</em> in the dark.<'));
    await assert.rejects(edits.open({ report: REPORT, source: STUDY, range, as: 'md' }), /needs rebuilding/);
    await writeFile(path.join(repo, REPORT), page.replaceAll(`data-source="${STUDY}"`, `data-source="${SOURCE}"`));
    await assert.rejects(edits.open({ report: REPORT, source: SOURCE, range, as: 'md' }), /Only text/);
  } finally { await clean(); }
});
