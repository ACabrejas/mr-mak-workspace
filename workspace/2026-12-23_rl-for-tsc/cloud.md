# Cloud and cluster execution

## Verified Linux image · 24 December 2026

The [Linux container job](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/actions/runs/51611563975/job/159524854041) built the source from a clean checkout of [JunctionRL e264d061](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/tree/e264d06164e8a299ce08bcbc64a7a620e3083e1f). The build used Python 3.12 on Debian Bookworm, PyTorch 2.16.0+cpu and SUMO 1.29.0 through TraCI. The image passed dependency checks, loaded the earlier import name, located the demonstration network and dashboard and ran the headless binaries.

| Build record | Value |
| --- | --- |
| Git revision | `e264d06164e8a299ce08bcbc64a7a620e3083e1f` |
| Local image ID in CI | `sha256:3bc8e4be467a018375baba6a3999657e811afc89e6ea06be27f3cc77db3e6cfb` |
| Size reported by Docker | 619,292,304 bytes |
| Working directory | `/work`, writable bind mount |
| Execution | Two CPUs, runs with one and two workers, one thread per numerical library |

The job built a temporary image and published no registry tag. The ID identifies that specific build. Rebuilding later can resolve different packages. The image size alone cannot tell you how much memory or storage a study will need. Start with one worker and measure a short run with the desired recording profile.

## Follow an interrupted job

The host supplied a JSON plan and kept the output directory. The test killed the container after the first PPO checkpoint. Docker returned 137. A fresh container recovered that checkpoint and reached episode 12, with all 12 episodes present in the training dataset. A separate collection, the run manifest and a held-out evaluation survived container removal.

The next run mounted the same files at `/relocated` and returned 0. The summary pointed to the new directory and the completed task receipts retained their original timestamps. When opening a dataset from the host, join a relative entry in `datasets` to the directory containing `summary.json`. A separate plan deliberately requested an invalid training device. It returned 1 and recorded one failed training task and one blocked evaluation.

Follow the [container exercise](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/e264d06164e8a299ce08bcbc64a7a620e3083e1f/docs/sweeps.md#build-and-run-a-local-linux-container) for the commands and the [dependency table](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/e264d06164e8a299ce08bcbc64a7a620e3083e1f/docs/cloud.md) before choosing a learner. The default image omits SB3-Contrib. Reconstructing and branching earlier decisions still requires the Windows libsumo setup described in **Replay**.

## Optional deployment recipes

The private deployment kit is in `%LOCALAPPDATA%\JunctionRL\Cloud\deploy` on the preparation machine. Open `README.md` for offline validation and recovery, `CHECKLIST.md` for acceptance evidence and `planning/cost-resource-planner.html` for editable estimates. The toolkit itself remains usable without a cloud account.

Both recipes pin the same synthetic plan. One allocation runs two workers, each collecting one 12-second episode. The 15-minute limit covers the whole job. Batch stages work on local scratch and copies an archive to temporary cloud storage. Slurm uses a dedicated persistent directory. A timeout can prevent archive delivery.

**Eight offline tests passed.** They cover configuration checks and synthetic result records. No live scheduler, storage transfer or SUMO run was involved. The Linux verification above covers the local container interface. Batch and Slurm still need their own scheduler checks. Remote execution requires separate approval. **Future work** covers replay and counterfactuals, which need their own platform checks.

## Try the optional Colab workflow

Start locally with **First run**. The [parallel and cloud notebook](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/examples/parallel_and_cloud.ipynb) also includes a small CPU experiment for Colab. A managed runtime can stop before a long run finishes. This project has yet to verify the live Colab workflow.

1. In the cloud notebook, select a CPU runtime. Set `CLOUD_CHECKOUT` to an approved public checkout at the revision you intend to run.
2. Read the installation cell before enabling `INSTALL_ON_COLAB`. It installs the experiment tools and uses headless SUMO through TraCI on Linux.
3. Enable `RUN_COLAB_SMOKE` only for the small setup check. Look for the run manifest, a checkpoint and validation output. The learner may take extra decisions to finish an update before it publishes the checkpoint.
4. Select `BUILD_CLOUD_ARCHIVE` only if you intend to retain the files. Wait for the writer to finish first. The archive keeps the manifest, checkpoints and their pointers together.

Use public source and synthetic traffic in the managed runtime. Keep private run records, licensed network files and credentials in their approved environments. A verified Windows libsumo replay recipe still needs its supported local setup.

Read the [Colab walkthrough](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/cloud.md), [local worker guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/sweeps.md) and [resource estimate](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/performance.md).