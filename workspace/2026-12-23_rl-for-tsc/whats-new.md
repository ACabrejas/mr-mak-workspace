# Changes

## Corrective review · 24 December

- **Studies A to C** now includes an input and activation check using 360,000 recorded decisions and 81 saved PPO models. **Experiments** describes the new policy inputs and how to preserve the older convention.
- **Diagnostics** shows six short episodes per online method. The validation panel compares three saved policies on the same traffic. Each plot carries its series labels into the saved SVG.
- The eight films run for 10 minutes 35 seconds in total. The junction tour covers all five generated intersections. The timing film compares three separately trained controllers.
- **Performance** includes a matched comparison of the old and revised collection paths. Both produced identical episode data for the test cases.
- In the manual, see **Neural network inputs**, **Understanding optimiser output** and **Coverage and dependencies**. The study papers have revised figure keys.

## Local development checkout · 24 December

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

[Repository change history](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/changes.md)
