# Inline editing

In the desktop Workspace you can change text where you read it, with its
formatting and pictures still on screen, without switching to a source editor.

## Markdown

Open a Markdown file from Files, or a Markdown tab of a card, in **Preview**.
Click a paragraph, heading, list item or table cell and type. Ctrl+B, Ctrl+I,
Ctrl+E (code) and Ctrl+K (link) format the text, also from the toolbar above it.
**Enter** or a click elsewhere saves, Shift+Enter starts a new line, **Esc**
cancels and **Undo edit** takes back the last change. Only the edited text
changes in the file; line wrapping, list markers and other syntax stay as
written. Use **Edit** for blocks, rows and pictures.

## Pages built from fragments

An HTML tab built from source fragments, such as a project wiki, can be edited
the same way when its builder marks the text it copies from them. The change
goes into the fragment and into the built page at once, so the page shows it
without a rebuild, and the next build makes the same page. **Undo edit** sits
at the bottom of the tab. Text the builder generates has no mark and stays as
it is. If a fragment changed after the last build, its page asks for a rebuild
before it can be edited.

Names and titles the builder marks, such as a page's big heading, its entry in
the menu or the name of something listed in a data file, are edited as plain
text. One click on a heading starts; a menu entry or another name inside a link
or a button opens with one click and is renamed with a **double click**. The
hint above the name says how many places on the page show it, and all of them
change together; the status line repeats the count with **Undo edit**. A name
stays one line and cannot hold `<` or `>`; in a Markdown file it also cannot
hold `` ` * [ ] { } | \ ~ ``, which would change how it shows, and in a page's
first-line comment it cannot hold `;` or `--`. Hover texts, search and the
order of lists follow at the next build.

Descriptions a builder renders from Markdown, such as a skill's summary, an
item's effect or a paragraph of a character sheet, edit like paragraphs:
click, type, and use the toolbar or Ctrl+B, Ctrl+I and Ctrl+E for bold, italic
and code. The change is written back into its file as Markdown, keeping its
line breaks. A link inside it, to another entry or on a name the builder links
by itself, stays whole: it can be deleted, not changed. Where the page shows
the same description again (a table, a card), it changes too. Links cannot be
added or re-pointed here, and the text cannot hold `` ` * [ ] | ~ ``, which the
file would read as Markdown.

## For page builders

Put `data-source="path/from/the/workspace"` on an element around a page's
content, naming its fragment, and `data-edit="START-END"` on each element whose
content the builder copied from that fragment unchanged: the byte range of the
content in the fragment file. Mark only elements that hold text and inline
markup (no blocks or comments). Attribute values may differ between the
fragment and the page, such as a path the builder fills in; text may not. A
builder that rewrites its pages can leave a marker in each element before the
rewriting and turn it into `data-edit` afterwards.

A name or title read from a file as plain text gets `data-edit-as="text"`: the
range then holds the text exactly as the page shows it (escaped in the page),
on one line, in a Markdown file or inside a comment of an HTML file (such as a
fragment's first line). Such a mark may carry its own `data-source`, so a name
from a data file can sit in any section. Give it `data-name="KEY"` and put the
same `data-name` on every element that shows only that name (links, chips,
cards, a span inside a longer label): a rename replaces the text of all of
them. `data-title-name="KEY"` on an element says its `title` attribute is that
name (a menu entry's tooltip). Mark a name only where the page shows the text
as written; a name with Markdown in it is better left unmarked.

A field of inline Markdown (the value of a `- key: value` line, say) gets
`data-edit-as="md"`, with its own `data-source` (a `.md` file) and a
`data-name` its copies share. The range may run over several lines; a line
break and the spaces around it read as one space. The service matches the
range's Markdown with the element's content token for token: `` `code` ``,
`**strong**`, `*em*`, `[text](target)` as an `<a>`, and `[[…]]` as one whole
element the builder makes; all other text escaped (`&`, `<`, `>`). A builder
that links words by itself (a name wherever it is written) may show them as an
`<a>` holding only those words: the service keeps it whole and writes back the
words. Mark a field only when that match holds (a builder can port these rules
from `desktop/service/page-edit.mjs` to check it), and put the key only on
copies whose content is exactly the same.

## Safety

The editing layer is part of the desktop report prelude. It stays inactive
until the app switches it on, talks only to the app's own origin, and starts
an edit only from a person's own click. The service runs nothing. It edits only
HTML files inside the Workspace that the page itself names (and, for names and
fields, Markdown files), never an agent's instruction file (`AGENTS.md`,
`CLAUDE.md`, `SKILL.md` and the like) or anything in a dot folder; it checks
that the source and every place the page shows the text still match, and
accepts only text, bold, italic, code, strikethrough, line breaks and links
(not script addresses), for a name one line of plain text, and for a field
text, bold, italic and code around whole words, written back as Markdown that
reads as the page shows it. If either file changed on disk, nothing is
written. Each save keeps the previous source file in
`.mrmak/page-edit-backups/`.
