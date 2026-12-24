# Try a different request from the same decision

Open **Branch lab** and choose a traffic seed. The bars compare new requests with the recorded controller's request. Rightward bars saved queueing over the same continuation. The original request should reproduce the original outcome.

## Branch a recorded lesson

Run this after **First run** on Windows with in-process libsumo 1.29.0.

```sh
junctionrl branch --source runs/lesson/policies/15/experience --episode-id ppo:15:1 --decision 0 --horizon 14 --all-distinct --run runs/branches
```

The first hold is nine seconds and the comparison ends after five seconds of the next one. Only the first request is changed. The later requests follow the recorded sequence. A positive reward difference means fewer halted vehicle-seconds over the comparison.

A saved recording gives part of the traffic state. JunctionRL reconstructs the episode from its seed and requests, compares the saved measurements and verifies a fresh replay against the reconstruction. The dataset keeps the alternatives together with the source. Keep the same family together when splitting for offline learning.

Short replay checks cover five generated junctions with cars only, default stages and clock, and queue-sum scoring. The longer native snapshot comparison below used `protected_cross`. Check [replay qualification](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/reconstruction.md) before changing the setup.

## Test replay against snapshots

```sh
python examples/check_reconstruction.py
```

The fixed case uses a 91-second episode with seed 7 and a checkpoint at second 45. The random case uses a 361-second episode with traffic seed 733, action seed 49 and a checkpoint at second 201. The random run reached a peak queue of 81 vehicles, up to 33 awaiting insertion and 55 observed lane changes. These are two software checks on Windows with libsumo 1.29.0.

## Measured results

The action replay matched the recorded fields exactly at both checkpoints and throughout both continuations. The table counts seconds with any exact mismatch in each field group after the checkpoint. Vehicle state includes accumulated waiting and time loss, even when positions and speeds match.

| Run and restore method | Vehicle state | Queue and observation | Reward | Source departure IDs missing / extra |
| --- | ---: | ---: | ---: | ---: |
| Fixed, replay | 0 / 46 | 0 / 46 | 0 / 46 | 0 / 0 |
| Fixed, quick default | 46 / 46 | 30 / 46 | 30 / 46 | 0 / 4 |
| Fixed, quick RNG and precision 16 | 46 / 46 | 40 / 46 | 38 / 46 | 0 / 4 |
| Fixed, full reload | 16 / 46 | 0 / 46 | 0 / 46 | 0 / 0 |
| Random, replay | 0 / 160 | 0 / 160 | 0 / 160 | 0 / 0 |
| Random, quick default | 160 / 160 | 87 / 160 | 76 / 160 | 0 / 0 |
| Random, quick RNG and precision 16 | 160 / 160 | 159 / 160 | 142 / 160 | 1 / 1 |
| Random, full reload | 156 / 160 | 109 / 160 | 95 / 160 | 0 / 0 |

Departure counts compare IDs that actually entered during the continuation. Vehicle insertion can move across seconds or beyond the comparison horizon. At the fixed checkpoint, the largest same-lane position error fell from about 0.005 m with default precision to zero with 16 decimals. In the random run, full reload retained all reference departure IDs in the continuation, while lane, position and speed subsequently diverged. These measurements establish the differences in the trace. They do not isolate how much each simulator model or saved field contributed.

In one local run, restoring the fixed case took 45 ms by replay, 14–17 ms by quick load and 35 ms by full reload. For the random case the corresponding times were 149 ms, 16–17 ms and 47 ms. Restore timing includes trace capture, and replay includes prefix verification. Native gzip checkpoints were about 4.7–7.3 kB and 8.2–13.0 kB respectively. The replay configuration, provenance, request prefix and one hash per prefix frame took about 3.5 kB and 14.0 kB as compact JSON. This size excludes the full source trace used to diagnose mismatches. The example reports save or encoding time, restore time and continuation time separately. These figures characterize two runs on one machine.

Read the [counterfactual API](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/reconstruction.md) for source recipes, choice of decision and deterministic continuation policies. A learner checkpoint saves its model and training state. A replay recipe captures the traffic inputs and requests needed to reconstruct a trajectory.
