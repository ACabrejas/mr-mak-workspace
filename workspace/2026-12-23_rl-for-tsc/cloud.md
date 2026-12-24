# Run a small experiment in Google Colab

Open [Parallel collection and cloud training](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/examples/parallel_and_cloud.ipynb) to follow the optional Colab workflow. The notebook starts with a local storage and runtime estimate. The Colab cells require a separate decision to install dependencies, start training and make an archive.

## Prepare the checkout and runtime

Choose a CPU runtime. The SUMO simulation in this exercise uses the CPU and the small PPO policy is configured for CPU training. Keep the source revision and dependencies with the run so you can reproduce the setup later. Managed Colab runtimes have time and resource limits and may stop before a training run finishes. [Colab FAQ](https://research.google.com/colaboratory/faq.html)

Open the notebook from an approved public repository and prepare a checkout of the same revision in the runtime. Set `CLOUD_CHECKOUT` to its location. Run these commands in a shell in the runtime after replacing `replace-with-reviewed-commit` with the commit you intend to use.

```sh
git clone https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control.git /content/Vissim_RL_Traffic_Lights_Control
REVISION=replace-with-reviewed-commit
git -C /content/Vissim_RL_Traffic_Lights_Control checkout "$REVISION"
git -C /content/Vissim_RL_Traffic_Lights_Control rev-parse HEAD
```

Use public source and synthetic traffic for the exercise. Keep access tokens, private network files, licensed Vissim material and private run data in their approved environments. Hosting a notebook or a file in a runtime sends it to that service. Mount a drive only if you have authorized that access and need it. [Colab file access](https://research.google.com/colaboratory/faq.html#using-colab)

Enable `INSTALL_ON_COLAB` and run that cell. It installs the checkout with the experiment extra, including the pinned SUMO package and Stable-Baselines3. The Linux runner uses headless SUMO through TraCI. The verified reconstruction notebook uses Windows libsumo 1.29.0. Keep verified replay recipes with their supported simulator setup. [Reconstruction guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/reconstruction.md)

## Run a smoke test

Enable `RUN_COLAB_SMOKE` and run its cell. The test configures one short training episode, one learner seed and one separate validation seed. The evaluation seed is also reserved separately. The training runner can collect additional decisions to finish a rollout and update before publishing the checkpoint. It writes the manifest, checkpoint and validation output under `CLOUD_RUN`.

The smoke test checks that the environment, policy and checkpoint work together. For a study, plan the resource budget and seed splits before running a larger configuration. Use matched scenarios and held-out traffic seeds for evaluation. Measure the CPU and simulator workload before deciding whether an accelerator is useful. The optional parallel benchmark is intended for a local machine you control. [Experiment runner](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/experiments-runner.md) · [Performance guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/performance.md)

## Retain a checkpoint

Wait for the training writer to finish. Enable `BUILD_CLOUD_ARCHIVE` to package the completed run inside the runtime. The archive contains the run directory, including `manifest.json`, validation data, the policy directory, checkpoint files and latest pointers. Use the Files panel to download it manually if you want a local copy. The notebook leaves transfer and storage decisions to you. The runtime's local disk is temporary. [Colab runtime storage](https://research.google.com/colaboratory/faq.html#where-is-my-code-executed-what-happens-to-my-execution-state-if-i-close-the-browser-window)

Extract an archive from a trusted run before opening its model. Stable-Baselines3 checkpoints contain serialized Python objects. Use the compatible project revision and dependency versions recorded in the manifest. For a local headless playback check, run the following command after placing the extracted directory in `runs`.

```sh
python -m rl_tsc.watch --headless --run runs/rl-tsc-smoke
```

To continue a planned run, keep the whole directory and use the experiment runner's resume command. To compare a policy with its baselines, use the evaluation command from a consistent simulator setup. An evaluation run on a different platform or SUMO backend should record that change. [Watch a SUMO controller](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/watch.md) · [Experiments and checkpoints](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/experiments-runner.md)
