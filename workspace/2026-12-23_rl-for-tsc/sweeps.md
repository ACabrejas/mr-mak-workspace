# Run a local sweep

Install the experiment dependencies with `python -m pip install -e ".[experiment]"`. A sweep runs training and measurement collection in separate spawned Python processes. Each evaluation runs after its training task completes and uses the held-out seeds in that training task's manifest. The worker limit applies to the number of concurrent processes.

Save this example as `sweep.json` and run `python -m rl_tsc.sweep sweep.json --workers 2`. The example uses short episodes to check that the workflow runs.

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

A task ID is unique within the sweep and uses lowercase letters, numbers, hyphens or underscores. The sweep expands the master seed into distinct policy, traffic and collection seeds and records them in `sweep-results/sweep.json`. The training configuration follows the [training guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/agents.md). Put seed counts in `seed_counts` and omit explicit seeds from the training configuration. Collection settings also accept `controller`, `profile`, `composition` and `pedestrians`.

Relative output paths resolve from the JSON input's directory when using the command. `run_sweep(config, workers=2, base_directory=...)` exposes the same interface to Python. Call it under an `if __name__ == "__main__"` block when using a script so spawned processes can import the script safely. Supply a directory path with enough room for checkpoints and episode data.

## Recover or inspect a sweep

Repeat the command with the same plan and output directory. Completed tasks have a `result.json` receipt. Interrupted training resumes from the existing runner checkpoint and collection resumes through its collector. Evaluation can be repeated if it ended before publishing its result. You can change the worker count when restarting. Task, seed or configuration changes require a new output directory.

Each `task-<id>` directory contains its own receipt. Training stores its run under `run/`, and collection stores its data under `data/`. Evaluations write their held-out measurements and report under the associated training run, with a receipt under the evaluation task's directory. The top-level `summary.json` collects the results and counts completed, failed and blocked tasks. The command exits with status 1 for a failed or blocked task. The summary leaves each task's metrics together with its own configuration and seeds in the sweep plan, so metrics from different scenarios can be interpreted on their respective scales.

## Build a Linux container locally

The recipe installs the headless SUMO package and CPU PyTorch. It checks the package environment and SUMO executable during the build. [SUMO wheel documentation](https://sumo.dlr.de/userdoc/Downloads.php) · [PyTorch CPU installation](https://docs.pytorch.org/get-started/locally/)

```sh
docker build -t rl-tsc-sweep .
docker run --rm --mount "type=bind,source=$PWD,target=/work" rl-tsc-sweep sweep.json --workers 2
```

Run the second command from a directory containing your sweep JSON. The bind mount keeps your configuration, checkpoints and results on the host.
