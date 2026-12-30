# Desktop architecture

The desktop app is a Tauri 2 shell around two webviews. It starts one local Node
service, binds it to loopback and gives each window the authenticated local URL.
Workspace renders the React UI and report files. Chats renders real PTYs through
xterm.js. The windows share sessions and settings but minimize independently.

| Path | Responsibility |
| --- | --- |
| `src/` | React Workspace, document previews, files, chat and voice UI |
| `desktop/service/` | HTTP/WebSocket service, PTYs, session history, tools, voice connection |
| `src-tauri/src/` | Cross-platform shell integration plus Windows taskbar identities, macOS login-shell PATH and key handling, native drag and optional system shortcut |
| `workspace/workspace.json` | Card registry |
| `workspace/_shared/` | Report CSS, image viewer and Help |
| `.mrmak/` | Local runtime state; ignored by Git |

`npm run desktop:build` runs `desktop/prepare.mjs`, builds the React frontend,
packages the service with a Node executable and production dependencies, then
builds the Tauri executable and platform installers. On Linux, use
`npm run desktop:build:appimage` for the distributable AppImage. The recipient
selects their own repository; its content is served from disk rather than baked
into the installer.

The service runs CLIs as the current user. Their available files and permissions
follow their launch options and native account settings. Permission bypass is
off by default. Do not expose the local service as a public web server.

The optional voice frontend uses OpenAI Live. Routine actions call local tools;
the Codex app-server coordinator handles broader orchestration with the user's
configured model. Larger execution tasks go to visible worker terminals. The
provider's native conversation ID is recorded when available for later resume.
Codex discovery checks both local and UTC date folders, keeps waiting through
delayed first prompts, and reads bounded metadata records larger than one small
buffer. Closing or resuming a tab can recover a missing ID from its exact Mr. Mak
origin marker. Shared working directories alone are not proof of ownership.

New Codex, Claude and Antigravity chats default to `xhigh`; explicit saved effort
choices are preserved. Settings and New chat offer a default reasoning-effort
picker for subsequent chats. Terminal URLs and OSC 8 links use xterm link handlers. New-window
requests from both app windows open HTTP(S) links in the system default browser
(the Windows shell association, `open` on macOS, `xdg-open` on Linux), while the
current app view stays open.

## Local group boards on Windows

