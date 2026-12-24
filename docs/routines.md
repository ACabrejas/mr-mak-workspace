# Routines

A routine is a set of agent instructions that runs on a schedule. At its time,
Mr. Mak opens a normal chat in the **Routines** tab group and gives it the
instructions, so you can watch the run, answer it, and find it later in History.
The **Routines** button on the right-hand rail lists them.

Routines run while Mr. Mak is running, as the Claude app's scheduled tasks need
the computer awake. A run missed while Mr. Mak was closed or the computer slept
starts once when it is back, if it is less than a day late; older misses are only
noted. Turn **Catch up** off for a routine that only makes sense on time.

## In the panel

- **+** makes a routine. It is on from the start, and runs by hand until you
  choose a schedule.
- Each routine shows its schedule, its next run and its last run: Working,
  Waiting for you, Finished, Ended, Chat closed or Missed. **Open chat** shows it.
- **Run now** starts a run at once. A routine whose last run is still working is
  not started twice.
- Click a routine to change its name, schedule (by hand, hourly, daily, weekdays,
  weekly or a cron line), agent (Claude Code or Codex), effort, working folder
  and catch-up. **Edit** next to Instructions opens the file in the preview.

## Permissions

A run uses the agent's normal permission flow by default. Nobody is there to
answer a prompt at 09:30, so allow the routine's commands in its working folder,
for Claude in that folder's `.claude/settings.local.json`:

```json
{
  "permissions": {
    "allow": [
      "Bash(python3 sensors.py --all)",
      "Bash(node C:/Workspace/scripts/tasks.mjs *)",
      "Edit(./reports/**)",
      "mcp__weather__forecast"
    ]
  }
}
```

Claude reads a shared `.claude/settings.json` only in a folder you have trusted
(run `claude` there once and accept); the local file counts either way. Allow
exact commands where you can: a rule like `Bash(python3 -c *)` would let a run
do anything. To check the list, run `claude -p` in the folder with a request
that uses each command: it refuses what is not allowed instead of waiting.

**Bypass permissions** lets the agent run every command without asking. You
choose it in the panel, for the routine file as it is then. A change you make in
the panel keeps it; a change to the file from anywhere else, by an agent or an
editor, returns the routine to normal permissions until you choose bypass again.
Turning a routine on is also a panel choice: a routine file that an agent writes
waits, off, until you have read it and turned it on.

## The routine file

Routines are Markdown files in `routines/`, ignored by Git like tasks:

```markdown
---
name: Plant watering
description: Check the plant sensors
schedule: weekly
days: [mon, thu]
time: "09:30"
agent: claude
effort: medium
folder: C:\Work\garden
---

STEP 1. Read the sensors: run python3 sensors.py --all ...
```

`schedule` is `manual`, `hourly` (with `minute`), `daily`, `weekdays`,
`weekly` (with `days: [mon, thu]`) or `cron` (with `cron: "0 7 * * 1-5"`).
`time` is local time. `folder` is the working folder, written without quotes;
without it, the run works in this Workspace. `catchUp: false` turns catch-up
off. The instructions below the front matter are what the agent reads: its first
message names the routine, the run and this file, and asks it to follow the file.

On/off, the bypass choice and the run history are kept in `.mrmak/routines.json`.
