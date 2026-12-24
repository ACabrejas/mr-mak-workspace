# Release and backlog

## Local review · 24 December

Open the [manual](media/manual.pdf) for installation and worked examples. Use the study explorer for the original 27 policies, then read **Studies A to C** for the comparison design and sensitivity checks. The local build contains 13 online algorithms, five offline learners and fitted Q evaluation. Open **Diagnostics** for the new six-episode checks with 13 methods. The short checks cover software behaviour. See the input audit in **Studies A to C** for the earlier 27 policies.

The independent source installation passed 225 core tests with 112 optional skips. The installed wheel passed 470 tests with the local optional dependencies. The new package includes a 119-page reference manual. Use the manual’s component guide for the support matrix and reproducible checks.

## Hosted version

[Review revision 9274690](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/tree/9274690a5eb7820868274934cddc9daca8b04c40) · [Changes since 785ea80](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/compare/785ea802acdf54ebf565cf0ffbc17541945d2726...9274690a5eb7820868274934cddc9daca8b04c40) · [Hosted checks](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/actions/runs/51466036747)

The review branch is `shareable-tsc`. The owner decides whether to merge it into `master`.

## Earlier hosted review verification (9274690)

| Check | Result |
| --- | --- |
| Full local test suite | 364 passed |
| Wheel installed with simulator extras | 351 passed, 13 skipped |
| Source distribution installed with core dependencies | 203 passed, 84 skipped |
| Hosted checks | All five jobs passed, including Windows and Linux simulators |
| Documentation | 33 HTML pages checked, all local paths resolved |
| Six notebooks | Local examples exercised, cloud cells disabled |
| Independent collection | 16 episodes produced identical blocks with one and two workers |
| Pedestrian variants | All 13 layouts exercised with cars and mixed traffic |
| Reconstructed decisions | Prefix replay verified on protected_cross under the conditions in **Replay** |

## Local files

The checkout occupies roughly 35.7 GB including build environments, previous backups, study records and software checks. The project ceiling is 100 GB including working files. Recheck free space and current usage before generating more data. No external storage or cloud jobs are active.

Open `runs\morning\review\index.html` for the two exploratory training runs. Both reached 1,500 episodes. The **Playback** tab gives the commands and interpretation.

The `dist` directory contains the wheel, source distribution, offline manual and `SHA256SUMS`. Extract `rl-tsc-guide-0.1.0.zip` and open `rl-tsc-guide/index.html`.

## Current studies

**Studies A to C** contains the protocol, figures and results from the three completed local experiments. The development checkout holds the paper drafts in `runs/studies/revision`. The hosted review revision predates this work.

For a follow-up, first check the timing effect on a second geometry with independent training sequences. Then examine long waits by lane. Before training offline, decide which controller's trajectories the experience should cover.

## Remaining checks

1. Check desktop camera position, playback speed and signal colours on an interactive workstation. Headless playback passed with both saved models. The GUI launch command was checked with a simulated connection.
2. Build the Linux container when Docker is available. Remote Colab training requires a separate decision.
3. Before collecting on a new layout, repeat the reconstruction checks on that layout and simulator build. Native SUMO reload diverged in the congested fixture.

Vissim support is frozen at the mock-tested COM adapter. A licence is unnecessary for the SUMO workflow.