Run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-msgboard.ps1`
with Python 3.11 and Git installed. This installs the pinned upstream revision and
Windows lock and attachment fixes under `.cache/msgboard/venv`. Reinstall with
the board service stopped. Database files and operator tokens live separately
under `.mrmak/msgboard/<uuid>`. Keep that directory private and back it up with
the application closed.

Click the index cards beside a group or open Board in the Workspace rail.
Choose a mode and select **Apply settings**. The tab visibility checkbox is
independent of automation. Ungrouped chats share a board by project folder.

The embedded dashboard follows the appearance of the window where you open
it. Change **Chat theme** or **Workspace theme** to update colours in place
without losing a draft. The default Board layout uses the bundled Inter font,
Workspace controls and accent colours. Alternative msgboard layouts keep their
own typography and accents. These overrides apply only to the embedded view.

- **Disabled** is the default for new projects. No board process, monitoring,
  agent credentials or prompts. Existing messages and settings stay on disk.
- **Manual** lets the owner and agents exchange messages on request.
  Agents receive no automatic prompts.
- **Autonomous** also monitors upstream addressed activity for mentions,
  replies and direct messages. Enabling this mode skips the manual backlog.
  Use **Agents & settings** to opt out individual tabs or set handles. Tasks
  belong to the human operator.

The first upgrade converts previously started boards to Manual and leaves unused
boards Disabled. It ignores pending wakeups from the old global queue.
Manual and Autonomous daemons start when enabled and at service launch, even
before chats reopen. Only open Autonomous chats can receive wakeups.
Global wakeups default to on. **Pause all** persists across restarts. Earlier
versions saved the initial pause and explicit pauses identically, so use
**Resume all** once if upgrading with a saved pause. Each autonomous project
has its own pause and consecutive wakeup limit (default 5, range 1 to 500).
The authenticated `GET /v1/mrmak` response includes a stable `boardId`. Scope
local activity cursors by this ID and handle because groups share a gateway.
Leave **Wakeup limit** blank for **Unlimited**. This removes only the automatic
cutoff. A paused or tripped project still requires an explicit resume.
The per-agent cooldown (30 seconds, 1 to 3600) and maximum concurrent automatic
turns (2, 1 to 20) still apply. The count and total measure submitted turns, not tokens. Each
submission can consume subscription quota. Monitoring itself calls no model.
A confirmed desktop turn or owner post resets only that project's untripped
count. After a trip use **Reset & resume** for that project. Pausing retains
queued notifications and leaves running turns alone. Leaving Autonomous drops
queued prompts. The service coalesces notifications and checks for a clean idle
editor before paste and again before Enter. An uncertain submission is never
retried automatically. It can hold a slot until completion, interruption or exit.

### Launching agents for a shared Board

**Group selects the Board. Working folder selects where the agent works.**
Agents in the same named group share one Board even across different folders.
Different named groups have separate Boards even if they use the same folder.
Without a group, each distinct working folder gets its own Board.

1. Confirm the intended group's Board is in **Manual** or **Autonomous** mode
   as authorized by the owner. For a new group, create the lead tab first,
   configure the Board, then reconnect the lead when idle.
2. For each additional agent, open **New chat → More options**. Select the
   existing **Group** and choose the **Working folder** for that assignment
   before launching. Leads using the Workspace session API should pass the
   same group name in `group` and the agent's absolute working path in `cwd`.
3. Open that Board's **Agents & settings**. Check each intended participant's
   handle and resolve any relaunch notice before sending assignments.

The Workspace Coordinator currently creates ungrouped chats. For a named
Board, use **New chat** or `POST /api/sessions` with `group` and `cwd`. If the
Coordinator already created a tab, assign its group and relaunch it when idle.

For example, these three tabs share one Board.

| Agent | Group | Working folder |
| --- | --- | --- |
| Lead | Policy Research | `C:\Research` |
| Reviewer | Policy Research | `C:\Research\Literature` |
| Writer | Policy Research | `C:\Research\Report` |

### Moving and reconnecting agents

Renaming a group preserves its board. Moving a tab switches group membership
without merging history. Disabling a board revokes access immediately. Relaunch
affected CLI tabs when idle after enabling a previously Disabled board or moving
groups. Existing processes cannot acquire new environment variables. Switching
Manual and Autonomous keeps credentials. Changing a handle creates a new board
identity. The original handle stays reserved.

Workspace injects MSGBOARD_INSTRUCTIONS into enabled CLI environments. On a
wakeup or explicit coordination request, check GET /v1/mrmak for the current
mode, handle and guidance. The launch-time mode or handle may have changed.
Managed Codex and Gemini workers also receive the guidance with their task.
Provider-internal children may share their parent's identity. Never print tokens.
Use the managed client from PowerShell in an enabled chat.

```powershell
& $env:MSGBOARD_PYTHON -I -c "from msgboard.client import Client; print(Client.from_env().me()['external_id'])"
```

The Python daemon uses loopback and exits when its parent pipe closes.
The desktop authenticates the native dashboard through a single-use ticket
on a separate origin. Remote mobile embedding is disabled. Programs under
the same Windows user still have filesystem access. Group separation controls
normal application routing and does not sandbox local programs.

Verify locally with `npm run check:windows`, `npm run desktop:prepare` and
`node desktop/service/test/board-ui.mjs`. The latter runs against isolated
data with a fake terminal boundary. It requires the managed runtime and
Antigravity command discovery.

## Projects and the Conversation view

### Codex subagents from Antigravity

In a running Antigravity chat, select **Codex** in the footer, choose a model and effort, enter the task and select **Start subagent**. Open **Codex** again to read results or cancel. Each job runs a fresh, ephemeral Codex CLI turn in the parent chat's working folder. It uses your Codex quota. By default, Codex runs with workspace-write permissions and can edit project files without prompting. **If the Antigravity tab has bypass enabled, Codex workers also bypass approvals and sandboxing.** They can execute commands outside the working folder. A task request cannot override the tab's setting. It receives the task you enter and can read project instructions. It has no parent chat history or permanent tab.

Antigravity can also run the helper in its terminal. These PowerShell examples assume you picked an exact `MODEL:EFFORT` from the first command. Replace `ID` with the job ID returned by start.

```powershell
& $env:MRMAK_CODEX_NODE $env:MRMAK_CODEX_CLI models
'Review the selected files and report findings.' | & $env:MRMAK_CODEX_NODE $env:MRMAK_CODEX_CLI start MODEL:EFFORT
& $env:MRMAK_CODEX_NODE $env:MRMAK_CODEX_CLI list
& $env:MRMAK_CODEX_NODE $env:MRMAK_CODEX_CLI wait ID
& $env:MRMAK_CODEX_NODE $env:MRMAK_CODEX_CLI cancel ID
```

Each Antigravity terminal runs its own embedded server and receives a grant for its own jobs. Keep grants private. Closing the dialog leaves tasks running. Closing the parent terminal stops them. The latest 20 finished jobs per chat stay in memory until the workspace exits. Cancellation leaves any edits in place. Review changes and assign separate files to concurrent workers. If a wait times out, use the same ID to check it again.

### Gemini subagents

Open a running Antigravity or Codex chat and select **Gemini** in the footer. Pick a direct Gemini model from the installed Antigravity CLI, describe a specific task and select **Start subagent**. Each worker gets the task and chat folder, uses your Antigravity quota and can change files. Give parallel workers separate files. A Gemini worker launched by Antigravity inherits bypass only when the parent tab has it enabled. This allows unattended commands, including outside the working folder. With bypass off, Antigravity can deny tool calls and the job will show as failed. Check for partial work before retrying. Gemini workers launched by Codex keep their existing headless permissions.

Use **Gemini** to read results or cancel a task. Closing the dialog keeps jobs running. Closing the parent terminal stops them. The last 20 finished tasks per chat are held in memory until Mr. Mak exits. Cancelling does not undo file changes.

Both providers can use the chat's scoped Gemini helper. Antigravity also has a separate Codex helper. Use the same helper for a job's entire lifetime. In PowerShell, run `& $env:MRMAK_GEMINI_NODE $env:MRMAK_GEMINI_CLI models`. Pipe the task into the same command with `start MODEL` in place of `models`. Use `list`, `wait ID` or `cancel ID` to manage tasks. Select the exact model ID including effort. Workers receive the task and, on enabled Boards, Board guidance and a temporary identity. They receive no delegation grants. Review the result and working tree before integrating edits.

### Live agent count

In Chats, click the green count beside a Codex or Claude chat to see who is working and each agent's latest step. The sidebar counts the main agent while it is working plus active subagents reported by that chat. Codex tracks direct children. The panel above the message box shows background work only. Background commands do not add to the sidebar count. The count disappears when no agents are working.

New chat lists recent projects from `recent-projects.mjs`: the Workspace, pinned
favorites, folders recorded in Claude Code's `.claude.json` (`CLAUDE_CONFIG_DIR`
is respected), Codex session metadata from the latest 60 day folders (`CODEX_HOME`
is respected) and the folders of earlier Mr. Mak chats. Only folder names are read
from those files. Worktrees, scratch folders, the Codex app's dated folders and
missing folders are skipped. Pins are saved in `settings.pinnedProjects`. A phone
may start a chat only in a listed folder. The voice coordinator uses the same list
through `list_projects`.

Claude, Codex, Antigravity and OpenCode chats can switch between Terminal and Conversation. Conversation
reads the same native transcript as the phone, sends a prompt through the PTY with
bracketed paste and Enter, and serves media through short-lived `/media/` grants
bound to one chat. A new chat opens in Terminal until it has a conversation, since
the CLI may first ask about folder trust or sign-in. The last chosen view becomes
the default for other chats.

`terminal-prompt.mjs` recognizes a numbered CLI menu with one selected option at
the bottom of the terminal screen. Conversation shows it as buttons. An answer
names the menu it saw; the service re-reads the screen, rejects a changed menu,
then sends arrow keys and Enter one key at a time. Local links in messages open a
Workspace preview, resolved against the chat folder. Desktop Read aloud uses the
same local voices as the phone.

## Fresh-chat handoff and project tabs

`settings.handoffAfter` (default 40, 0 turns it off) is the number of the user's
own messages after which a Claude or Codex chat offers a fresh chat. The count
comes from the native transcript. "Later" and "Not for this chat" are stored per
chat in the window's local storage. Accepting runs `handoff.mjs`: it sends a fixed
handoff request through the PTY, waits for the native turn completion, takes the
reply from its `# Handoff` heading and saves it in `inbox/handoffs/` (ignored by
Git). The new chat uses the same agent, folder, permission and effort settings and
receives one first-message argument naming that file. Claude also receives
`--add-dir` for the handoff folder. Nothing changes in the original chat.


