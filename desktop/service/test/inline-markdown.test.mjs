import test from 'node:test';
import assert from 'node:assert/strict';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { toHast } from 'mdast-util-to-hast';
import { toString } from 'mdast-util-to-string';
import { remarkSourceRanges, snapshotBlock, blockSource } from '../../../src/lib/inlineMarkdown.ts';

// The renderer's pipeline (remark-gfm, the stamping plugin, mdast-to-hast) into a
// small DOM stand-in, so edits can be simulated the way the browser leaves them.
const parse = source => fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
const text = value => ({ nodeType: 3, nodeName: '#text', textContent: value, childNodes: [] });
function element(name, attributes = {}, childNodes = []) {
  const node = { nodeType: 1, nodeName: name.toUpperCase(), attributes, childNodes, getAttribute: key => attributes[key] ?? null };
  Object.defineProperty(node, 'textContent', { get: () => node.childNodes.map(child => child.textContent).join('') });
  return node;
}
function dom(node) {
  if (node.type === 'text') return text(node.value);
  if (node.type !== 'element' && node.type !== 'root') return null;
  const attributes = Object.fromEntries(Object.entries(node.properties || {}).map(([key, value]) => [key.replace(/[A-Z]/g, char => '-' + char.toLowerCase()), Array.isArray(value) ? value.join(' ') : String(value)]));
  return element(node.tagName || 'root', attributes, node.children.map(dom).filter(Boolean));
}
function render(source) {
  const tree = parse(source);
  remarkSourceRanges()(tree);
  return dom(toHast(tree));
}
function blocks(root, found = []) {
  if (root.nodeType === 1 && root.getAttribute('data-md-block')) found.push(root);
  for (const child of root.childNodes) blocks(child, found);
  return found;
}
const textNodes = (root, found = []) => { for (const child of root.childNodes) child.nodeType === 3 ? found.push(child) : textNodes(child, found); return found; };
const find = (root, name) => { if (root.nodeName === name) return root; for (const child of root.childNodes) { const hit = child.nodeType === 1 && find(child, name); if (hit) return hit; } return null; };
// Edit the block whose text contains `marker`; returns the whole new file.
function edit(source, marker, change) {
  const block = blocks(render(source)).find(node => node.textContent.includes(marker));
  assert.ok(block, `no block contains ${marker}`);
  const snapshot = snapshotBlock(block);
  change(block);
  const result = blockSource(block, source, snapshot);
  return result ? source.slice(0, result.start) + result.text + source.slice(result.end) : source;
}
const replaceText = (from, to) => block => {
  const node = textNodes(block).find(candidate => candidate.textContent.includes(from));
  assert.ok(node, `no text node contains ${from}`);
  node.textContent = node.textContent.replace(from, to);
};
const blockText = (source, index) => toString(parse(source).children[index]);

const rich = `# Notes on *the ship* ##

The ship keeps its __large hat__ and _old_ belt. A long line that is wrapped
by hand at a hundred characters, with \\*stars\\* and &amp; entities, a [link](https://example.com/a "Title"),
a [reference][ref], <https://auto.example>, <kbd>Ctrl</kbd>, \`code\`, ![pic](media/pic.png) and a footnote[^1].
Hard break here\\
and here${'  '}
done.

- a tight *item*
  continued on a second line
  - nested item
- [ ] a task

1. loose

2. list

> quoted text
lazy line

| Name | State |
| :--- | ---: |
| Theme \\| one | **Ready** |

Setext title
------------

[ref]: https://example.com/ref
[^1]: The note.
`;

test('An untouched block is never rewritten', () => {
  const root = render(rich);
  const all = blocks(root);
  assert.ok(all.length >= 12, `expected the editable blocks, got ${all.length}`);
  for (const block of all) assert.equal(blockSource(block, rich, snapshotBlock(block)), null, block.textContent);
});

