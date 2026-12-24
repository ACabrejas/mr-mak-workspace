# Cloud and cluster execution

## What can I run in JunctionRL 0.2.2?

The workbench runs CPU studies on your own machine. It also exports one reviewed variant at a time for Google Cloud Batch or Slurm. Inspecting the files is free of scheduler activity. Submitting a job may incur charges.

From the [source archive](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.2.2), start in the directory containing `examples`. With the deployment extra installed, try

```sh
python -m pip install "junctionrl[deploy]==0.2.2"
junctionrl-deploy --config examples/configs/matched-9s.yaml --target batch --out batch-review
junctionrl-deploy --config examples/configs/matched-9s.yaml --target slurm --out slurm-review
```

Open each `plan.json`. Compare the three learner seeds and the ordered training, validation and evaluation traffic lists against the YAML. Review CPU, memory, time limits and output storage before considering submission. These commands only create local files.

The [experimental Batch operator](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/deployment.md) keeps a journal of the reviewed plan, scheduler handles and attempts. If submission times out, reconnect to the recorded job before trying anything else. On retrieval, check the report and verify that the models and recordings you need are present before removing the remote copy.

## Review one job offline

Install `junctionrl[gui]==0.2.2` and start the workbench with `junctionrl-gui --workspace my-study --batch-preview`. The [workbench lesson](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/gui.md#6-preview-one-google-batch-job-offline) provides fictional identifiers. In **Study**, add a six-second alternative to the nine-second baseline. Under **Review & jobs → Review Batch**, choose **Variant 1**. The receipt counts it as the second entry because **Baseline** comes first.

Choose **Prepare review**. Expand **Reviewed YAML and deployment files** and compare the ordered seeds in `config.yaml` with the study. Check machine size, duration and destination in `job.json`. Reopen the same workspace and find **Local jobs → Batch history**. Preview requires no Google account and cannot submit a job.

## When can a browser action incur charges?

The experimental `--batch-live` mode uses the local Google Cloud CLI. Its browser tests used simulated provider responses. Start it only with an authorised identity, a private workspace and approved resources. Follow the [live procedure](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/gui.md#7-use-google-batch-with-explicit-approval). Never use the preview placeholders for a live job.

1. Review one CPU variant and obtain approval for that attempt and its expected costs. **Submit live job** transfers files and requests execution after you enter the attempt ID and confirm. The time limit does not cap the bill.
2. Closing the browser leaves the job running. Reopen **Batch history** and select **Refresh status**. If submission timed out, reconcile that attempt before considering a retry. After cancellation, refresh until the provider confirms the outcome.
3. For a successful job, copy the archive basename from the log into **Retrieve and verify**. Check the digest before importing trusted evidence. Import leaves the model files unopened. Downloads and retained storage can incur charges.

## London trial · 24 December 2026

The development Python operator submitted one collection task to Google Cloud Batch in London. A dedicated worker used a private regional bucket and registry. The [Linux build](https://github.com/ACabrejas/JunctionRL/actions/runs/51662538087) came from `856dc61` with JunctionRL `0.2.2.dev0`, Python 3.12 and SUMO 1.29.0 through TraCI. The source field in the run manifest was empty, so revision attribution relies on the image build. All eleven layer digests and the configuration matched after upload. The registry manifest digest was `sha256:aad42179e51ccb5c3dc9613aa9bc111e0deac25b3881cdf7331cd2a32e4cb918`.

| Check | Evidence |
| --- | --- |
| Execution | The queue rule ran on `protected_cross` for 12 simulated seconds with seed 1892932127. One task succeeded with exit code 0. No training took place. |
| Retrieval | The 3,693-byte archive matched the operator journal, attempt and reviewed inputs. Its SHA-256 was `5d492f89ebb538ba2c00a857750aa882ace44cfda7df765e6ea9b9cf7350c911`. |
| Independent verification | The Windows check recovered four consecutive three-second transitions and the terminal boundary. All four recalculated queue integrals matched the recorded zeros. This fixture says nothing about controller performance. |
| Cleanup | The job, trial objects and image were removed. Checks found zero instances, disks and reserved addresses. Final billing reconciliation remains open. |

The [earlier development checks](https://github.com/ACabrejas/JunctionRL/actions/runs/51654202836) passed on Windows and Linux. A separate Windows check opened Linux Docker results twice through simulated transport and verified eight report files without loading model weights.

## What the Linux check established

The [0.2.1 Docker job](https://github.com/ACabrejas/JunctionRL/actions/runs/51647859657/job/159646184083) built [e95a1ee](https://github.com/ACabrejas/JunctionRL/tree/e95a1eefd99db11def2f192c1b8f0db9e56078ad). This temporary image used Python 3.12, CPU PyTorch and SUMO 1.29.0 through TraCI. Docker reported 620,708,121 bytes and image ID `sha256:443e163b3f886b5e568954ea0561208a1184e1408412dd27941623f850ea2ba5`. No registry image was published.

A forced stop returned 137. Recovery and repeat execution returned 0, while a deliberately failed task and its blocked dependent returned 1. After moving the Linux demo to Windows, the workbench reconstructed the rewards on all 32 decisions, including the last decision at 63 seconds with reward −167. All 20 non-model files retained their original digests. This exercise checks moving results between machines. Windows libsumo remains the supported backend for replaying a simulator state.

## Before live deployment

Verify the project, service account, eligible credits and their expiry, image digest, storage, log retention and cleanup responsibility. Require explicit approval for external transfers and execution. Stop at local export if zero additional expenditure cannot be assured.

## Historical Linux exercise · 0.1.0

The earlier review used image `sha256:3bc8e4be467a018375baba6a3999657e811afc89e6ea06be27f3cc77db3e6cfb` at revision `e264d061`. Its [original CI record](https://github.com/ACabrejas/JunctionRL/actions/runs/51611563975/job/159524854041) records the first interruption test.

The host supplied a JSON plan and kept the output directory. The test killed the container after the first PPO checkpoint. Docker returned 137. A fresh container recovered that checkpoint and reached episode 12, with all 12 episodes present in the training dataset. A separate collection, the run manifest and a held-out evaluation survived container removal.

The next run mounted the same files at `/relocated` and returned 0. The summary pointed to the new directory and the completed task receipts retained their original timestamps. When opening a dataset from the host, join a relative entry in `datasets` to the directory containing `summary.json`. A separate plan deliberately requested an invalid training device. It returned 1 and recorded one failed training task and one blocked evaluation.

## Try the optional Colab workflow

Start locally with **First run**. The [parallel and cloud notebook](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/examples/parallel_and_cloud.ipynb) also includes a small CPU experiment for Colab. A managed runtime can stop before a long run finishes. This project has yet to verify the live Colab workflow.

1. In the cloud notebook, select a CPU runtime. Set `CLOUD_CHECKOUT` to an approved public checkout at the revision you intend to run.
2. Read the installation cell before enabling `INSTALL_ON_COLAB`. It installs the experiment tools and uses headless SUMO through TraCI on Linux.
3. Enable `RUN_COLAB_SMOKE` only for the small setup check. Look for the run manifest, a checkpoint and validation output. The learner may take extra decisions to finish an update before it publishes the checkpoint.
4. Select `BUILD_CLOUD_ARCHIVE` only if you intend to retain the files. Wait for the writer to finish first. The archive keeps the manifest, checkpoints and their pointers together.

Use public source and synthetic traffic in the managed runtime. Keep private run records, licensed network files and credentials in their approved environments. A verified Windows libsumo replay recipe still needs its supported local setup.

Read the [Colab walkthrough](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/cloud.md), [local worker guide](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/sweeps.md) and [resource estimate](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/performance.md).
