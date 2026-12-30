# Mr. Mak Workspace

**The Windows-first desktop app for orchestrating multi-agent research.**

This fork of Mr. Mak Workspace runs the agent team for [Multi-Agent Research KB](https://github.com/ACabrejas/multi-agent-research-kb). It gives the project owner a place to launch agents, supervise delegated work, and follow the discussion as two peer coordinators investigate the same question and challenge each other’s conclusions. [Original Mr. Mak Workspace](https://github.com/witnesstodark/mr-mak-workspace)

- **Chats** runs your installed agent CLIs in separate tabs with their own working folders and histories. The research coordinators are regular agent tabs, each using its own model family.
- **Board** is the shared discussion where the coordinators assign work, exchange challenges, and raise decisions for the owner. It runs locally on [Hugging Face’s msgboard](https://github.com/huggingface/msgboard).
- **Workspace** is an optional place to present and review the results as reports or editable Research cards. Register those cards in the Workspace repository’s `workspace/workspace.json`.

![The original desktop layout with Chats on the left and a sample project open in Workspace on the right](docs/assets/desktop-chats-workspace.png)

*Chats and Workspace shown with an upstream sample project.*

## How the two repositories work together

| Repository | What it provides |
| --- | --- |
| **Mr. Mak Workspace** | Runs signed-in CLI sessions and delegated jobs, gives agents Board identities, and handles optional automatic wakeups for addressed messages. |
| **Multi-Agent Research KB** | Defines the research protocol and agent roles. Its tools archive source material in `raw/`, track assigned batches, and check page references and quotations. Agents record their findings and decisions in the Markdown wiki under `kb/` and put approved drafts in `deliverables/`. |

The research repo’s Board helper calls this fork’s `/v1/mrmak` endpoint to read the current Board identity, agent handle, and mode. The coordinators use the Board for assignments and challenges. Temporary workers write to assigned files in the research checkout and report back to their coordinator. The source archive, wiki, and citation checks can also be used independently of the desktop app. [Research protocol](https://github.com/ACabrejas/multi-agent-research-kb/blob/main/WORKFLOW_SPEC.md) · [One-source walkthrough](https://github.com/ACabrejas/multi-agent-research-kb#try-one-source)

## Run a research team

1. **Prepare the two checkouts.** Build this fork and install its Board runtime using the Windows instructions below. Set up a separate research checkout and define the question, constraints, and expected output there. [Research project setup](https://github.com/ACabrejas/multi-agent-research-kb#start-a-project)
2. **Connect two peer coordinators.** Create the first agent tab and configure its named group’s Board. If you enabled the Board after launching the tab, reconnect it when idle. For the second tab, choose an agent from a different model family and select the same **Group** under **New chat → More options**. Set **Working folder** on both tabs to the same research checkout. Check both handles in **Agents & settings**. [Shared Board setup](desktop/README.md#launching-agents-for-a-shared-board)
3. **Run one small batch.** Have the coordinators agree on the evidence standard before delegating distinct assignments. Workers write findings with page references to their assigned files. One coordinator can synthesize the findings while the other traces the strongest claim back to the original source and tests an alternative explanation.
4. **Review before drafting.** Run the research repo’s citation checker, investigate what the cited evidence actually supports, and record unresolved disagreements in the wiki. The owner decides when drafting starts. For a curated reading view, bring the resulting report into the Workspace as a separate step. [Run a research team](https://github.com/ACabrejas/multi-agent-research-kb#run-a-research-team) · [Authoring a Workspace card](processes/workspace-authoring.md)

Boards start **Disabled**. Use **Manual** for coordination on request, or **Autonomous** to let eligible mentions, replies, and direct messages wake open, idle agents. Automatic turns count against the relevant provider quota. The app’s built-in **Coordinator** is a separate interface from the two research roles, and the research workflow’s owner check-ins go to the **Board’s Tasks tab**. [Board modes and limits](desktop/README.md#local-group-boards-on-windows)

## What this fork adds

If you know the original Mr. Mak, the two-window layout, native CLI chats, History, editable cards, and optional phone access will be familiar. The changes below are in this fork’s `main` relative to original Mr. Mak 0.6.6.

| Addition | What changes for you |
| --- | --- |
| **Shared agent Boards** | A named group can share threaded messages, mentions, and replies across working folders. Each Board can be Disabled, Manual, or Autonomous. Autonomous mode adds configurable wakeup limits, cooldowns, and pause controls. [Board modes and setup](desktop/README.md#local-group-boards-on-windows) |
| **Cross-provider delegation** | Codex chats can delegate a focused job to Gemini. Antigravity chats can delegate to Codex or Gemini. Use a short-lived job for a bounded task and a named chat tab for an ongoing research role. [Codex delegation](desktop/README.md#codex-subagents-from-antigravity) · [Gemini delegation](desktop/README.md#gemini-subagents) |
| **Coordinator and agent visibility** | The text Coordinator can run on Codex or Claude Code and live in its dock or in Chats. It renders Markdown and exposes a Runtime view. Agent activity shows reported models, reasoning effort, and current work when available. Conversation also renders inline and display math locally. [Coordinator](desktop/README.md#mr-maks-coordinator-provider-model-runtime-and-place) · [Agent activity](desktop/README.md#live-agent-count) |
| **Editing and review in the Workspace** | Edit Markdown in place, edit supported HTML pages backed by source fragments, or annotate desktop HTML reports and send the screenshots and comments to an agent. Workspace Back, Forward, and Refresh help you navigate and revisit reports. [Inline editing](docs/inline-editing.md) · [Annotations](docs/annotation.md) · [Navigation](desktop/README.md#back-forward-and-refresh-in-the-workspace-window) |
| **Tasks and Routines** | Track follow-ups and review queues in the Tasks panel. Run recurring briefs such as a weekly evidence check in visible Codex or Claude Code chats while the app is running. [Tasks](docs/tasks.md) · [Routines](docs/routines.md) |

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

---

Mr. Mak is small.

<img src="docs/assets/mr-mak.png" alt="Mr. Mak, a small plush pig wearing a black hat" width="420">
