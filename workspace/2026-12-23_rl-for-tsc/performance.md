# How much time and space will a collection need?

## Did consolidation change collection speed?

The comparison used the same seeds, layout, controller, profile and decision count on both versions. Each entry is the median of three 240-decision batches on Windows with libsumo 1.29.0.

| Layout | Recording | Earlier (s) | Revised (s) |
| --- | --- | ---: | ---: |
| Protected crossroads | Off | 0.342 | 0.327 |
| Protected crossroads | Research | 0.488 | 0.487 |
| Two signals | Off | 0.346 | 0.328 |
| Two signals | Research | 0.584 | 0.538 |

All 72 recorded episode blocks were identical. The protected crossroads with minimal recording took slightly longer, from 0.403 to 0.416 seconds. These short runs measure this computer under a particular load. See the manual for all profiles, commands and limitations. Raw repeats are in `docs/results/collection-comparison.json`.

## Estimate a collection

Before running a large collection, choose the layout, traffic, recording profile, episode length and worker count. The time and space per episode depend on all five choices. For example, 10,000 episodes of 900 seconds each cover 2,500 hours of simulated traffic. At three-second decisions that is three million transitions.

In **Data lab**, change the network, episode count and recording profile for an immediate estimate. Use the command below to include existing files and temporary headroom.

## Check a proposed budget without running SUMO

The calibration report at `docs/results/collection-costs.json` contains measurements made on a Windows laptop using Python 3.11.5 and libsumo 1.29.0. From a source checkout run

```sh
python -m rl_tsc.estimate --report docs/results/collection-costs.json --scenario protected_cross --profile research --episodes 10000 --workers 2 --existing-gb 32 --temporary-gb 2
```

The values 32 and 2 reserve 32 GB for existing files and 2 GB for working space. Substitute the actual footprint and headroom for your project. The estimator uses decimal GB, with a configurable total limit up to 100 GB. In this example the result is about 415 MB for the recorded episodes and 34.415 GB overall. Check `fits` before scheduling. The projected wall time is about 64 minutes for two workers under the measured conditions. The small timing sample below shows why this is a planning estimate.

The storage calculation uses the largest observed compressed episode block for each proposed episode, plus one fixed dataset allowance per active worker. A new episode can exceed this maximum. Reserve additional space for checkpoints, offline copies, archives and report files. The estimator describes data collection with a queue controller. Gradient updates and policy checkpointing require separate allowances.

## What was measured?

Each layout and profile used four 900 s episodes of near-saturation demand with traffic seeds 1021–1024. The benchmark repeated this workload three times. Each repeat had 1,200 decisions per row. The baseline uses the same queue rule with recording disabled. The timed section includes simulation startup, data writing and validation. The table shows medians, with the range in parentheses. All repeats used the same traffic. Timing variation reflects the shared machine and workload.

| Layout | Profile | Seconds per four episodes | Decisions/s | Bytes/decision | Compression factor |
| --- | --- | ---: | ---: | ---: | ---: |
| Protected cross | Disabled | 1.29 (1.28–2.26) | 933 | — | — |
| Protected cross | Minimal | 1.57 (1.45–1.73) | 765 | 28.7 | 8.5 |
| Protected cross | Research | 2.54 (2.52–7.69) | 472 | 139.0 | 4.0 |
| Protected cross | Diagnostic | 3.21 (2.59–7.14) | 374 | 171.3 | 4.5 |
| Two-signal corridor | Disabled | 1.30 (1.28–1.41) | 920 | — | — |
| Two-signal corridor | Minimal | 1.45 (1.44–1.54) | 827 | 34.5 | 10.1 |
| Two-signal corridor | Research | 2.58 (2.53–2.75) | 464 | 127.5 | 4.8 |
| Two-signal corridor | Diagnostic | 2.73 (2.69–2.76) | 439 | 164.3 | 5.0 |

Bytes per decision include manifests and block headers. The compression factor divides the byte count of the uncompressed column data by its compressed size. A factor of four indicates a compressed payload roughly one quarter as large. Research measurements approximately doubled the median elapsed time on both layouts. If only signal histories and observed states are needed, minimal recording avoids extra per-vehicle measurements.

## Project 10,000 episodes per layout

| Layout | Profile | Largest block (bytes) | Projected data (MB) | Serial time (hours) |
| --- | --- | ---: | ---: | ---: |
| Protected cross | Minimal | 8,368 | 83.7 | 1.09 |
| Protected cross | Research | 41,499 | 415.0 | 1.77 |
| Protected cross | Diagnostic | 51,256 | 512.6 | 2.23 |
| Two-signal corridor | Minimal | 10,150 | 101.5 | 1.01 |
| Two-signal corridor | Research | 38,319 | 383.2 | 1.79 |
| Two-signal corridor | Diagnostic | 49,682 | 496.8 | 1.90 |

For parallel collection, two processes each wrote four protected-cross research episodes. The comparison used one worker and two workers, including process startup. Corresponding episode blocks were byte-identical across both schedules. The ratio of serial to parallel wall time ranged from 1.23 to 1.67 with a median of 1.65. The estimator uses the observed ratio for this layout, profile and worker count. For other combinations supply a separately measured `--worker-efficiency`, defined as speedup divided by active workers. A value of 1 assumes ideal scaling.

## Calibrate on another machine

```sh
python examples/profile_collection.py --duration 900 --episodes 4 --output collection-benchmark.json
python -m rl_tsc.estimate --report collection-benchmark.json --scenario pair --profile diagnostic --episodes 10000 --existing-gb 32 --temporary-gb 2
```

The benchmark uses temporary datasets and retains only the requested JSON file. Each command runs one calibration repeat. The example supports `protected_cross` and `pair`. For a different demand, vehicle composition, signal plan or layout, obtain a local measurement with that configuration before extrapolating. Reusing the same file will return the profile measured in that file.

## Reconstructing a decision

In a separate 91 s fixed-control fixture, the median cost of recording a full microscopic reference was 0.134 s. Replaying 54 s and comparing a 29 s alternative took 0.161 s. Writing the resulting ten transitions took 0.095 s and used 1,506 bytes including the manifest. Reconstructing a later decision requires a longer prefix. If each of eight alternatives replays a 600 s prefix followed by 30 s of continuation, the alternatives alone consume 5,040 simulated seconds.

The reference was held in memory. **Replay** explains how to verify a reference and where the native SUMO restores diverged. A learner checkpoint preserves different information from a simulator snapshot.