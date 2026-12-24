# JunctionRL 0.3.0 · Release and backlog

Start with **First run** to run a six-episode study on your computer. The [illustrated workbench lesson](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/gui.md) follows a study from the design screen to the recorded signals. Use the [local PDF](media/manual.pdf) when you are offline. It covers 82 reward entries.

[Release downloads](https://github.com/ACabrejas/JunctionRL/releases/tag/v0.3.0) · [Source and examples](https://github.com/ACabrejas/JunctionRL/tree/v0.3.0) · [Online manual](https://acabrejas.github.io/JunctionRL/)

Choose the wheel for installation and the source archive for the notebooks, sample configurations and tests. Compare your download with `SHA256SUMS`. For a searchable offline manual, extract `JunctionRL-manual-html.zip` in full and open `index.html`. Existing scripts can still import `rl_tsc`. Finish active jobs using the package version that started them.

## Choose how to investigate a question

| I want to… | Start here |
| --- | --- |
| Ask an AI agent to design a study and explain the evidence | Use your existing client with the study commands below. |
| Trace a signal change in a recorded episode | Follow the illustrated notebook exercise further down this page. The offline comparison helper uses fixed rules. |
| Inspect a proposed remote job | Use [Cloud training](cloud.md). Leave spending off for the exercise. |

## Work with an external AI agent

Suppose you want to know whether the queues at a protected crossroads depend on the learning algorithm, and whether the answer changes with demand. The agent needs to know which differences you mean to test. Give it a brief like this in a client you trust.

> Compare PPO and DQN on the same protected crossroads under balanced, arterial and tidal demand. Use five learner seeds for each combination and match the training, validation and evaluation traffic across variants. Keep the three traffic sets separate. Show me mean queue length, admissions and completions on held-out traffic. Preview the design locally and wait for my decision.

### Review the design without starting a job

Use the environment from **First run**. The AI client supplies the model. JunctionRL provides a [study interface](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/study.md) that returns JSON from the command line or Python. Use your client's permissions to control which commands it may run and which files it may read. Keep private data out of hosted conversations.

1. Ask the agent to run `junctionrl study discover`. It should check locally installed methods, dependencies, demand profiles and available metrics. A method can appear in the catalogue even if its dependencies are missing. For this question, look for `mean_queue_vehicles`, `inserted` and `arrived`.
2. Have it save an explicit local request as `request.json` and run `junctionrl study preview --workspace my-study --request request.json`. Check `locallyRunnable`, warnings and the resolved settings. The six configurations should account for 30 learner runs on one CPU worker. Check the ordered seeds in each configuration. Match the traffic seeds across variants, then verify the scheduled routes within each demand profile when reading the results.
3. Try a correction. Replace tidal demand with overnight demand for both algorithms. Ask for the new preview and compare the settings with the previous one. The study ID should change. This is a good place to stop the exercise. Neither preview starts a worker.

A local study accepts one to six variants. The training workload counts requested episodes and simulated seconds. Some learners collect extra decisions to finish a rollout. Validation and evaluation take additional time. Recording allowances exclude models, logs and reports. Measure wall time and total storage on a small run before committing to a large one. The project limit of 100 GB includes temporary files.

### Authorise and check one local study

When you are ready to run a particular study, approve the exact request, workspace and `studyId` in your client. The command is `junctionrl study run --workspace my-study --request request.json --approve STUDY_ID`. The ID identifies what you reviewed. A client with unrestricted shell access can supply that ID itself, so require operator confirmation in the host.

Keep the returned `jobId` and `attemptId`. After a disconnect, use `junctionrl study status --workspace my-study --job JOB_ID`. Substitute `plan`, `logs` or `results` for `status` to inspect the original plan, worker log or verified measurements. Repeating the same approved request reconnects to the job. Cancellation refers to a specific attempt. Recovery needs an explicit decision and the original study ID.

Open **Local jobs → Inspect study** in the same workspace to check the agent's account against the saved plan and measurements. For each demand profile, compare the two algorithms only when the routes, draws and learner seeds match. Check admissions and completions alongside queue length. A shorter queue can result from admitting fewer vehicles.

Ask the agent to cite each result with the job, attempt, variant, metric, units and supporting file. A paired difference is the right variant minus the left. The range of learner means shows variation across runs. It gives no confidence interval. Missing evidence or unmatched traffic can leave a comparison unavailable. The agent should explain that gap and stop. You choose whether to commission another study.

## Use the offline comparison helper

### Why did stage 7 take nine seconds?

Open the recording from **First run** and follow a change of stage. In this example, PPO requested stage 7 at 36 seconds while stage 1 still had green. Amber and all red followed. At 45 seconds the signal gave stage 7 green, just as PPO asked for stage 6. The earlier request was served. Its response time was nine seconds. The recording tells us how long the signal took to respond. Individual vehicles may have waited much longer.

### Save the evidence

1. Open **Decisions** for a recorded training episode. Choose the first interval of the request and click **Cite interval**. Repeat at the first matching green. Your policy may request different stages. Use the times in your own recording.
2. Choose **Write note**. Ask whether requesting a stage more often could shorten the wait. Record minimum green and clearance as possible explanations. Select the two sources under **Evidence and claims**.
3. Enter the elapsed time as a **Reconstructed** claim. Under **Add a measurement**, define signal response as the time of first matching green minus the time of the original request. Choose **Add claim**, then **Save note**. Use **View decision** to check each citation.

![A notebook entry links the nine-second wait to the requests at 36 and 45 seconds.](media/research-note.png)

### Compare two decision intervals

In **Designer**, keep the 108-second PPO lesson, the nine-second interval and one local CPU worker. In **Study**, use learner seeds 11, 12 and 13. Keep training traffic 101 through 106, validation 23 and held-out traffic 24 and 25. Record every episode with the research profile. Save the draft with the baseline interval alone.

Return to the note. Choose **Plan investigation**, select the saved revision and enter `6` as the alternative. Choose **Signal response · training**, enter your name as reviewer and select **Preview plan**. At nine seconds each episode contains 12 decisions. At six seconds it contains 18. The traffic exposure stays at 108 seconds.

![Preview of the nine-second and six-second comparison with three learner seeds, one CPU worker and 36 training episodes.](media/research-plan.png)

The preview shows six learner runs across the two intervals. At six episodes each, the training budget is 36 episodes or 3,888 simulated seconds. Validation and evaluation take additional time. The [manual exercise](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/research.md) uses two seeds for a shorter check of 24 episodes.

### Decide how far to go

Under **Offline comparison helper**, inspect the request and citations. **Propose only** lets you review the interval change, request a correction, reject the comparison or accept it as a separate draft. The settings determine what runs. Your written question records why you chose them. Accepting a draft leaves the worker idle. To run that draft later, select it under **Saved revision** and leave the alternative blank.

**Run and report** asks you to confirm one local study. After confirmation, the workbench checks the settings, trains the learners, validates checkpoints, evaluates held-out traffic and returns a cited interpretation. Reopen the same workspace and check **Local jobs** if the browser closes. Use **Retry commentary** if the measurements are available but the interpretation failed. That step reuses the measurements. The researcher chooses the next study.

### Read the comparison

Check **Expected**, **Verified** and **Matched** first. Here the signal comparison requires 18 matching learner and training episode pairs. Changed routes or missing evidence prevent a paired estimate. Inspect served, superseded and unserved requests. Replacing slow requests can shorten the average among those served. A negative difference means the six-second setting had a lower mean. Check each learner before drawing a conclusion.

For a question about journeys, choose **Vehicle time loss · held-out** when preparing the study. This uses the two evaluation draws for each learner, giving six matched pairs here. Check the number of vehicles admitted and the number that completed their journeys as well.

## What has run on Google Batch?

The [London trial](cloud.md) used a development build of the 0.2.2 Python operator to collect four transitions in one synthetic episode. It exercised submission, retrieval and verification. The 0.3 spending controls use simulated provider responses for testing. Live Batch remains experimental. A local approval never authorises a remote job.

## What was checked in 0.3.0?

The [release checks](https://github.com/ACabrejas/JunctionRL/actions/runs/51681668796) covered Windows, Linux, the two package formats, the guides and the Linux container. The installed Windows suite passed 779 tests and 34 subtests with one platform skip.

| Exercise | Evidence |
| --- | --- |
| Give an external agent a new question | An isolated Codex client used the installed interfaces to plan a PPO comparison with raw and processed inputs. After a correction it switched from arterial to balanced demand and added total vehicle time loss as the primary measurement. |
| Authorise one study | Beta approved the corrected plan. The local runner completed both variants in one attempt. The client reconnected, checked coverage and reported the result with citations. |
| Check the answer | The release wheel reproduced the two previews and the measurements from all eight held-out learner and traffic combinations. All 44 citation hashes matched. With one evaluation missing, the client withheld the comparison. |
| Check spending | Simulated submissions tested the saved switch, a stale approval, retry costs and two concurrent requests. No live cloud job ran for this release. |

Two learners and 54-second training episodes were enough to check the software. They cannot establish which representation a researcher should use. See the [external study guide](https://acabrejas.github.io/JunctionRL/docs/study.html) for a reproducible starting point.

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

## Open checks

- Verify replay separately on each proposed SUMO backend. Keep the existing platform limits until identical actions reproduce the reference trajectory.
- Test a complete live browser recovery and verified download in a separately authorised cloud exercise. The London trial used the Python operator.

[Future work](future-experiments.md) describes the acceptance checks and the research questions that still need new experiments.

For a new network, repeat the reconstruction checks on the intended simulator build. Native snapshot continuation diverged in the congested fixture. Vissim remains a compatibility adapter tested with simulated COM objects. The supported examples use SUMO.
