# Choose a reward

**Reward lab** includes all 82 catalogue names, sensor requirements and executable examples. The table here introduces ten common choices. In the PDF manual use the clickable Reward reference index. The local source for this reference is `docs/reward-reference.md`.

Choose the population, measurement window and units before choosing the formula. Two queues of length two and one queue of length four have the same total. They yield different penalties if the individual readings are squared first.

| Catalogue name | Quantity penalised or rewarded |
| --- | --- |
| `queue_sum` | Number waiting at the end of a decision |
| `queue_squared` | Sum of individual squared queues |
| `queue_total_squared` | Square of the total queue |
| `queue_integral` | Queued vehicle-seconds |
| `queue_squared_integral` | Sum of individual squared queues accumulated every second |
| `average_speed` | Mean speed relative to each vehicle's allowed speed |
| `modal_wait_time` | Weighted vehicle and pedestrian stopped time |
| `delay_fairness` | Stopped vehicles with a larger penalty for longer waits |
| `mean_momentum` | Mean mass times speed on monitored approaches |
| `network_pressure` | Sum of absolute queue imbalances between incoming and outgoing lanes |

## Check the time window

The original `queue_sum` and `queue_squared` training options retain the environment's sampling convention. The two-stage crossroads samples after the action. The five complex junctions sum the score at every second. The offline catalogue uses explicit integral names. Look at the dataset metadata before relabelling.

## Score a stored record

```python
from rl_tsc.dataset import Dataset
from rl_tsc.reward_catalog import score_reward

header, rows = next(Dataset("runs/collection").episodes())
m = rows[0]["measurements"]
print(score_reward("queue_integral", m))
print(score_reward("delay_fairness", m, alpha=0.5))
```

Use the [equation and sensor reference](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/rewards.md) for published reward definitions, weights and additional inputs. A missing sensor can make a particular comparison impossible. Use **Record data** to choose the measurements before collecting a large sample.
