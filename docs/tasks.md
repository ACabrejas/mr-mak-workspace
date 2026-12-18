# Tasks

The **Tasks** button on the right-hand rail opens your to-do list, for any
project or none. Its number counts what needs you now: tasks overdue, due
today, or waiting for review. Each task is an ordinary Markdown file in
`tasks/`. That folder is ignored by Git, so amounts, references and family
details stay on this computer. Back it up separately if it matters.

## In the panel

- **Add a task…** creates a to-do. With a project filter selected, the
  task belongs to that project.
- The list groups open tasks: Needs review, Overdue, Today, Next 7 days, Later
  and No date. A red dot marks urgent or important tasks.
- The checkbox finishes a task. It stays in place, struck through, until you
  change the view, so you can undo a slip.
- **Show** switches between open, needs review, done, dismissed and all tasks.
  **Project** and **Person** narrow the list; the choice is remembered.
- Click a task to change its title, status, project, due date, urgency,
  importance, area, person and categories. Each change is saved at once.
  A task filed from email shows the sender and an **Open the email** link.
- **Edit** next to Notes opens the task file in the preview. Click text to edit
  it in place; the fields at the top of the file are hidden there and kept.

## The board and project cards

The board button in the panel's header opens every task in the Workspace area,
in To do, Doing and Done columns (Done shows the last two weeks; older ones on
request). Drag a card to another column to change its status; click it to open
it in the panel. Filters narrow it by project, area and person.

A project card has a **Tasks** tab, with its open count, once it has tasks or
declares an `area` or `matchHints`. The tab is the same board for that project
only, and a task added there belongs to it. On the home grid, the card shows how
many tasks are open.

## By voice and on the phone

Mr. Mak's voice coordinator lists, adds and updates tasks itself: "add a task to
call the plumber on Friday", "what is overdue?", "the dentist is done". It sees
titles, dates, status and projects, never a task's notes, which may hold bank
references.

A paired phone has a **Tasks** button. It lists open tasks and those finished in
the last week, adds a task by title, ticks tasks off, and opens a task's notes,
with their payment links. It can reschedule, dismiss and mark a task reviewed;
projects and the other fields are changed on the computer. An email's
**Open the email** link works on the computer only.

## Linking a task

Any page can link a task by its id, the file name without `.md`:

- Markdown: `[Pay the bill](task:2026-03-14-pay-the-electricity-bill)`
- HTML reports and wikis: `<a href="task:2026-03-14-pay-the-electricity-bill">Pay the bill</a>`

Clicking the link opens that task in the Tasks panel. A task can point back to
pages with its `links` field.

## Settings

`tasks/_settings.json` lists the choices in the panel:

```json
{
  "areas": ["Personal", "Work", "Home", "Family"],
  "categories": ["Bills", "Health", "Errands", "Admin"],
  "people": ["Your Name", "Another Person"],
  "defaultAssignee": "Your Name"
}
```

A Workspace card is a project. Its entry in `workspace/workspace.json` may
carry `"area"` and `"matchHints"` (keywords and sender domains), which agents
and routines use to file a task under it.

## For agents

Agents use `node scripts/tasks.mjs` (run it with `--help`) and the
`workspace-tasks` skill. The command adds, finds, updates and lists tasks
without the app, and its `find` checks for an existing task about the same
email, reference or reminder before a new one is added.

A task file looks like this:

```markdown
---
title: Pay the electricity bill
status: todo
project: home-move
urgency: high
due: 2026-03-20
type: email
source:
  from: "Utility <noreply@example.com>"
  messageId: "<abc@example.com>"
created: 2026-03-14T14:30:00+00:00
updated: 2026-03-14T14:30:00+00:00
---

## ▶️ Action
- [Pay online](https://example.com/pay) · USD 100.00
```

A file whose fields cannot be read appears in the panel as "Cannot be read" and
is never rewritten; open it from the panel to fix it.
