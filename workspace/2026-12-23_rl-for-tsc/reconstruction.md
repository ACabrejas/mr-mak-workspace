# Reconstruct and branch a SUMO junction

For the original comparison of native snapshots and replay, use the protected junction below. In the expanded local runner the dataset branch command also supports a verified replay path on all five generated junctions with default stages, cars only, no pedestrians and native queue-sum scoring. The short checks used Windows libsumo 1.29.0. Run the qualification for each actual record. A newly repeated replay can verify microscopic consistency between the two reconstructions. A stored observation cannot prove the hidden state of the original collection. See **Branch lab** for the 18 sampled decisions and the manual's runner reference for the command.

The reconstruction example uses the eight-stage `protected_cross` junction with the default timing and queue-sum reward. It runs with in-process libsumo 1.29.0 on Windows. Each episode starts from the same seeded demand generator, network and simulator settings. The seed fixes the scheduled arrivals and turning movements. After a branch, insertion times can still change as queues affect the available road space.

    python -m pip install -e ".[gymnasium]"
    python examples/check_reconstruction.py

The example prints JSON for a fixed controller and a seeded random controller. The fixed run lasts 91 seconds with traffic seed 7 and a checkpoint at second 45. The random run lasts 361 seconds with traffic seed 733, action RNG seed 49 and a checkpoint at second 201. Both use the built-in near-saturation demand profile. The random run recorded a peak queue of 81 vehicles, up to 33 vehicles waiting for insertion and 55 observed same-edge lane changes. The count uses lane IDs on consecutive seconds, so changes between samples can go uncounted.

## Reconstruction methods

`record_episode` stores the action requests, decision times and an immutable trace. Each frame includes vehicle identity, road and lane, route progress, position, speed, waiting and time loss, departure and arrival events, pending insertions, the actual signal, Python stage-clock fields, queue observations and reward. It also records cumulative queue seconds, teleports and collisions. Second zero carries the initial observation and a zero reward.

Use `save_recipe(source, path)` to store the settings, requests and provenance in a compact JSON file. `load_recipe(path)` runs the episode in a new session and checks that the input files, simulator and full trace match their recorded fingerprints.

`check_reconstruction` resets the simulator, plays the stored requests and checks the prefix and continuation against the reference one second at a time. It also tries three SUMO-native variants. The quick loads use `simulation.saveState` and `simulation.loadState`, first with the default options and then with RNG state and 16 decimal places. The full reload uses the same high-precision snapshot, original route file and snapshot time as `--begin`.

The native tests construct each checkpoint from the verified prefix, keeping the Python clock, reward bookkeeping and history in memory. They compare the loaded SUMO measurements before reissuing the last online signal command, refreshing queue subscriptions and continuing with the same recorded requests. A full reload emitted SUMO's warning that it ignored the saved `online` traffic light program. The branch method restores the online command and Python controller state by running the original requests from reset.

SUMO documents that saving RNG state is optional and its serialized representation is platform-dependent. Snapshot precision is configurable. The saved state omits upcoming departures, internal lane-change model state and internal state used by some car-following models. The quick load can miss vehicles from incrementally loaded route files or flows. SUMO documents non-incremental loading of explicit trips and vehicles via additional files as a way to preserve those inputs. The full reload in this example uses the original generated route file, which contains explicit vehicles. [SUMO save and load](https://sumo.dlr.de/docs/Simulation/SaveAndLoad.html), [TraCI simulation state](https://sumo.dlr.de/docs/TraCI/Change_Simulation_State.html)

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

## Counterfactual requests

```python
from rl_tsc.counterfactual import compare_requests, equivalent_requests, sample_decisions
from rl_tsc.reconstruction import ReplayConfig, record_episode

source = record_episode(ReplayConfig(seed=7, duration_s=91), "fixed")
indices = sample_decisions(
    source, count=1, seed=313, horizon_s=29,
    minimum_queue=5, require_switch_opportunity=True,
)
index = indices[0]
original = source.actions[index]
branches = compare_requests(
    source, index, (original, (original + 1) % 8), horizon_s=29,
)

for branch in branches:
    print(branch.start_s, branch.end_s, branch.action, branch.reward_delta)
print(equivalent_requests(branches))
```

A fork starts immediately before a recorded decision. Each alternative gets a fresh simulator instance, validates the source identifier and input hashes, and checks every observed prefix frame through the fork. A mismatch aborts the branch. A valid alternative is a stage index from 0 through 7. The controller still applies minimum green, maximum green, amber and all-red timing. A request can have no effect during clearance or minimum green. Different requests can also emit the same amber while committing different targets. The result reports changes to both the signal and clock during the sampled portion of the first decision, and groups requests with matching full measured continuations.

By default the alternative receives the original recorded requests at their original decision boundaries. Pass `continuation_policy` to apply a deterministic, frozen observation-to-request callable after the first decision. The reference then uses the original request at the fork and the same callable thereafter. Each rollout supplies its own observation to the callable. Use a policy with fixed weights and deterministic inference.

The compared continuations cover the same absolute seconds, including a partial final decision when needed. The reward delta is alternative minus matched reference and is positive when cumulative queue seconds are lower. The result identifies the source episode, fork, state hash, request sequences and comparison interval. The supplied source trajectory is immutable and can be reused for other branches.

To export a continuation, call `write_branch(writer, source, branch)` with an `rl_tsc.dataset.DatasetWriter`. Each transition records its absolute time, executed signal intervals, observations, reward and aggregate traffic. A branch that ends before the source episode horizon is marked truncated. The source episode ID serves as both the parent and the dataset family. Use `write_source(writer, source)` to include its complete trajectory in the same family. Keep families together in dataset splits to avoid placing branches from one source trajectory in different splits.

The supported experiment uses explicit seeded demands, the packaged protected junction, its three-second decision interval, the built-in clock and queue-sum reward. The supported policy interface records a sequence, a callable that takes the observation tuple, or the built-in `fixed` and `queue` policies. A regenerated trace is checked against the recorded measurements. Internal SUMO state outside these measurements and arbitrary third-party policy state are outside the verification. A single libsumo process supports one active simulation, so alternatives run sequentially.

## Keep a replay recipe

Save the seed, demand, actions, input fingerprints and expected trajectory identity. Loading a recipe starts a fresh simulation and checks the complete microscopic trace. Store the source and its alternatives in one [dataset](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/collection.md).

```python
from pathlib import Path
from rl_tsc.reconstruction import save_recipe, load_recipe
from rl_tsc.counterfactual import write_source, write_branch
from rl_tsc.dataset import DatasetWriter

save_recipe(source, Path("runs/decision.json"))
verified = load_recipe(Path("runs/decision.json"))
writer = DatasetWriter("runs/alternatives", {"scenario": "protected_cross"})
write_source(writer, verified)
for branch in branches:
    write_branch(writer, verified, branch)
```

The recipe retains no individual vehicle traces. A fresh replay builds them in memory. If an input or a single recorded frame changes, the check fails. Keep a copy of the exact software revision with the recipe.
