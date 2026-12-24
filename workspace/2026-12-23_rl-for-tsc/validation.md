# How to read the release validation

This page records the original 0.1.0 learning study. For the 0.2.1 installation, recovery and comparison checks, see **Release & backlog**.

Open the [validation report](media/validation.pdf) for the learning curves, optimiser traces and evaluation figures. Use **Matched playback** to step through the same traffic under two controllers. The buttons below the clock jump to examples where the distinction between a request and the resulting signal matters.

We ran 24 learners for 1,500 complete episodes each. Across all 24 runs the mean queue was lower in the final 100 episodes than in the first 100. All 24 also lost less time on the eight validation schedules at the final checkpoint than at episode 250. These checks show that the policies changed in a useful direction. Neither tells us which input treatment to choose for fresh traffic.

## Why count scheduled vehicles?

Imagine two controllers operating the same junction. One admits almost every scheduled vehicle. The other holds so many vehicles at a red light that the queue reaches the edge of the model. Some drivers cannot enter the road. Comparing only the journeys that finished would give the second controller a misleading advantage.

Our main measurement follows everyone scheduled to travel during ten minutes. For a vehicle that enters, count its wait to enter and the time it loses on the road. SUMO already includes the time spent stopped on the road in that loss. For a vehicle that still cannot enter at the end, count the time since its scheduled departure. Divide the total by the number scheduled.

Suppose three drivers were due. The first lost 12 seconds on the road. The second waited 6 seconds to enter and lost another 9 on the road. The third was due at second 570 and could not enter by second 600. These three drivers lost 57 seconds between them, or **19 seconds per scheduled vehicle**. We cannot tell how long the last two may wait beyond the observation window. Read the unfinished counts alongside the mean.

## What changed between runs?

**Arterial cross** has four stages. **Protected cross** has eight. Each learner can ask for a stage every six seconds. The signal clock enforces minimum and maximum green and clears conflicting movements before a new green. If you see a stage persist after a new request, check the clock and clearance indication first.

PPO updates its policy using batches of recent decisions. Double Dueling DQN estimates the value of each request using stored experience. Both were given two versions of the same traffic information. In the raw version, a stage number goes into the network as a number. In `traffic_v1`, each stage has its own input and queues and times have their own scales. The change also affects the number of network weights. This comparison cannot isolate the effect of scaling.

Each of the eight combinations has three independent initialisations. They face the same 1,500 training schedules, in the same order. At six checkpoints they return to eight separate traffic schedules to see how the policy changes. The final checkpoint then faces 30 fresh schedules. Each plotted seed represents one learner. The 30 traffic schedules help describe that learner's behaviour and do not create another 30 independent training runs.

## What happened on fresh traffic?

The table gives seconds lost per scheduled vehicle. Each learner faced 30 final schedules after training. We took the mean across schedules for each learner, then averaged the three learners. Lower values mean less time lost during the ten-minute window.

| Junction | Learner | Raw inputs | Revised inputs |
| --- | --- | ---: | ---: |
| Four stages | PPO | 34.56 | 36.07 |
| Four stages | Double Dueling DQN | 37.15 | 34.01 |
| Eight stages | PPO | 22.17 | 23.00 |
| Eight stages | Double Dueling DQN | 22.92 | 22.51 |

![Final time loss and high waits for learners and classical controllers](media/validation-final.png)

On the four-stage junction the queue rule gave 34.24 seconds, the actuated rule 34.67 and the fixed plan 49.79. The difference between 34.01 and 34.24 is small alongside the variation among learner seeds. On the eight-stage junction the queue and pressure rules both gave 20.89 seconds, the actuated rule 28.89 and the fixed plan 44.66. The queue rule remains a useful benchmark even at this more complicated crossing.

![Matched changes in time loss for each learner seed after changing its inputs](media/validation-paired.png)

Read the paired changes from zero. A negative change means that the same learner seed lost less time with the revised inputs. Six of the twelve comparisons moved in that direction. The means for Double Dueling DQN fell at both junctions while those for PPO rose. Retain the input definition with each model and check the choice for the method, network and traffic of interest.

## When two controllers look alike

In **Matched playback**, select **Same observation**. At 168 seconds on the arterial cross, the longest-queue rule and a Double Dueling DQN policy both see the same reported queues and clock. Both request stage 3. Watch the second south approach lane, `iS_1`. Six seconds later it has no halted vehicles under the queue rule and one under the learned policy. Both runs have the same scheduled traffic. Their previous decisions have left different traffic on the road. A queue reading does not tell us how fast a moving vehicle is approaching the line.

![Queue counts diverging on one approach and two requests sharing an enforced green](media/witnesses.png)

Select **Different requests**. At the protected crossroads the queue rule asks for stage 2 at 108 seconds. The pressure rule asks for stage 1. The clock has just committed to green for stage 1 and must serve its minimum. The lamps show the same pattern under both rules. In this particular replay the displayed queues and indications match throughout the ten minutes.

The two examples share traffic seed 300000. The dots in the player represent stopped vehicles counted on the lane. Their positions are schematic. These examples show why we check both the chosen action and the signal on the road, and why reconstruction needs the simulator trajectory.

## Follow a result back to its source

Open `runs/release-validation/protocol.md` in the development checkout for the settings and stopping rules. The local `freeze.json` records the inputs fixed before training. The run produced 3.6 million training decisions. Checks covered 144 saved checkpoints, 1,152 checkpoint evaluations, 720 final policy evaluations and 210 classical reference evaluations. There were no retries or recorded signal safety violations. A separate replay used the JunctionRL wheel to load every final policy and reproduce all 100 requests and all 600 seconds of recorded indications and lane counts on the first final traffic seed. This verifies that particular continuation on the test machine.

The results belong to this private review. They describe synthetic traffic, and none of the layouts has been calibrated to a particular road.
