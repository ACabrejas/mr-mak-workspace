# Changes

## JunctionRL 0.3.0

Use an existing AI client to [plan a study](README.md), correct its settings and review the workload before approving one local run. The new `junctionrl study` commands and `junctionrl.study` Python interface expose the same plan, job and evidence. Open **Local jobs → Inspect study** in the same workspace to check what ran. The researcher decides whether to start a follow-up.

The illustrated notebook lesson uses an offline comparison helper. Start from two recorded signal intervals, save the evidence and review a change in decision frequency. The helper uses fixed rules and runs without a model.

[Cloud training](cloud.md) now covers **Settings → Cloud → Allow cloud spending**. The choice persists per workspace and starts off with a zero limit. Live Batch remains experimental. Its current controls use simulated provider responses for verification.

Use the environment that started an earlier job to finish or recover it. Open a copy of the complete run folder in a fresh 0.3.0 workspace. A training decision needs its original episode recording for citation.

## JunctionRL 0.2.2 · 24 December 2026

- [Batch preview](cloud.md) saves the proposed job and its target locally. Reopen **Local jobs → Batch history** to compare the seeds, resources and destination with the original plan.
- The experimental live workbench requires a separate launch option and confirmation for the selected attempt. Check the last observed scheduler state before retrying an interrupted submission. A successful job still needs a verified download.
- The London trial collected one synthetic episode with the development Python operator. All four transitions passed independent checks. The browser tests used simulated responses. See the [release](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.2.2) and [verification notes](cloud.md).

## JunctionRL 0.2.1 · 24 December 2026

- **First run** covers the local browser and terminal lessons. **Project overview** shows the designer and the signal inspector.
- The comparison view now checks scheduled SUMO routes. Two runs can have the same number of vehicles while sending them through different turns. Older runs show a warning when route fingerprints are absent.
- Validation follows the checkpoints that training committed. A local receipt preserves the study, attempt and reviewed YAML digest. Use `junctionrl verify-report --run PATH` after moving a report.
- **Cloud training** explains the experimental Batch operator, download checks and the verified Linux-to-Windows workflow. At this release, scheduler tests used simulated responses.
- See [the release](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.2.1) and **Release & backlog** for the tested revision, limitations and next steps.

## JunctionRL 0.2.0 · Local workbench

The browser brought study design, CPU training, cancellation, recovery, chart inspection, individual signal decisions and offline scheduler export into one workspace. Read the [0.2.0 release notes](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.2.0) for the original scope.

## JunctionRL 0.1.0 · Earlier validation

The **Release validation** tab now links to the nine-page report and shows the results on fresh traffic. In **Matched playback**, use the two example buttons to see when identical observations conceal different traffic and when different requests produce the same lights.

All eight [release checks](https://github.com/ACabrejas/JunctionRL/actions/runs/51611563975) passed on `e264d061`. The Linux image completed the interruption and relocation trial. **Cloud training** retains the historical exercise.

The release sprint introduces the JunctionRL name, a migration path from the former Python package and a new introductory lesson. The lesson follows one decision at the protected crossroads from a request at second 45 to the measured queue at second 54. Use **Release & backlog** for the current release and **Release validation** to see why the comparison includes drivers who could not enter the road.

The independent exercises found three missing steps. The offline lesson now opens the directory created by collection. The controller exercise follows a full episode until it has observed an actual queue. The signal chapter checks the lamps against an eight-second minimum green and five seconds of clearance.

The optional downstream occupancy reward now uses the lane fraction reported by SUMO. An earlier build divided that fraction by 100. The migration chapter explains how to identify affected records. Batch fitting now checks the interval reward settings before combining experience. The queue measurements used for release validation are independent of both changes.

## Corrective review · 24 December

- **Studies A to C** now includes an input and activation check using 360,000 recorded decisions and 81 saved PPO models. **Experiments** describes the new policy inputs and how to preserve the older convention.
- **Diagnostics** shows six short episodes per online method. The validation panel compares three saved policies on the same traffic. Each plot carries its series labels into the saved SVG.
- The eight films run for 10 minutes 35 seconds in total. The junction tour covers all five generated intersections. The timing film compares three separately trained controllers.
- **Resources** includes a matched comparison of the old and revised collection paths. Both produced identical episode data for the test cases.
- In the manual, see **Neural network inputs**, **Understanding optimiser output** and **Find the code and tests behind a result**. The study papers have revised figure keys.

## Earlier development checks · 24 December

- The online runner has 13 registered methods. Optional training recordings, checkpoints and diagnostic logs now share the same experiment path. **First run** exercises the complete path in four short episodes.
- **Project overview**, **Network gallery**, **Reward lab**, **Learning lab**, **Explorer**, **Diagnostics**, **Data lab** and **Branch lab** are interactive. They include eight silent simulator films and matched queue playback.
- **Reward lab** and the PDF reference cover 66 definitions and 16 weight presets. Availability depends on the measurement set.
- The batch module has five learning methods and one fixed-policy evaluation method. The reconstruction checks now cover the five generated junctions under the restrictions in **Replay**.
- The three expanded manuscripts, evidence tables and parameter assessment are in `runs/studies/revision`. The older training records contain no optimiser logs. **Diagnostics** uses separate integration fixtures.

## Local studies, 24 December 2026

- **Studies A to C** covers reward aggregation, the decision interval and experience coverage. Each paper includes individual results or ranges and the limits of the comparison.
- The local junction environment accepts a decision interval in seconds. Existing callers retain the three-second default. Experiments can inspect trip records at the end of the run.
- The local scripts under `examples/studies` reproduce the training, evaluation and analysis. The 540 timing replays are checks on the original records and contribute no new observations to the comparisons.

## Simulation and data collection

- All 13 SUMO layouts now accept pedestrian demand and vehicle compositions. Each has a vehicle-only configuration. The five larger junctions still offer 3, 4, 8, 10 and 12 vehicle stages.
- **Playback** explains how to open a saved policy in SUMO-GUI. Windows headless runs use libsumo.
- The reward catalogue covers the thesis and published vehicle and pedestrian formulations. You can score archived decision measurements without starting SUMO. **Rewards** explains when the measurement window matters.
- **Record data** documents three profiles, per-episode checksums and recovery after interruption. The second version of the format groups repeated measurements by field.
- **Offline analysis** shows how to keep related trajectories together when splitting a dataset, inspect observed state-action coverage and build batches.
- **Replay** covers a compact action recipe for the eight-stage junction. Continuation from native snapshots diverged in the checks. The supported method verifies the microscopic trajectory through prefix replay.
- **Workers**, **Resources** and **Cloud training** cover process isolation, seed allocation, local estimates, a Linux container recipe and optional Colab execution.

## Earlier work

The previous revision added the five complex junctions and the YAML experiment runner. It replaced the historical Vissim controllers with an optional COM adapter. The original research is preserved separately.

[Repository change history](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/changes.md)
