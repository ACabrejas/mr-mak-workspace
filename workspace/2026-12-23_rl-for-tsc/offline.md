# Work with recorded transitions

Open **Data lab** to compare distributions and inspect how coverage changes with the observation. For a simulator-free fitting exercise install the batch extra and run `python examples/batch_learning.py`. The five learning options are behaviour cloning, Fitted Q Iteration, discrete CQL, discrete BCQ and IQL. Fitted Q Evaluation measures a specified policy. All use flat observations and a discrete request. The software manual gives the split, target and inference conventions.

`OfflineData` reads dataset shards using only the Python standard library. Pass dataset directories or open `Dataset` objects. The reader opens one compressed episode at a time and validates its checksum and decision order. Filter on exact values in the dataset metadata.

```python
from rl_tsc.offline import OfflineData

data = OfflineData(["runs/fixed", "runs/queue"], where={"scenario": "protected_cross"})
for episode in data.episodes():
    print(episode.source, episode.header["episode_id"], len(episode.rows))
```

Episode headers include the traffic seed, family, parent and branch identifiers. Rows are sequential within each episode. Across datasets, the reader visits sources in path order and episodes in stable shard order. Always use `episodes()` for returns, recurrent inputs and other computations that need trajectory boundaries.

## Relabel rewards and select observations

`available_rewards()` lists the catalog names with sufficient measurements on every selected row. `reward_availability()` reports missing and invalid measurement counts by reward. Check catalog parameter requirements separately for rewards with configurable reference values. Relabeling preserves each row's recorded action, executed signal sequence, durations and boundary flags. It replaces the reward in the returned copy. Missing fields raise an error with the dataset, episode and timestamp.

```python
if "queue_mean" in data.available_rewards():
    for batch in data.batches(64, reward="queue_mean", projection="queues_stage"):
        print(len(batch))
```

Use `recorded` for the original observation, `queues` for incoming queue counts, `queue_presence` for indicators of nonempty queues, and `queues_stage` for incoming queues followed by current stages. Projections apply to both boundary observations and support the packaged isolated and corridor layouts. Keep the source layouts compatible before stacking observations or comparing actions. Relabeling can change the return associated with a trajectory. The observed transitions still came from the original controller and its action history.

## Split and inspect coverage

```python
split = data.split(seed=314, validation=0.2, held_out=0.25)
training = data.sample(64, seed=2718, families=split.train, balance_by=("demand",))
evaluation_coverage = data.coverage(families=split.evaluation, projection="queues_stage")
```

Use consistent family identifiers when datasets contain related episodes, such as a replay and its counterfactual branches. The split puts all members of each family and all episodes with the same traffic seed in one partition across datasets. Use `split.validation` for model selection and `split.evaluation` for held-out scoring. By default the split uses scenario, demand profile, fleet composition and pedestrian demand as strata. Use `stratify_by` with a tuple of metadata keys to change the strata. For small strata, check the actual split with `coverage`. It counts families, episodes, branches, transitions, simulated seconds and requested actions by stratum. Supply a projection to also count observed state and requested-action pairs.

Sequential batches may contain decisions from adjacent episodes. Their boundary flags identify the last decision in each episode. Seeded sampling draws transitions uniformly without replacement. To rebalance, supply metadata keys in `balance_by`. The sampler assigns one draw at a time across strata and redistributes slots when a stratum runs out of decisions. Within each stratum the draw is uniform without replacement. To weight each episode equally, work from the episode iterator.

## Estimate observed returns

Run `python examples/offline.py runs/fixed --max-episodes 100 --gamma-per-second 0.99` from a checkout with the base package installed. The example averages complete recorded returns by initial observation and requested action within each scenario, controller and reward. It discounts the next decision value using the per-second factor raised to the elapsed seconds. The SB3 training configuration uses its own per-decision `gamma`. The estimate describes the logged trajectories and their continuation policies. Sample counts show which initial state and action pairs were observed.

With the SUMO and Gymnasium extras installed, run `python examples/offline.py --collect runs/offline-demo` to collect two 30-second episodes, reconstruct the first episode's signal indications from its saved intervals and relabel its decisions with `queue_mean`. The reader reconstructs the indications using `signal_seconds(episode)`, which expands the recorded intervals without starting a simulator.