**Group tabs by project** in the Chat header organises open tabs into named
groups by working folder. Existing project grouping and its saved order migrate
automatically to the 0.5.2 group model. Drag a group or use Alt+Left/Right on its
header to reorder it; right-click offers the native group controls.

Fullscreen Claude scrolls its own conversation. Terminal snapshots preserve
both mouse tracking and the requested SGR encoding, including saved screens,
so switching tabs or reconnecting does not disable its mouse wheel. Classic
Claude and Codex continue using local terminal scrollback.

## The model menu

The chat footer's "Opus · high" chip opens a menu with Claude Code's models
(from its model catalog cache, with the `opus`, `sonnet` and `haiku` aliases as
the fallback) and effort levels. `POST /api/sessions/:id/model` pastes
`/model <id>` or `/effort <level>`: with an argument the CLI opens no picker.
Mid-conversation Claude Code may ask "Switch model?" or "Change effort level?"
because the prompt cache is lost. That warning belongs to the switch the person
just chose, so the service confirms it once (`cacheWarning` in
`chat-models.mjs`), hides it from Conversation meanwhile and keeps waiting for
the result. A confirmation a PreModelSwitch hook asks for is left to the person.

A change counts only once Claude Code prints its success line ("Set model to",
"Set effort level to"). A refusal such as "Failed to validate model", "Kept
model as" (the switch was declined), or no confirmation within 8 seconds, keeps
the previous model or effort:
nothing is saved, `/effort` is not sent after an unconfirmed `/model`, and the
answer is `applied: false` with a `note` the menu shows. Confirmed parts are kept
on the chat (`--model`/`--effort` on resume) and per project in
`<state>/chat-models.json` for new chats there. Other CLIs change models only in
their own picker, which the menu opens in Terminal.

