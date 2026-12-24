---
name: workspace-routines
description: Write or revise a scheduled Workspace routine (routines/<id>.md) that Mr. Mak runs as a chat at its time, with its schedule, agent, working folder and self-contained instructions.
---

# Workspace routines

Read [the guide](../../../docs/routines.md). A routine is a Markdown file in
`routines/` (local, ignored by Git): its schedule and agent in front matter,
the instructions below. At its time Mr. Mak opens a chat in the Routines group
whose first message points at the file.

## Writing one

- Name it in plain English without double quotes; the file name is its id.
- `schedule`: manual, hourly (`minute`), daily, weekdays, weekly (`days`), or
  cron (`cron: "0 7 * * 1-5"`). `time` is local, quoted: `time: "07:00"`.
- `agent`: claude or codex. `folder`: the working folder, a full path
  written without quotes; leave it out to work in this Workspace.
- Write instructions that stand alone. The run starts with no conversation,
  nobody answers questions, and the date is the run date. Name every command,
  file and output, and say what to do when a step fails.
- A routine that files tasks uses `node <Workspace>/scripts/tasks.mjs` and
  the `workspace-tasks` skill, with the full path from another folder.

## What only the owner does

You cannot turn a routine on or give it bypass permissions; both are choices
in the Routines panel. A new file waits, off, until the owner has read it.
Editing a file outside the panel suspends its bypass until the owner allows it
again. Tell the owner what you wrote and that it needs turning on, and list
the commands to allow in the working folder's agent settings (for Claude,
`.claude/settings.local.json` `permissions.allow`; a shared `settings.json`
counts only in a folder trusted in Claude Code) so a run can finish unattended.
Check them with a read-only `claude -p` run in that folder, which refuses what
is not allowed instead of waiting.
