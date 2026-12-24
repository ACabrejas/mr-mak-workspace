# Future work

The first section collects research proposals. The software plans cover portable replay, remote execution and supervised research assistance.

The three working papers use one synthetic junction and a single demand profile. The proposed studies would require fresh traffic and independent training runs. The separate release validation exercise checks the learning pipeline.

## 1. When can the controller decide less often?

Start with the timing question in Study B. Repeat one reward at two intervals on a junction with different stage geometry. Keep the arrival schedule and simulated exposure paired. Include an alternative minimum green to see whether the result depends on the six-second clock. Measure wall time alongside signal changes and clearance onsets. Recurrent or masked policies would add a separate experimental factor.

## 2. Which lanes benefit from a quadratic penalty?

For Study A, link each long wait to the lane, competing movements and earlier service. Measure the distribution across approaches over more independent training runs. A comparison of linear queues with lane squares addresses the most promising secondary outcome without repeating all five reward families.

## 3. Do more recorded alternatives improve offline learning?

Study C measures coverage and sensitivity. Test their practical value by holding the interaction budget fixed and varying how many seconds are spent on prefix replay and alternative actions. Separate complete trajectory families before fitting. Compare held-out policies on disjoint traffic, including the demand build-up and congested parts separately.

## Before a campaign

Use the manual chapter **Design an experiment** to select the horizon, pilot and evaluation separation, learner replication and primary outcomes. Check that the chosen measurements support relabelling. Calculate storage for the full collection and temporary files. A new scientific campaign or cloud execution requires a separate decision.

## Software proposal · Replay on Windows and Linux

**Current limitation.** Ordinary training and collection can use Linux with TraCI. Study C relies on replaying the original actions up to a decision before trying alternatives. JunctionRL currently permits this only on Windows with in-process libsumo 1.29.0. Native snapshot reload diverged in earlier checks.

Detect the operating system, installed SUMO version and active backend at runtime. Keep the verified Windows path. Test Linux with TraCI and, where available, Linux libsumo independently. Select a replay method only for combinations that pass validation. For unsupported combinations, explain the limitation and leave ordinary experiments available.

**Acceptance test.** On each platform, compare an uninterrupted run with a fresh replay of the same seed and actions. Check vehicles, signals, observations and rewards through arrivals, lane changes and congestion. Repeat the original action after a branch and verify that continuing the main trajectory gives the reference result. Record the first divergence, backend, version and runtime. Test cross-platform replay separately before moving a Windows reference to Linux.

## 0.2.2 · Run a study remotely

The local workbench arrived in 0.2.0. It already opens recorded decisions, compares learners, manages local jobs and exports scheduler recipes. The next exercise starts with a verified local plan and a separate decision to use Google Batch. Check a real submission, retrieve the results and confirm cleanup within the authorised budget. Then connect the remote workbench controls and repeat the exercise.

A useful acceptance test is to close the browser during execution, reopen it, reconnect to the same job, and check the scheduler state before requesting cancellation or recovery. Verify that a retry has a new attempt ID and cannot duplicate completed work. A second machine should open the downloaded results without credentials or model weights.

## 0.3 · Review an agent’s proposed experiment

Start with an observed delay between a request and a change of signal. Save the decision, the question and a proposed measurement in the notebook. Ask an agent to compare six- and nine-second intervals with paired demand. The reviewer should see the settings, traffic seeds, workload, expected outcome and uncertainties before accepting a new draft.

Try editing the underlying study while the proposal is open. A stale proposal should be refused. Accepting a corrected draft must leave execution idle until an operator separately authorises the exact revision, target and budget. Preserve the original evidence, corrections, contrary observations and conclusions.

### Possible later additions

| Task | What the user could do |
| --- | --- |
| Prepare a scenario | Inspect layouts, turns, signal stages, demand, fleets and pedestrian service. Open SUMO’s network editor for geometry changes. |
| Configure a controller | Choose a classical rule or learning method, inspect observation features and reward formulas, and check which combinations the simulator supports. |
| Plan a study | Edit seeds, budgets, sweeps and worker limits. Estimate time and storage. Save the configuration and review the equivalent command before launch. |
| Manage execution | Start, interrupt and resume jobs. Follow progress, updates and checkpoint creation. Keep simulations in separate worker processes. |
| Analyse results | Compare validation and held-out measurements, review diagnostics, inspect paired traffic outcomes and export figures, tables or films. |
| Work with recorded data | Validate and combine collections, check coverage, split related trajectories together, relabel rewards and configure offline learning. |
| Examine alternatives | Select a supported decision, verify its reconstruction and compare alternative actions over a common time horizon. |

### Engineering constraints

Keep the interface optional so scripts and headless jobs continue to work independently. Read the package’s capability declarations and use its existing configuration validators, execution routines and report generators. A configuration should survive a round trip through the interface with the same resolved settings. Custom components remain Python code. The interface can expose their registered parameters and point to the relevant manual section.