To show a `/model` or `/effort` typed in the terminal too, each Claude chat starts
with `--settings <state>/claude-status/<chat>.settings.json`, whose status line
runs `claude-statusline.mjs`. It saves only the live model and effort and prints
nothing. A status line in the person's user or project settings is left in place;
the footer then reads the transcript's model and the confirmed choice.

## Local microphone dictation

Desktop chats, the Mak composer and paired mobile chats support free local Whisper
dictation. Follow [setup and review behavior](../docs/mobile-access.md#voice-input).
The local engine is the default. Choose Free/Paid/Off in the top-right phone
button (**Phone settings**) or **Settings → Speech-to-text**. The choice is saved
and shared with paired phones. Paid providers require an API key on the computer.

## Workspace and Chat themes

Settings → Appearance offers independent **Workspace theme** and **Chat theme**
choices. Chat also has an Appearance button in its header. Thirteen named palettes
are available, alongside Dark, Light and System. **Codex / ChatGPT**,
**Antigravity** and **Claude Code** take visual inspiration from those tools;
they are not exact copies. The other five families each offer a light and dark option:

| Family | Light | Dark |
| --- | --- | --- |
| Nordic | Fjord | Polar Night |
| Forest | Botanical | Moss & Brass |
| Sandstone | Clay | Desert Night |
| Ocean | Sea Glass | Harbor |
| Plum | Orchid Paper | Velvet |

Existing family preferences select Fjord, Moss & Brass, Clay, Harbor and Velvet
respectively. Both approved variants are selectable by their family and name.

Selections are saved and synchronised across open windows. Workspace also themes
standard reports; custom artwork and games retain their colours. Chat themes apply
to Conversation and Terminal without restarting a CLI or losing a draft. Terminal
text has a minimum contrast ratio of 4.5; Original and Focus remain separate choices.

## Back, Forward and Refresh in the Workspace window

The breadcrumb of the desktop Workspace window starts with **Back**, **Forward**
and **Refresh**. Back and Forward walk the window's own history. A card, a tab
of a card and each page a report opens inside its frame (an article of a wiki)
are steps in it, in the order they were opened; the tab that is already open
adds none.

Refresh reads the Workspace registry again and shows the open page as it is on
disk now. An HTML page reloads inside its frame, so a rebuilt wiki stays on the
article being read: the app sends `mrmak:reload` to the page layer
(`report-chrome.mjs`), which checks that the page can still be read, answers
`mrmak:reloading` and reloads. A page that cannot be read any more (its grant
expired, the file is gone) answers `mrmak:reload-failed`, and a framed file
without the layer does not answer within 1.5 seconds; in both cases the report
is opened again in a new frame. Markdown, image, 3D and card tabs are opened
again; an unsaved draft is kept, as on any reopening. Refresh also retries a
page that could not be opened. `desktop/service/test/navigation-ui.mjs` checks
these paths.

## Mr. Mak's coordinator: provider, model, runtime and place

The coordinator runs on one of two programs, `settings.coordinatorProvider`.
Neither has a terminal: each is a CLI started without one, exchanging JSON
messages on its standard streams, on the person's own sign-in for that CLI.
One plan does not cover the other. The other CLIs are worker chats and cannot
run the coordinator. The voice frontend is a different provider again (OpenAI
Live, the `.env` key) and is named beside it, not chosen with it.

- **Codex** (the default): `codex app-server --stdio`, in `coordinator.mjs`.
  The Workspace tools are its dynamic tools; sandbox read-only, approvals
  never, shell tool and multi-agent off; the conversation is ephemeral.
- **Claude Code**: `claude -p` with `--input-format` and `--output-format
  stream-json`, in `coordinator-claude.mjs`. It is started with no built-in
  tool (`--tools ""`, `--restricted`), no settings, hooks, plugins, memory
  files or MCP servers of the person or the folder (`--setting-sources ""`,
  `--strict-mcp-config`, `--disable-slash-commands`), no prompt it could
  wait on (`--permission-prompts none`) and no saved history
  (`--no-session-persistence`), in a folder of its own under the state
  folder. Mr. Mak's instructions replace its system prompt. Its only tools
  are the Workspace tools, served over the same streams as an `sdk` MCP
  server (`mcp_message` control requests), so nothing listens on a port and
  no secret is involved. An image is sent as a picture up to 3.5 MB (PNG,
  JPEG, WebP, GIF); a larger one or another format is named, not shown.

`Coordinator` owns the requests, the tools, the record and the choice of
model for both; a provider is a "side" with the same few operations (start,
list models, send a request, interrupt, close). A request keeps the provider
it started with. After a change of provider the next request stops the other
process and starts a new conversation: the two do not share one, and each
request already carries the last requests and the recent voice conversation.

**The model line** of Mr. Mak's panel keeps three things apart, and
`Coordinator.status()` reports them so:

- the *saved choice*: `settings.coordinatorModel`, or null for "Codex default";
- what the *provider's default* resolves to, once it has said, with its
  source; never an assumed model. Codex: `config/read`, the model list's
  default, or the model a conversation started on. Claude Code: what
  `get_settings` reports as applied when its process starts;
- the model the conversation is *running* on, as the provider names it.
  Codex: `thread/start`, `thread/settings/updated`, `model/rerouted`.
  Claude Code: `get_settings`, `system/init` and each reply's `model`.

Each provider has its own saved model: `settings.coordinatorModel` (Codex) and
`settings.coordinatorClaudeModel` (Claude Code). An alias and the model it
resolves to are one model (`fable`, `claude-fable-5-2`).

**Choosing.** `POST /api/coordinator/provider` saves the provider if its CLI is
installed. The model list is the provider's own, for the signed-in account
(Codex `model/list`; Claude Code the `initialize` reply and `list_models`);
asking for it starts that provider's process. `POST /api/coordinator/model`
saves a model, for its provider only, when that list has it and it offers the
effort (medium or high; other efforts stay with worker chats). The choice
applies to the next request, in the same conversation: Codex takes `model` and
`effort` on `turn/start`, Claude Code `set_model` and `apply_flag_settings`.
A request that is running is left alone.

**Refusals.** If the provider answers that the model does not exist for the
account (Codex `modelNotFound`, Claude Code `model_not_found`), or will not
switch to it or start on it (Claude Code refuses `set_model` at once), and
nothing has been done yet, the same request runs once more on the model that was working (else the
Codex default). The refused choice stays saved and is shown as refused until
the person chooses again; it is not tried again by itself. A request that has
already used a tool is never run twice. Other failures are not blamed on the
model.

**Runtime tab.** The third tab is a read-only record kept by the service
(`Coordinator.note`, the last 300 entries, in memory): process and
conversation starts, requests, tool names with their outcome and time, model
changes, refusals and errors, plus the sandbox, approval and tool limits and
the context Codex reports. It never holds a message, a tool argument or an
answer. Codex's diagnostic output and warnings are counted, not kept: they can
name local files and accounts. It is not a terminal and says so.

**Place.** `settings.coordinatorPresentation` is `dock` (the separate panel)
or `chats`. With `chats`, the Chats window shows Mr. Mak as the first entry of
the chat list, before and outside every group, and opening it puts the panel
where chats open. There is one panel per window (`MakPanel`, mounted once by
`VoiceDock`); its element is moved between the two places, so the draft, a
request being sent and the voice connection carry over and nothing is sent
twice. The entry is not a tab of `ChatTabs`: it cannot be dragged, dropped on,
grouped, renamed, pinned or closed, and has no chat menu. The service refuses
its name (`COORDINATOR_ENTRY`) on every chat route. Choosing a chat shows the
chat; the close shortcut closes nothing while Mr. Mak is in view. The
Workspace window keeps the panel.

Checks: `desktop/service/test/coordinator-runtime.test.mjs`,
`coordinator-claude.test.mjs` and `coordinator-ui.mjs`, against the stand-ins
`test/fixtures/fake-codex-app-server.mjs` and `fake-claude-cli.mjs` (no account
or model is used). `node desktop/service/test-coordinator.mjs
--use-subscription` runs one small real request on Codex; add `--claude` for
Claude Code.

## Terminal appearance

Settings → Chats → Terminal appearance offers **Original CLI colors** (the default)
and **Mr. Mak Focus** (muted colors). Original preserves CLI diff colors for added
and removed lines. The choice is saved for all desktop chats and applies to open
terminals immediately without restarting sessions. Existing saved preferences
are retained. The same choice is available in each chat’s options menu.

## OpenCode terminals

The service detects installed OpenCode 1.x or 2.x and launches its real TUI.
OpenCode owns model choice, provider authentication and reasoning configuration.
The optional `--auto` flag keeps OpenCode's explicit permission denials intact.

`desktop/service/opencode/` contains dependency-free event observers for both
plugin APIs. A per-process inline configuration adds the matching observer while
preserving configured plugins, models and providers. No global config is edited.
OpenCode 2.x uses `--standalone` to isolate the server for each managed terminal.

Observers save only a native session ID, launch identity and activity/completion
metadata under `.mrmak/`. They do not save prompts or provider credentials.
Root-session identity is captured from an actual native event, not inferred from
a shared working directory. Resume passes `--session` with that recorded ID.
A launch-specific marker prevents stale events from changing a new terminal's
activity. Native CLI history must remain on disk for conversation restoration.

## Files: Git state, agent activity, diffs and size maps

The Files tab shows each file's Git state (`M`, `A`, `D`, `R`, `U`, `!`) with its
changed lines, a dot on folders holding changes, and the branch with ahead and
behind (`file-insights.mjs`, `git status --porcelain -z` and `git diff HEAD
--numstat`). Rows the selected chat's agent read glow purple and rows it wrote
orange, from Claude's Read/Edit/Write tools and the files Codex patches; the eye
button follows the agent, opening the folders down to each new file. A changed
file has a diff button; a folder has a size map (squarified, by bytes, with
changed entries outlined). Deep folders keep indenting in smaller steps past level
six, with a guide line per open folder.

All of this only reads. Git runs without a shell, with `--no-optional-locks`,
`core.fsmonitor=false`, `--no-ext-diff`, `--no-textconv`, every configured
filter driver blanked and `--ignore-submodules=dirty`, so a repository's own
config cannot run hooks or drivers, and nothing rewrites its index. A submodule
shows as changed only when its commit moves. Each
call has a 15 s limit; a diff is cut at 1 MB, an untracked file is shown only up
to 1 MB, and a size map stops at 40,000 files or 4 s and says it is partial.

## Checks

```powershell
npm ci
npm run lint
npm test
npm run test:template
npm run build
npm run desktop:test:ui
npm run test:preview
```

The same commands run in zsh or bash on macOS and Linux.

The root install also installs the locked `desktop/service` dependencies. If
you deliberately use `npm ci --ignore-scripts`, run
`npm --prefix desktop/service ci` before tests or the local service, and on
macOS also `node scripts/fix-pty-permissions.mjs`: npm can unpack node-pty's
`spawn-helper` without the execute bit, and terminals then fail with
`posix_spawnp failed`.

UI tests use an isolated repository and fake terminals. They run in the engine
of each platform's app: Edge (WebView2) must be available on Windows; on macOS
they use Playwright WebKit (WKWebView), so run `npx playwright install webkit`
once after `npm ci`, as the macOS CI job does. Set `MRMAK_TEST_BROWSER` to
`msedge`, `chrome`, `chromium` or `webkit` to override; `chromium` and `webkit`
need `npx playwright install <name>` first. Live voice and subscription smoke
checks are separate scripts with explicit opt-in flags; they are never part of
the default test command.

OpenCode has a separate no-account integration test against a local mock model:

```powershell
node desktop/service/test-opencode-native.mjs --binary C:\path\to\opencode.exe --tui
```

On macOS or Linux:

```sh
node desktop/service/test-opencode-native.mjs --binary "$(command -v opencode)" --tui
```

It isolates the CLI's home and data directories, verifies two separate native
histories, then closes and resumes a real terminal. Tested with OpenCode 1.18.3
and 2.0.21 on Windows. No paid model calls are made.

Windows x64, Linux and macOS are supported native targets. The macOS app is
ad-hoc signed (not notarised) and Apple Silicon only; build steps and limits are in
[docs/macos.md](../docs/macos.md).

Read aloud uses fixed, free local voices: Michael (US man) and Emma (UK woman).
Run `powershell -ExecutionPolicy Bypass -File scripts/setup-local-read-aloud.ps1`
on Windows once. On macOS, run `brew install python@3.12`, then
`python3.12 scripts/setup-local-voice.py read-aloud`; on Linux, use any
Python 3.10-3.12. See
[local voice setup](../docs/mobile-access.md#local-voice-setup-on-the-computer).
Models and the CPU Python environment stay under the ignored
`.cache/read-aloud` folder; no cloud speech key or paid account is needed.
Phone settings stores the voice choice. The mobile service lazily starts its
own voice worker and releases it after idle time; updating service files requires
a user-approved application restart.
