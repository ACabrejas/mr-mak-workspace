# JunctionRL 0.2.2 · Release and backlog

Start with **First run** to run a six-episode study on your computer. The [illustrated workbench lesson](https://github.com/ACabrejas/JunctionRL/blob/v0.2.2/docs/gui.md) follows a study from the design screen to the recorded signals. Use the [local PDF](media/manual.pdf) when you are offline. It has 190 pages and covers 82 reward entries.

[Release downloads](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.2.2) · [Source and examples](https://github.com/ACabrejas/JunctionRL/tree/v0.2.2) · [Online manual](https://acabrejas.github.io/JunctionRL/)

Choose the wheel for installation and the source archive for the notebooks, sample configurations and tests. Compare your download with `SHA256SUMS`. For a searchable offline manual, extract `JunctionRL-manual-html.zip` in full and open `index.html`. Existing scripts can still import `rl_tsc`. Finish active jobs using the package version that started them.

## What changed in 0.2.2?

You can now [review a Google Batch job](cloud.md) in the workbench, close the browser and return to the same attempt. Start with `--batch-preview` to inspect the plan offline. A separate experimental mode, `--batch-live`, allows a user with the appropriate permissions to submit a job, check its status, cancel it or retrieve the results. Each submission needs explicit confirmation.

The London trial used the Python operator to collect four transitions in one synthetic episode. It exercised submission, retrieval and verification. Browser tests used simulated responses. No policy was trained in the cloud. See [Cloud training](cloud.md) for the evidence and remaining limits.

## What was checked in 0.2.1?

The following checks refer to the [earlier release workflow](https://github.com/ACabrejas/JunctionRL/actions/runs/51647859657).

| Exercise | What happened |
| --- | --- |
| Install and run | The Windows full installation passed 575 tests with one platform skip. GitHub tested both the wheel and source distribution on Windows and Linux. |
| Recover a local run | A checkpoint interruption was followed by a second attempt. Both 108-second variants completed with the original ordered seeds. Each had nine validation measurements and six learner results on held-out traffic. |
| Inspect a Linux run on Windows | The container wrote four episodes. A separate Windows installation read all 32 decisions without loading the model. All recalculated rewards agreed and all 20 non-model files retained their original checksums. |
| Verify a copied report | After relocation, a changed evaluation or missing HTML report produced an error identifying the file. Restoring the original files allowed the check to pass. |

The [tested revision](https://github.com/ACabrejas/JunctionRL/tree/e95a1eefd99db11def2f192c1b8f0db9e56078ad) includes a local browser interface, offline Google Batch and Slurm export, and an experimental Python Batch operator. The scheduler tests used a simulated Google Cloud CLI. See **Cloud training** for what still needs live verification.

## Earlier learning checks

The [private validation report](media/validation.pdf) covers the original 24 learners trained for 1,500 episodes. Its measurements belong to the earlier learning-pipeline study. The short 0.2.1 exercises above check reproducibility and recovery. They cannot establish how two algorithms rank on new traffic.

## Which results am I looking at?

**Diagnostics** is a short software check with six training episodes per method. Use it to find the fields recorded by each optimiser. **Explorer** opens the older research runs. They contain traffic outcomes and episode histories, but the original training did not save optimiser losses. **Studies A to C** describes the questions, comparison rules and limitations of those runs. **Release validation** follows freshly trained policies with both forms of input and independently held traffic.

The original models and datasets remain in the local development checkout under `runs`. The wiki keeps the explanatory material, visual examples and selected summaries so the project can be read from another computer. Copying the wiki alone will not recover a checkpoint. Check local storage before adding data. The project ceiling is 100 GB including temporary files.

## Next release

- **0.3** · Keep the research notebook, evidence references and supervised agent proposals together. Accepting a draft and authorising execution are separate decisions. See **Future work**.

For a new network, repeat the reconstruction checks on the intended simulator build. Native snapshot continuation diverged in the congested fixture. Vissim remains a compatibility adapter tested with simulated COM objects. The supported examples use SUMO.
