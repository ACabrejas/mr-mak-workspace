# Run independent jobs on one computer

Start with a small plan. With two workers, one can collect data while the other trains. Each process runs its own simulator. Evaluation waits for its training task to finish. Predict storage in **Resources** before changing the workload.

Save the file below as `sweep.json`. The master seed produces separate learner, training, validation, evaluation and collection draws. The short training job tests the workflow.

```json
{
  "root": "sweep-results",
  "seed": 6421,
  "tasks": [
    {
      "id": "short-dqn",
      "kind": "train",
      "seed_counts": {
        "policies": 1,
        "training": 2,
        "validation": 1,
        "evaluation": 1
      },
      "config": {
        "environment": {
          "kind": "single_cross",
          "scenario": "short_blocks",
          "duration_s": 30
        },
        "algorithm": {"name": "dqn", "device": "cpu"},
        "training": {"episodes": 2, "checkpoint_every_episodes": 1}
      }
    },
    {"id": "held-out", "kind": "evaluate", "train_task": "short-dqn"},
    {
      "id": "protected-data",
      "kind": "collect",
      "settings": {
        "scenario": "protected_cross",
        "duration": 60,
        "episodes": 2
      }
    }
  ]
}
```

```sh
python -m junctionrl.sweep sweep.json --workers 2
```

Open `sweep-results/summary.json` and look for the status of each task. The training task puts its checkpoints under `task-short-dqn/run`. The collection task puts its dataset under `task-protected-data/data`. The evaluation writes into the training run and has its own receipt.

To recover, repeat the command with the same plan and directory. Completed tasks keep their receipts. You can change the worker count when restarting. Changes to tasks, seeds or training settings belong in a new output directory.

The [worker reference](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/sweeps.md) covers JSON paths, the Python API and the Linux container recipe. The Ubuntu trial recovered after a forced stop, then reused all completed tasks under a different mount. See **Cloud training** for the build identity and exit codes.
