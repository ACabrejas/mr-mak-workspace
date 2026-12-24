# Watch what the controller asked for

Play the comparison film in **Project overview**. Follow a moment when vehicles arrive at a red light. The queue line counts halted vehicles on every incoming lane, including lanes outside the frame.

## Replay the lesson

Complete **First run** to create the local checkpoint. This headless command uses its saved traffic settings and prints the final metrics as JSON.

```sh
python -m junctionrl.watch --headless --run runs/lesson --policy-seed 15 --seed 50
```

Run the same command with `--policy fixed` to compare the fixed reference on the same seed. To open SUMO-GUI on a supported desktop, use `--gui --speed slow` in place of `--headless`. The GUI connects to a separate simulator through TraCI. The Windows headless example uses in-process libsumo. Only load checkpoints you trust.

## Historical exploratory pair

The two earlier PPO runs used the eight-stage crossroads, arterial demand, 900 simulated seconds and policy seed 41. Each used four validation seeds and eight evaluation seeds.

```sh
python -m junctionrl.watch --run runs/morning/queue_sum --policy-seed 41 --seed 1001 --gui
python -m junctionrl.watch --run runs/morning/queue_squared --policy-seed 41 --seed 1001 --gui
```

Use them only if the original `runs/morning` files are available. The squared reward puts a larger penalty on long individual queues. A single learner seed per objective cannot show how the comparison changes across retraining runs. See [playback settings](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/watch.md).
