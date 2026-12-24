# Ask a new question of old traffic

In **Data lab**, switch from **Exact queues and stage** to **Grouped counts and clock**. Grouping makes some observations look alike. An observation and request can become common after grouping even if their exact combination was rarely recorded.

## Score the same decisions twice

Use the dataset from **Record data**. The base package can read it without starting SUMO.

```python
from junctionrl.offline import OfflineData

data = OfflineData(["runs/collection"])
available = data.available_rewards()
for name in ("queue_integral", "queue_squared_integral"):
    if name in available:
        print(name, sum(row["reward"] for row in data.transitions(reward=name)))
```

The scores can differ because the weight on a long queue changes. The vehicles still behaved as recorded and the signal did not change. Open **Branch lab** to see a rerun with a different request.

## Keep related episodes together

One recorded episode and its alternatives share a family. Keep the family in one partition when splitting a dataset. Reusing the same traffic seed can link episodes across collections. Inspect the resulting train, validation and evaluation sizes before fitting.

```python
split = data.split(seed=314, validation=0.2, held_out=0.25)
print(len(split.train), len(split.validation), len(split.evaluation))
```

Three demonstration episodes give little coverage. To try the standalone fitting example use the [batch guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/batch-learning.md). It separates the five offline learners from fitted policy evaluation, which estimates the value of a specified policy. See the [dataset analysis guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/offline.md) for projections, relabelling and coverage.
