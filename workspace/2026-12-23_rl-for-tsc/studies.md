# Studies A to C

Read [A on rewards](media/study-A.pdf), [B on control timing](media/study-B.pdf) or [C on offline data collection](media/study-C.pdf). The [parameter assessment](media/study-assessment.pdf) examines episode length, training budget and the limits of the comparisons. Editable papers, tables and verification scripts are in `runs/studies/revision`. See `examples/studies/README.md` for commands.

The revisions use the original runs. Learning curves show recorded episode outcomes. Those runs did not retain optimiser losses. The diagnostics examples elsewhere in this wiki come from short software checks.

## Did the original network receive poorly scaled observations?

The original PPO networks received raw lane counts, seconds, stage numbers and a fraction of time remaining. Across 360,000 recorded decisions, 99% of individual lane counts were five vehicles or fewer. Green age reached 45 seconds. The largest stage identifier was seven. These magnitudes give a second of green and a change of stage unintended numerical importance.

![Activation and action concentration by checkpoint, with one dot per policy and a median line.](media/inputs.png)

Each checkpoint was evaluated on the same pool of recorded inputs from its own learner. The left panel counts first-layer outputs with absolute value above 0.99. At episode 1,500 the median share was 6.6% in the actor and 6.7% in the critic. The right panel counts decisions where one request received over 99% probability. The median was 8.2%, ranging from 0.9% to 39.9%. Concentration can reflect a consistent preference or a poor policy. These readings alone cannot distinguish them.

This check describes saved parameters on a fixed sample. It cannot recover gradients or training losses, establish a cause of poor performance or show that preprocessing improves learning. The new mapping is described under **Experiments**. Reproduce with `python examples/studies/input_audit.py runs/studies --plot runs/review/inputs.png` in the development checkout. The numerical output is in `runs/review/input-audit.json`.

## Historical evaluation

The 27 learners completed 40,500 episodes. The audit checked 360,000 retained transitions and all final checkpoint hashes. The 810 learned and 360 reference evaluations recorded no signal timing violations, collisions or teleports. Each learner used the same training traffic sequence. Three initialisations on a single junction limit the conclusions.

**Explorer** contains the original raw training histories, rolling means, lane-count playback and paired outcomes. **Diagnostics** uses six 108-second software episodes per method to demonstrate the current logging format. None of those fixtures supply missing historical loss curves. **Data lab** and **Branch lab** contain the interactive Study C comparisons.

## Experimental protocol

Locked before the first full study run on 24 December 2026. Local exploratory studies A, B and C. Exclude the earlier single-seed training exercise from all analyses. Use default protected_cross, 14 incoming lanes, eight vehicle stages, arterial demand, cars, no pedestrians, 900 s from empty and no warm-up. Signal timing in seconds is 6 minimum green, 45 maximum green, 3 amber and 3 all-red. The agent requests a stage and the clock applies constraints each second.

## A. Reward comparison

Compare five objectives at three-second decisions. Each uses every simulated second. Use the negative sum of lane queues, the negative sum of their squares, the negative square of their sum, the positive mean speed divided by each vehicle's allowed speed (zero for an empty sample) and the negative sum of positive fractional speed deficits. Vehicles on all incoming lanes constitute the sensor population. Scale the objectives by fixed reference magnitudes 30, 130, 900, 0.5 and 30 respectively and a common 90 s time constant to keep the critic targets of broadly comparable order. These are engineering choices and the resulting PPO comparison includes the influence of scaling.

## B. Decision timing

Cross linear and sum-of-lane-squares rewards with 3, 6 and 9 s holds. Reuse the two 3 s cells in A. These intervals divide 900 s and range from half the minimum green to longer than a clearance. The discount weight of a second k after a decision is exp(-k/90). The bootstrap uses exp(-interval/90) and GAE lambda is exp(-interval/45). Hold the simulated duration and the physical time of each update fixed. Report differences in the number of decision opportunities and feasible switches. Study reward by interval interaction as a paired difference of differences.

## Training and evaluation