test('Stamps: tight list paragraphs become spans, locked atoms and pictures-only paragraphs', () => {
  const root = render('- one\n- two\n\n![only](a.png)\n\nx <b>y</b>\n');
  const spans = blocks(root).filter(node => node.nodeName === 'SPAN');
  assert.deepEqual(spans.map(node => node.textContent), ['one', 'two']);
  assert.equal(blocks(root).some(node => node.textContent === ''), false, 'a picture-only paragraph is not editable');
  const html = blocks(root).at(-1).childNodes.filter(node => node.nodeType === 1);
  assert.ok(html.every(node => node.getAttribute('data-md-lock') === 'true'));
});

test('A typo fix in a hard-wrapped paragraph changes only its own line', () => {
  const after = edit(rich, 'A long line', replaceText('hundred', 'hundred and twenty'));
  const before = rich.split('\n'), now = after.split('\n');
  assert.equal(now.length, before.length);
  assert.deepEqual(now.map((line, index) => line === before[index] ? null : line).filter(Boolean), ['by hand at a hundred and twenty characters, with \\*stars\\* and &amp; entities, a [link](https://example.com/a "Title"),']);
});

test('Edits next to escapes, entities and soft breaks keep them', () => {
  const after = edit(rich, 'A long line', replaceText(' entities', ' more entities'));
  assert.match(after, /with \\\*stars\\\* and &amp; more entities, a \[link\]\(https:\/\/example\.com\/a "Title"\),\na \[reference\]\[ref\]/);
});

test('Formatting keeps its original markers; new formatting uses ** and *', () => {
  let after = edit(rich, 'large hat', replaceText('large hat', 'larger hat'));
  assert.match(after, /__larger hat__ and _old_ belt/);
  after = edit(rich, 'large hat', block => {
    const node = textNodes(block).find(candidate => candidate.textContent.startsWith('The ship keeps'));
    node.textContent = 'The ';
    block.childNodes.splice(block.childNodes.indexOf(node) + 1, 0, element('b', {}, [text('ship ')]), text('keeps its '));
  });
  assert.match(after, /^The \*\*ship\*\* keeps its __large hat__/m);
  after = edit(rich, 'large hat', block => {
    const strong = find(block, 'STRONG');
    block.childNodes.splice(block.childNodes.indexOf(strong), 1, ...strong.childNodes);
  });
  assert.match(after, /^The ship keeps its large hat and _old_ belt\./m, 'removing bold removes its markers');
});

test('Links keep their destination and title; a changed address is written', () => {
  let after = edit(rich, 'A long line', replaceText('link', 'better link'));
  assert.match(after, /a \[better link\]\(https:\/\/example\.com\/a "Title"\),/);
  after = edit(rich, 'A long line', block => { find(block, 'A').attributes.href = 'docs/new page.md'; });
  assert.match(after, /a \[link\]\(<docs\/new page\.md>\),/);
  after = edit(rich, 'A long line', replaceText('reference', 'ref text'));
  assert.match(after, /a \[ref text\]\[ref\],/);
});

test('Pictures, raw HTML and footnotes are kept unless deleted', () => {
  const after = edit(rich, 'A long line', block => {
    const picture = find(block, 'IMG');
    block.childNodes.splice(block.childNodes.indexOf(picture), 1);
    replaceText('Hard break', 'Hard  break')(block);
  });
  assert.match(after, /<kbd>Ctrl<\/kbd>, `code`,  and a footnote\[\^1\]\./);
  assert.match(after, /Hard {2}break here\\\nand here {2}\ndone\./, 'existing hard breaks stay as written');
});

test('Line breaks added in a list item continue its indentation', () => {
  const after = edit(rich, 'a tight', block => { block.childNodes.push(element('br'), text('third line')); });
  assert.match(after, /- a tight \*item\*\n {2}continued on a second line\\\n {2}third line\n {2}- nested item/);
  const item = parse(after).children[2].children[0].children[0];
  assert.deepEqual(item.children.map(node => node.type), ['text', 'emphasis', 'text', 'break', 'text'], 'one paragraph with a hard break');
});

