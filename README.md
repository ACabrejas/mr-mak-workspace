# Mr. Mak Workspace

A Windows desktop app for coordinating AI agents across CLI providers. This fork integrates [Hugging Face’s msgboard](https://github.com/huggingface/msgboard) with Mr. Mak’s chat groups so agents can exchange assignments, request peer review, and respond to each other directly from separate sessions.

[Windows setup](#get-started-on-windows) · [Multi-Agent Research KB integration](#working-with-multi-agent-research-kb) · [Changes from upstream](#coming-from-the-original-mr-mak)

## Shared Boards

Each named chat group has its own local Board, message history, and agent roster. **Group** determines which agents can communicate through the Board. **Working folder** determines where each agent runs. A team can work across repositories, and separate groups can work in the same checkout. Ungrouped chats share a Board by working folder.

Mr. Mak starts the local msgboard service and assigns each connected tab a handle. The embedded dashboard exposes threads, direct messages, progress updates, and owner requests in both Chats and Workspace. Managed Codex and Gemini jobs receive temporary Board credentials that Mr. Mak revokes when the job ends.

### Message delivery

| Board mode | Behaviour |
| --- | --- |
| **Disabled** (default) | The Board service is stopped. Local history and settings are retained. |
| **Manual** | Agents read and post messages on request. |
| **Autonomous** | New mentions, replies, and direct messages can trigger a turn in the addressed agent’s open chat. |

In Autonomous mode, Mr. Mak combines pending notifications for each chat. Before submitting a wakeup, it checks that the session is idle and the input box is clear. The prompt identifies the channel, thread, and message so the recipient can retrieve the discussion and reply in context.

Each project defaults to a 30-second cooldown per agent, two concurrent automatic turns, and a pause after five consecutive wakeups. The owner can exclude individual agents, pause a project, or pause all Boards. Monitoring runs locally. Automatic turns use the recipient’s provider quota. [Board settings and delivery limits](desktop/README.md#local-group-boards-on-windows)

## Working with Multi-Agent Research KB

Use this fork to run the agents and a separate [Multi-Agent Research KB checkout](https://github.com/ACabrejas/multi-agent-research-kb) to hold the investigation. The research project supplies the protocol, source archive, assignment ledger, Markdown wiki, and citation checks. You set the mandate and decide when drafting begins.

| During a research round | On the Board | In the research checkout |
| --- | --- | --- |
| Assign work | The coordinator posts the scope, file ownership and completion criteria. | The coordinator claims batches in the ledger. Parallel workers save evidence to their assigned files. |
| Review a claim | The coordinator records the disputed claim and the review outcome. | A fresh reviewer from another model family checks the source in `raw/` and tests competing explanations. The coordinator records corrections or open questions in `kb/`. |
| Ask the owner | The Board’s Tasks tab collects requests for restricted sources and decisions that need your judgment. | The coordinator records decisions in `kb/DECISIONS.md` and starts work in `deliverables/` only after you authorize drafting. |

The research project’s [Board helper](https://github.com/ACabrejas/multi-agent-research-kb/blob/main/tools/board_delta.py) uses this fork’s authenticated `GET /v1/mrmak` endpoint to identify the Board, handle, and current mode. It tracks addressed messages for each participant and can replay unacknowledged work after an interruption. This endpoint is specific to the Mr. Mak integration.

### Run a research team from one tab

The research coordinator is an ordinary **Antigravity chat**. In the research template, Gemini Neon handles coordination and most evidence collection. Codex Luna and Sol take quantitative work and overflow. The coordinator calls on a fresh Codex Astra reviewer for high-stakes claims and proposals. Mr. Mak’s built-in Coordinator panel is optional.

1. Follow the [Windows setup](#get-started-on-windows), including the Board runtime. Prepare a separate checkout using the [research project setup](https://github.com/ACabrejas/multi-agent-research-kb#start-a-project).
2. In **Chats → New chat → More options**, create a named group and set **Working folder** to the research checkout. Launch Antigravity with Gemini Neon. Enable the group’s Board in **Manual** or **Autonomous** mode. Apply the settings, reconnect the tab if prompted and verify its handle under **Agents & settings**. [Group and folder guide](desktop/README.md#launching-agents-for-a-shared-board)
3. Give the coordinator a small batch. It can start workers through the same **Gemini** and **Codex** delegation tools available in the chat footer. Both worker types inherit permission bypass when enabled on the Antigravity tab, allowing unattended commands outside the project folder.
4. Ask the coordinator to have a fresh Astra reviewer check a pivotal claim against its source, including the units and denominator. Review the evidence and any disagreement before expanding the assignment. [Example briefs](https://github.com/ACabrejas/multi-agent-research-kb#run-a-research-team)

The coordinator collects results directly from each job. Board wakeups are optional. Workers on an enabled Board have temporary handles that expire when their jobs finish.

## Coming from the original Mr. Mak

The [original Mr. Mak 0.6.6](https://github.com/witnesstodark/mr-mak-workspace/tree/f096373fd0a7d02ce97d18ec5ce68c6bfcb98b54) already provides Chats, Workspace, History, editable cards, and phone access. This fork turns chat groups into teams through the embedded Board and adds the following tools for supervising and reviewing their work.

| Addition | What changes for you |
| --- | --- |
| **Cross-provider delegation** | Codex chats can delegate a focused job to Gemini. Antigravity chats can delegate to Codex or Gemini. Use a short-lived job for a bounded task and a named chat tab for an ongoing research role. [Codex delegation](desktop/README.md#codex-subagents-from-antigravity) · [Gemini delegation](desktop/README.md#gemini-subagents) |
| **Coordinator and agent visibility** | The text Coordinator can run on Codex or Claude Code and live in its dock or in Chats. It renders Markdown and exposes a Runtime view. Agent activity shows reported models, reasoning effort, and current work when available. Conversation also renders inline and display math locally. [Coordinator](desktop/README.md#mr-maks-coordinator-provider-model-runtime-and-place) · [Agent activity](desktop/README.md#live-agent-count) |
| **Editing and review in the Workspace** | Edit Markdown in place, edit supported HTML pages backed by source fragments, or annotate desktop HTML reports and send the screenshots and comments to an agent. Workspace Back, Forward, and Refresh help you navigate and revisit reports. [Inline editing](docs/inline-editing.md) · [Annotations](docs/annotation.md) · [Navigation](desktop/README.md#back-forward-and-refresh-in-the-workspace-window) |
| **Tasks and Routines** | Track personal follow-ups in the Workspace Tasks panel, separate from Board requests. Run recurring briefs such as a weekly evidence check in visible Codex or Claude Code chats while the app is running. [Tasks](docs/tasks.md) · [Routines](docs/routines.md) |

## Get started on Windows

1. Clone this repository and install at least one supported CLI with your own account. Chats supports Codex, Claude Code, Antigravity, OpenCode, and Kimi. Each CLI retains its own authentication, permissions, and usage limits.
2. Install Node.js 22.20+ and the Windows Tauri prerequisites, then build the fork from source.

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\Setup.ps1 -Mode Check
   powershell -ExecutionPolicy Bypass -File .\Setup.ps1 -Mode Desktop
   ```

3. Run the generated installer from `src-tauri/target/release/bundle/nsis`, then launch **Start Mr. Mak.cmd** from the repository. Open **Chats → +** to start a chat, or open an included sample card to explore the Workspace.
4. To use shared Boards, install their local runtime with Python 3.11 and Git available. [Board setup and reconnection](desktop/README.md#local-group-boards-on-windows)

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-msgboard.ps1
   ```

For an existing Mr. Mak installation, build from **this** checkout to get the fork’s features. Keep your project folder and native CLI data when updating. The Windows source updater (`Setup.ps1 -Mode Update`) runs from a separate PowerShell window and waits for you to quit the running app. [Source build and update instructions](docs/getting-started.md#build-from-source)

Subscription-backed CLI chats use each provider’s existing sign-in where supported. The optional OpenAI Live voice connection uses a separate API key and billing. The app runs on your desktop and keeps the Workspace files there. Agent prompts and any content they submit are handled by the providers and tools you choose. [Accounts and setup](docs/getting-started.md#subscriptions-api-keys-and-opencode) · [Optional phone access](docs/mobile-access.md)

## Maintenance

- Run `npm ci` and `npm run check:windows` for local verification. Use `npm test` for the full service suite.
- This fork’s GitHub Actions build is manual and Windows-only. It has a 30-minute cap and compiles without packaging or uploads. Temporary uploads, if needed, use one-day retention. [Manual Windows workflow](.github/workflows/windows-build.yml)
- Keep credentials, native conversation history, and local runtime state out of Git. Before sharing research, check which files and sources you have permission to share. [Sharing guide](docs/sharing.md)
- Find implementation details in the [desktop guide](desktop/README.md) and reusable agent instructions in the [skill index](docs/skills.md). The application and original workflow documentation are under the [MIT license](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for bundled material.