Three independent PPO initialisations 71, 137 and 251. Each uses identical ordered traffic seeds 300001 to 301500. MLP with two 64-unit tanh layers per head, Adam learning rate 0.0003, entropy coefficient 0.01, clip 0.2, value coefficient 0.5, gradient clip 0.5, default advantage normalisation. Two complete episodes per rollout, five minibatches per epoch and five epochs. Save after 100, 750 and 1500 completed episodes. Only the final model enters primary evaluation. Retain training experience every 25th episode. No model selection on evaluation data.

Use deterministic actions on 30 identical held-out traffic seeds 400001 to 400030, each shared by all policies. Include fixed cycle, longest queue, constrained vehicle actuation and pressure where distinguishable, with the same safety timings. Primary outcome is total vehicle time loss during the horizon, including unfinished vehicles admitted to the network. Always report completed, scheduled and uninserted demand alongside. A controller may reduce measured loss by preventing entry. Also report queues, waits, service imbalance, switches and safety. Quantify performance relative to linear at 3 s for A and within each objective relative to 3 s for B. Average over traffic seeds within each learner first. Show each learner-level difference, mean and range. The three learner seeds limit inference. Treat additional contrasts as exploratory. Retain unfavourable results.

## C. Experience diversity

At 3 s, use independent matched traffic seeds 500001 to 500012, compare fixed, queue, random and PPO checkpoints from the linear objective, plus a balanced mixture at equal collection cost. Quantify conditional coverage under declared projections and traffic severity, with a separate held-out set starting at 510001. Check a bounded set of alternatives by deterministic prefix replay. Count extra simulated seconds and distinguish requested from executed actions. Equal observations can hide different microscopic states. Claims about coverage refer to a specified projection.


## Results

## A. Which rewards changed the traffic outcomes?

At 3 s, three PPO learners per reward trained on the same 1,500 traffic realisations. Each point below is the mean over 30 fresh realisations for one final policy. Circles, squares and triangles denote learner seeds 71, 137 and 251. Black bars mark the longest-queue rule. Lower values are preferable on both axes.

![Time loss and the 95th percentile of waiting by reward function and learner seed.](media/study-a.png)

| Controller | Loss (vehicle-seconds) | Arrived | Still outside | Wait p95 (s) |
| --- | ---: | ---: | ---: | ---: |
| Fixed | 17,707 | 363.43 | 0.03 | 87.23 |
| Gap actuation | 10,329 | 369.70 | 0.00 | 59.00 |
| Longest queue and pressure | 8,446 | 371.30 | 0.03 | 41.83 |
| PPO linear queue | 8,916 | 370.33 | 0.03 | 49.32 |
| PPO lane squares | 8,928 | 370.70 | 0.03 | 45.01 |
| PPO total squared | 8,967 | 370.68 | 0.01 | 50.19 |
| PPO mean speed ratio | 9,121 | 370.36 | 0.02 | 50.38 |
| PPO speed deficit | 9,513 | 369.51 | 0.02 | 64.00 |

Each run had 392.5 scheduled vehicles on average. Loss includes unfinished journeys up to 900 s. Adding time awaiting insertion preserved all 12 paired directions of change relative to the linear reward. Wait p95 is the average of episode percentiles and includes time waiting to enter.

The three queue rewards were within 0.6% of each other on mean loss. Squaring individual lane counts reduced the 95th percentile of waiting by 5.97, 4.93 and 2.03 s relative to linear queues. Time loss changed by −202, −73 and +311 vehicle-seconds. A longer study could test the waiting result across more training seeds and demand patterns.

Fixed and gap-actuated programmes followed four opposing stages. The latter used a three-second gap rule under the shared clock. Queue, pressure and learned controllers could select eight stages. Queue and pressure produced identical measurements on this layout, where receiving links lead off the network.

See `runs/studies/revision/A.pdf` and the independent checks in `runs/studies/writing/A-check.md`.

## B. How often did the agent need to decide?

Each policy held its request for 3, 6 or 9 s. The clock still checked the request every second. The comparison keeps 375 simulated hours and 18,750 optimiser steps per learner. Longer holds reduce the number of observations per minibatch. A 90 s discount time and a 45 s decay time for the GAE factor give a combined trace decay time of 30 s.