test('Typed Markdown characters stay text', () => {
  const typed = '# not a heading * star _under_ snake_case [x](y) <div> &copy; ~tilde~ back\\slash `tick`';
  const after = edit('Plain words.\n', 'Plain', block => { block.childNodes = [text(typed)]; });
  assert.equal(blockText(after, 0), typed);
  assert.match(after, /snake_case/, 'underscores inside words are left alone');
  assert.equal(blockText(edit('Plain words.\n', 'Plain', block => { block.childNodes = [text('1. not a list')]; }), 0), '1. not a list');
  assert.equal(blockText(edit('- item\n', 'item', block => { block.childNodes = [text('- not nested')]; }), 0), '- not nested');
});

test('Headings, table cells and inline code', () => {
  let after = edit(rich, 'the ship', replaceText('Notes on ', 'More notes on '));
  assert.match(after, /^# More notes on \*the ship\* ##$/m);
  after = edit(rich, 'Theme', replaceText(' one', ' one | two'));
  assert.match(after, /^\| Theme \\\| one \\\| two \| \*\*Ready\*\* \|$/m);
  after = edit(rich, 'A long line', block => { textNodes(find(block, 'CODE'))[0].textContent = 'a`b'; });
  assert.match(after, /``a`b``/);
  after = edit(rich, 'Setext', replaceText('Setext title', 'Setext heading'));
  assert.match(after, /^Setext heading\n-{12}$/m);
});

test('Quotes keep their markers on following lines', () => {
  const after = edit('> first line\n> second line\n', 'first', block => { textNodes(block)[0].textContent = 'first line\nsecond line edited'; });
  assert.equal(after, '> first line\n> second line edited\n');
});

test('A loose task item and Windows line endings', () => {
  let after = edit('- [ ] one\n\n- [x] two [x]\n', 'two', replaceText('two', 'three'));
  assert.equal(after, '- [ ] one\n\n- [x] three [x]\n');
  const source = 'First line\r\nsecond line\r\n\r\nNext\r\n';
  after = edit(source, 'First', block => { textNodes(block)[0].textContent = 'First line\nsecond line'; block.childNodes.push(element('br'), text('third')); });
  assert.equal(after, 'First line\r\nsecond line\\\r\nthird\r\n\r\nNext\r\n');
});

test('Browser whitespace: non-breaking spaces and a soft break turned into a space', () => {
  const source = 'one two\nthree four\n';
  let after = edit(source, 'one', block => { textNodes(block)[0].textContent = 'one two\u00a0x three four'; });
  assert.equal(after, 'one two\nx three four\n', 'the line break survives');
  after = edit(source, 'one', block => { textNodes(block)[0].textContent = 'one twothree four'; });
  assert.equal(after, 'one twothree four\n');
  after = edit('- a\n- b\n', 'a', block => { textNodes(block)[0].textContent = 'a\n- c'; });
  assert.equal(after, '- a - c\n- b\n', 'a line ending typed into text shows as a space, so it is written as one');
  after = edit('- a\n- b\n', 'a', block => { block.childNodes.push(element('br'), text('- c')); });
  assert.equal(after, '- a\\\n  \\- c\n- b\n', 'text placed at a line start is escaped');
});

test('Emptied formatting and trailing breaks disappear', () => {
  let after = edit('Some **bold** text.\n', 'Some', block => { textNodes(find(block, 'STRONG'))[0].textContent = ''; });
  assert.equal(after, 'Some  text.\n');
  after = edit('Some text.\n', 'Some', block => { block.childNodes.push(element('br'), element('br')); });
  assert.equal(after, 'Some text.\n');
  after = edit('Some text.\n', 'Some', block => { block.childNodes.splice(0, 1, element('b', {}, [text(' Some ')]), text('text.')); });
  assert.equal(after, '**Some** text.\n');
});
