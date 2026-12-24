# Decide what to penalise

Open **Reward lab**. Press **Two queues**, then **All in one lane**. Both arrangements contain 20 waiting vehicles. The sum of the queues stays at 20. When the two queues each contain 10 vehicles the sum of squares is 200. When one queue contains 20 it becomes 400.

## Choose when to measure

| Question | Catalogue entry |
| --- | --- |
| How many vehicles were halted at the decision's end? | `queue_sum` |
| How many halted vehicle-seconds accumulated during the decision? | `queue_integral` |
| How can a long individual queue count more heavily? | `queue_squared_integral` |
| How can waiting on foot count alongside waiting in a vehicle? | `modal_wait_time` |

The first two questions use different units. A single end reading may miss a queue that built and cleared during the hold. The short lesson accumulates a negative queue count each second, so its scores can be rebuilt with `queue_integral`.

## Check a recorded score

Use the collection from **Record data**.

```python
from junctionrl.dataset import Dataset
from junctionrl.reward_catalog import score_reward

_, rows = next(Dataset("runs/collection").episodes())
row = next(row for row in rows if row["reward"] < 0)
print(row["reward"], score_reward("queue_integral", row["measurements"]))
```

The two values should agree. To try a different score, first check which fields it needs. Choose **Record data** before collecting a large sample. See the [82-entry reference](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/reward-reference.md) for exact equations, inputs and weight presets.
