# Watch a controller

## A fixed plan

```powershell
python -m rl_tsc.watch --scenario protected_cross --composition mixed_urban --pedestrians 240 --gui
```

Choose `--speed slow`, `normal`, `fast` or `unlimited`. SUMO-GUI opens only when you include `--gui`. Windows uses TraCI for that connection. Omit the flag to run in-process without a window.

## Local PPO checkpoints

Both local experiments used the vehicle-only eight-stage protected crossroads with arterial demand. The 900-second horizon contains 300 decisions. A PPO update uses one complete episode and minibatches of 60. Both runs used CPU, policy seed 41, four validation seeds and eight evaluation seeds.

```powershell
python -m rl_tsc.watch --run runs/morning/queue_sum --policy-seed 41 --seed 1001 --gui
python -m rl_tsc.watch --run runs/morning/queue_squared --policy-seed 41 --seed 1001 --gui
```

The second policy penalises the sum of individual squared queues. Compare the service on each approach and check how many scheduled vehicles entered the network. Open `runs\morning\review\index.html` in a browser for the local plots. Regenerate them with `python examples/training_review.py`.

These are exploratory runs from revision `785ea80`. One learner seed per objective gives no estimate of the variability between training runs. [Playback options](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/watch.md)
