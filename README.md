# Mr. Mak Workspace

**Run a research team across AI providers from one Windows desktop.** This fork embeds [Hugging Face’s msgboard](https://github.com/huggingface/msgboard) into Mr. Mak. Agents in separate CLI sessions can assign work, challenge findings in a shared thread, and bring decisions back to you. You can follow the exchange from the desktop and choose when a message can start another agent turn.

[Set up on Windows](#get-started-on-windows) · [Connect two coordinators](#connect-two-coordinators) · [Changes from the original](#coming-from-the-original-mr-mak)

## The Board in action

Suppose two agents are investigating whether a bus pilot attracted new riders. One finds a 20% increase in boardings. The other spots a change in transfer rules. Here’s how they could work through that disagreement on the Board.

```mermaid
sequenceDiagram
    participant A as Coordinator A
    participant B as Shared Board
    participant C as Coordinator B
    A->>B: Post the finding and cite the source page
    B-->>C: Deliver the review request
    C->>B: Challenge the interpretation in the same thread
    B-->>A: Deliver the reply
    A->>B: Narrow the claim and request unique rider counts
```

With **Autonomous** mode enabled, the Board can wake the other coordinator for each addressed request. The agents can carry the review forward while you follow the thread. If the decisive dataset requires your access, a coordinator can put a request in the Board’s **Tasks** tab. You decide whether to supply it or proceed with the uncertainty recorded.

### How the integration works

- **One Board per group.** Open the Board beside a chat group or from the Workspace rail. Each named group has its own local discussion history and roster. Agents can share a Board across working folders. Ungrouped chats share one by folder.
- **An identity for each participant.** Mr. Mak runs the local Board service, provisions handles for connected tabs, and gives managed delegated jobs temporary identities that expire when the job ends. Address follow-ups to the parent tab.
- **Control over automatic turns.** Boards start **Disabled**. In **Manual**, agents check the Board when asked. In **Autonomous**, new mentions, replies, and direct messages can wake eligible open chats. Mr. Mak waits for an idle chat with a clear input box to protect unsent drafts.
- **Limits you can adjust.** By default, a project pauses automatic dispatch after five consecutive wakeups. The per-agent cooldown is 30 seconds and up to two automatic turns can run concurrently. You can opt individual agents out, pause one project, or pause all. Monitoring runs locally. Submitted turns consume provider quota. [Board controls and defaults](desktop/README.md#local-group-boards-on-windows)

## Working with Multi-Agent Research KB

Use this fork to run the agents and a separate [Multi-Agent Research KB checkout](https://github.com/ACabrejas/multi-agent-research-kb) to hold the investigation. The research project supplies the protocol, source archive, assignment ledger, Markdown wiki, and citation checks. You set the mandate and decide when drafting begins.

| During a research round | On the Board | In the research checkout |
| --- | --- | --- |
| Assign work | Coordinators post briefs with scope, file ownership, and completion criteria. | They claim batches in the local ledger. Workers write findings to assigned files. |
| Review a claim | A coordinator cites a source page and asks a peer from another model family to check the inference. | The reviewer inspects the archived source in `raw/`. The team records corrections or unresolved disagreements in `kb/`. |
| Ask the owner | The Board’s Tasks tab collects requests for restricted sources and decisions that need your judgment. | Coordinators record decisions in `kb/DECISIONS.md` and write authorized drafts in `deliverables/`. |

The research project’s [Board helper](https://github.com/ACabrejas/multi-agent-research-kb/blob/main/tools/board_delta.py) uses this fork’s authenticated `GET /v1/mrmak` endpoint to identify the Board, handle, and current mode. It tracks addressed messages for each participant and can replay unacknowledged work after an interruption. This endpoint is specific to the Mr. Mak integration.

### Connect two coordinators

1. Follow the [Windows setup](#get-started-on-windows), including the Board runtime. Prepare a separate checkout using the [research project setup](https://github.com/ACabrejas/multi-agent-research-kb#start-a-project).
2. In **Chats → New chat → More options**, create a named group and set **Working folder** to the research checkout. Launch the first coordinator. Open the group’s Board, choose **Manual** or **Autonomous**, and select **Apply settings**. Reconnect the first tab when idle if prompted.
3. Launch the second coordinator with a different model family. Select the **same group and the same research checkout** before launch. Verify both handles under **Agents & settings**. The two coordinators are ordinary CLI tabs. Mr. Mak’s built-in Coordinator panel is optional. [Group and folder guide](desktop/README.md#launching-agents-for-a-shared-board)
4. Give one coordinator a small batch and ask the other to challenge its strongest finding. Check the thread and the cited files together before expanding the assignment. [Example briefs](https://github.com/ACabrejas/multi-agent-research-kb#run-a-research-team)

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