| Reward | Hold | Loss (vehicle-seconds) | Change from 3 s | Wait p95 (s) | Green changes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Linear | 3 s | 8,916 | — | 49.32 | 73.79 |
| Linear | 6 s | 8,970 | +54 | 50.68 | 71.46 |
| Linear | 9 s | 8,622 | −294 | 46.88 | 70.08 |
| Lane squares | 3 s | 8,928 | — | 45.01 | 73.30 |
| Lane squares | 6 s | 8,751 | −177 | 47.32 | 73.09 |
| Lane squares | 9 s | 8,784 | −144 | 46.20 | 69.21 |

![Each learner's traffic outcomes compared with the longest-queue rule at the same interval.](media/study-b.png)

Symbols follow Study A. All six 9 s policies had lower mean loss than their paired 3 s policies. One difference was only 4.9 vehicle-seconds. The longest-queue rule averaged 8,446, 8,620 and 8,551 vehicle-seconds at 3, 6 and 9 s respectively. At 6 s the difference between the two rewards' timing effects was −231 vehicle-seconds, largely due to one learner. At 9 s the difference was +150 and varied in sign.

### Why did a controller making 100 decisions still change green 70 times?

At the beginning of a 9 s hold, a request to change stage can be premature. The signal can start amber when minimum green expires during the hold. We replayed the 540 learned evaluations from B and reproduced each episode record. At 3 s all clearances began on decision boundaries. At 9 s, 59.4% for linear and 57.9% for lane squares began between decisions. A count of immediately feasible changes at observation times misses those starts.

See `runs/studies/revision/B.pdf`, `runs/studies/analysis/clearances.csv` and `runs/studies/writing/B-check.md`. The 3 s linear and lane-square learners also appear in A.

## C. Which experience recurs?

Each collection contains 12 episodes and 3,600 requests. We counted the fraction of decisions in a further 3,600 requests from fixed, queue and random control for which the collection contained the same projected observation and requested stage. Repeated visits count each time. The mixed collection takes four episodes per controller. Ranges show the three assignments of policies to traffic seeds.

| Lane counts | Signal information | Queue control | Mixed collection |
| --- | --- | ---: | ---: |
| Exact | Current stage | 9.28% | 7.33–8.08% |
| Exact | Stage and clock | 6.81% | 5.39–5.61% |
| Groups of two, capped at 10+ | Current stage | 31.81% | 34.89–37.28% |
| Groups of two, capped at 10+ | Stage and clock | 25.97% | 27.31–28.94% |

We planned the first and last rows. The other two are follow-up checks on the same records. Grouping lane counts changed the ranking in every assignment. The clock includes target stage, clearance and green age in six-second bins. Adding these features distinguished more situations and reduced matches.

A second mixture included nine PPO checkpoints and all three reference controllers. It added 1,854–1,951 exact pairs absent from the three full reference collections. Its coverage of fresh decisions was 7.14–8.14% with exact counts and stage, and 23.33–26.39% with grouped counts and clock. The target distribution contains no learned policies. Whether the extra experience helps an offline learner remains open.

### Which decisions merit another simulation?

We drew two switch-ready decisions from each of nine further episodes, one uniformly and one from the upper quartile of that episode's queues. At each decision we replayed the simulator from the start, varied the requested stage for 3 s and followed the recorded requests for another 27 s. Repeating the source request reproduced its measured trajectory on all 18 checks.

![Each line compares the range of queue costs over eight requests at two decisions from the same episode.](media/forks.png)

The mean range across eight requests rose from 159 to 433 vehicle-seconds. Eight of nine episodes showed a larger range at the high-queue draw. The replayed prefixes cost 56,496 simulated seconds, compared with 4,320 s for the branches. This is a reason to examine selective replay. The alternatives use a fixed continuation, so the observed gains cannot be read as the performance of an adaptive policy.

The revised paper is in `runs/studies/revision/C.pdf`. With queues and stage as the matching variables, the random policy supplied 123 reference matches in the first minute and 35 in the remaining fourteen minutes. Inspect `runs/studies/revision/coverage_windows.csv` before drawing conclusions about coverage in traffic that has already built up. See `runs/studies/diversity/coverage_full.csv`, `projections.csv`, `branch_forks.csv` and `branch_actions.csv` for the data.
