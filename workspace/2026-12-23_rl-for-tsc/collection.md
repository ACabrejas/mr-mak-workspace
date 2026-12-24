# Record SUMO decisions

## Collect during training

For a four-episode installation check, run these commands from the repository root.

```sh
python -m pip install -e ".[experiment]"
rl-tsc train --config examples/configs/recorded-junction.yaml --run runs/trial
rl-tsc inspect --run runs/trial/policies/15/experience
rl-tsc evaluate --run runs/trial
rl-tsc report --run runs/trial
```

The configuration enables `training.recording`. After an interruption use `rl-tsc resume --run runs/trial`. The manual chapter on recording and resuming describes checkpoint boundaries and the work that may be repeated.

## Collect from a queue controller

Use this example to collect three short episodes with a queue controller. The protected crossroads carries mixed traffic and 180 pedestrians per hour. Each decision receives the negative number of queued vehicle-seconds.

```bash
python -m pip install -e ".[gymnasium]"
rl-tsc collect --config examples/configs/collection.json --run runs/collection
rl-tsc inspect --run runs/collection
```

The JSON file sets the first traffic seed and the number of consecutive seeds. Run the same command again after an interruption. The writer verifies completed blocks and reruns any unfinished episode from its seed. Keep the same software and settings. Use a new directory after changing the policy, traffic or recording profile.

## Choose what to retain

| Profile | Per decision | Use |
| --- | --- | --- |
| `minimal` | Controller input and successor, action request, active constraints, signal intervals, original reward, times and episode boundaries | Learning from the original reward |
| `research` | Adds compact queue, delay, waiting, speed and flow measurements. Includes pedestrian readings on enabled networks | Reward reconstruction |
| `diagnostic` | Adds one-second queue traces and downstream measurements | Investigating individual decisions |

The learner sees the observation. A subsequent analyst may also use the privileged measurements. Keep these inputs separate when studying partial observability. Passing a catalogue reward to the minimal profile requires computing its inputs during the run.

```python
from pathlib import Path
from rl_tsc.collection import collect

stats = collect(Path("runs/mixed"), scenario="urban_t", duration=240, seed=2201,
                episodes=3, controller="random", profile="research",
                pedestrians=300, composition="mixed_urban", reward="modal_queue_length")
print(stats)
```

The built-in policies are `fixed`, `queue` and `random`. The fixed collector requests stages periodically on two-stage networks. The signal clock still enforces clearance. Use a callable for your own rule or a trusted checkpoint. Give it the observation and return an integer stage or a corridor action vector.

```python
from stable_baselines3 import PPO

model = PPO.load("path/to/model.zip", device="cpu")

def policy(observation):
    return model.predict(observation, deterministic=True)[0].item()

collect(Path("runs/policy"), scenario="protected_cross", controller=policy,
        provenance={"name": "ppo-41", "checkpoint": "step-90000",
                    "exploration": "deterministic"}, duration=900)
```

Supply the actual checkpoint identity. Recurrent policies need a fresh hidden state for each episode. Use a fresh callable per episode and keep the policy version fixed. The optional `interventions` metadata describes the event schedule used by an external controller. It does not generate disruptions.

## Reading an episode

```python
from rl_tsc.dataset import Dataset

data = Dataset("runs/collection")
print(data.validate())
header, rows = next(data.episodes())
print(header["episode_id"], rows[0]["executed"])
```

The manifest records the schema version, scenario, demand, fleet, operating system, software versions, timing, controller and reward. The episode header stores the seed and trajectory family. Identify a transition within its dataset by episode ID and start time in seconds. Each row stores the elapsed time separately. A request can be delayed or superseded while a signal is changing.

An executed interval contains its duration followed by the SUMO state strings in sorted signal ID order. `constraints` describes the controller clock at the decision boundary. A pedestrian phase can suspend that clock. The actual indication sequence remains the authority for what happened.

## What the measurements mean

- The foundational crossroads reports four approach queues. The protected junctions report incoming lane queues. Corridors report four approaches in north, east, south, west order for each signal. An absent arm has a zero count.
- A queue reading counts vehicles moving below 0.1 m/s. Queue integrals sum the readings each second. The sum of squares and the square of the sum are accumulated separately. An empty sensor contributes one empty second.
- Vehicle wait counts stopped seconds on monitored approaches. Maximum wait and variance describe the current vehicles at the decision boundary. A stop requires a previously moving observed vehicle.
- Speed uses each vehicle's allowed speed. The time-loss proxy adds the positive part of one minus the speed ratio each second. Entry-based loss follows the vehicles still in the sensor area. The first preceding window starts empty.
- The demand adjustment uses the configured hourly vehicle arrival rate in the final second of the decision. This is privileged demand information. Division requires positive demand.
- Throughput counts vehicles clearing a junction. A vehicle can contribute at each signal in a corridor. Pedestrian throughput counts completed crossings. Waiting pedestrian readings cover stopped people before their first crossing.
- A switch begins at the onset of amber. Clearance accumulates signal-seconds in amber and all-red. Network pressure uses distinct incoming and outgoing lanes per signal. Diagnostic spillback uses an illustrative storage estimate of one vehicle per 7.5 m of outgoing lane. Calibrate it before use with real traffic.

Use the [reward catalogue](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/rewards.md) for the precise equations. The original single-cross reward samples the final queue. The default junction and corridor rewards integrate queue counts over the decision. Choose `queue_integral` to request this explicitly. Rewards that need additional sensors are unavailable until those readings are supplied.

## Version 2 storage

Each episode occupies a compressed file. Observations are stored once at each boundary. Columns of like values, including individual measurement fields, are encoded as JSON and compressed with zlib. This keeps reading and checking an episode possible with the Python standard library. The reader also accepts version 1 files. Start a new directory to write version 2. The writer flushes a temporary block and replaces it atomically. The manifest and episode blocks carry SHA-256 digests. Keep the entire directory when copying a dataset.

Set `byte_limit` in bytes per dataset. The default is one decimal GB. The limit applies to logical file sizes in that directory, with a small reserve for metadata. Allow extra space for filesystem allocation, logs, temporary files and other concurrent tasks. Check the [resource estimate](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/performance.md) before choosing an episode count. Leave the original dataset intact when [relabeling rewards offline](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/offline.md).

## Prepare a local archive

Run `data.archive("runs/collection.zip", byte_limit=50000000)` on a closed collection. The archive contains the manifest, compressed blocks and a SHA-256 inventory. The writer checks the archive before publishing the file and refuses to overwrite an existing destination. Use a local filesystem that supports hard links. Keep enough free space for both copies. The command performs no upload.
