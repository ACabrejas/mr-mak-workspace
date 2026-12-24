# Record one decision at a time

A recording lets you see what a policy asked for, which indications were shown, how much time passed and what the traffic did. Start with the queue rule so you can explore the format before training a model.

```sh
junctionrl collect --config examples/configs/collection.json --run runs/collection
junctionrl inspect --run runs/collection
```

The example records three 180-second episodes at the protected crossroads with a mixture of vehicles and pedestrians. Expect **3 episodes, 180 transitions and 540 simulated seconds**. Repeat the same command after an interruption. Completed episode blocks are checked, and any unfinished episode starts again from its seed. Change the output directory if you change the settings.

## Open a decision

```python
from junctionrl.dataset import Dataset

header, rows = next(Dataset("runs/collection").episodes())
row = rows[0]
print(header["seed"], row["time_s"], row["action"])
print(row["executed"], row["duration_s"], row["reward"])
```

The `action` is the stage request. The `executed` list pairs each duration with the signal string actually displayed. The `measurements` include information for analysis that the policy may never see.

| Profile | Keep it when you need |
| --- | --- |
| `minimal` | Observations, requests, indications, original scores and episode boundaries |
| `research` | Queue, waiting, delay, speed, flow and enabled pedestrian readings for trying new scores |
| `diagnostic` | One-second queue traces and downstream measurements for investigating a choice |

## Collect during or after training

**First run** writes learner 15's dataset under `runs/lesson/policies/15/experience`. Resume the experiment from its run root. To collect fresh traffic from the saved learner, use the [checkpoint collection exercise](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/runner-reference.md#collect-fresh-trajectories-from-a-saved-policy). It records the checkpoint identity and evaluates it without updating the weights.

Copy a dataset's whole directory. The manifest and compressed episode blocks are checked when read. Keep the original intact when you relabel scores. Continue in **Offline analysis**, or see the [collection reference](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/collection.md) for storage, inputs and archiving.
