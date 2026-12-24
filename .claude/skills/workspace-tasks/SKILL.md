---
name: workspace-tasks
description: Add, find, update and file the owner's Workspace tasks (Markdown files in tasks/) with the tasks command, including duplicate checks for tasks created from email or by routines.
---

# Workspace tasks

Read [the guide](../../../docs/tasks.md). Each task is one Markdown file in
`tasks/`, with its fields in front matter and notes below. The folder is
local and ignored by Git. The Workspace's Tasks panel shows every change at
once, and the app does not need to be open.

Use the command, not hand-written files. It validates fields, keeps one
canonical format and refuses unknown projects:

```
node scripts/tasks.mjs projects --json        # cards a task can belong to, with area and matchHints
node scripts/tasks.mjs settings               # areas, categories, people, default assignee
node scripts/tasks.mjs find --from <sender> --subject <subject> [--message-id <id>] [--reference <code>] --json
node scripts/tasks.mjs add --json <file>      # {title, project, area, ..., source: {...}, body}
node scripts/tasks.mjs update <id> --status done
node scripts/tasks.mjs update <id> --follow-up <message id> --append "🔁 Follow-ups" --text-file <file>
node scripts/tasks.mjs list [--status open|done|all] [--project <id>|none] [--review]
```

From another working folder, call the script by its full path in this
repository. Write JSON and longer Markdown to a temporary file and pass its
path; do not put Markdown with quotes or line breaks on the command line.

## Fields

`title` is a clear action ("Pay the health insurance invoice"). `status` is
todo, doing, done or dismissed. `project` is a Workspace card id from
`projects`, or none. `area`, `assignee` and `categories` come from
`settings`; the default assignee is filled in when omitted. `urgency` and
`importance` are high, medium or low. `due` is a date (YYYY-MM-DD).
`needsReview: true` marks a task filed without a sure project. `type` is
manual, email or agent. `source` holds an email's `from`, `account`,
`subject`, `received`, `messageId`, `link` and `followUps`.

## Rules

- Never invent a project. Set `project` only when a card's `matchHints`
  (keywords, sender domains) or its title clearly match; otherwise leave it
  empty and set `needsReview`.
- Before adding a task from an email or a routine, run `find`. A result with
  `same email` is already filed: skip it. `same sender` alone lists every task
  from that address; read the title to judge, since a reminder may come in
  another language. An open match about the same action is updated instead:
  add the follow-up, extend its notes, tighten `due`, raise urgency for a
  final notice, and leave its status alone. A dismissed match means the owner
  chose to ignore it: skip. A done match gets a new task only for a new
  occurrence (period, invoice number or amount).
- Notes use `## ▶️ Action` (the call to action, amount, reference, due
  date), `## 📎 Attachments` (file names; local paths as inline code, not
  `file://` links) and `## ✉️ Source` (a webmail fallback link).
- Task notes may hold bank references and family details. Do not copy them
  into cards, commits or chats unless the owner asks.
