# Future work

The first section collects research proposals. The software proposals cover portable replay and a graphical interface.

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

## Software proposal · Graphical interface

**Consider for v0.2 or later.** Design and implementation are outside the first release. Existing SUMO-GUI playback, notebooks and HTML reports remain available.

### Which problem would it solve?

A researcher opening a saved experiment may have several learner seeds, several checkpoints for each learner and thousands of recorded decisions. Suppose the researcher wants to know why a request for a new green left the original movement in service. Today that investigation involves finding the correct run, locating its dataset, identifying the relevant decision and checking the signal timings. An experiment browser could put the request, the signal that actually ran and the applicable constraint on one timeline.

Review the first release’s usability findings before committing to a graphical application. If researchers can complete these tasks easily with the manual and existing tools, defer the work. If they repeatedly lose track of which data belong to which model, trial a local browser with the following exercise.

### First exercise

Open an existing run without starting SUMO or loading model weights. Select a learner and a checkpoint. Find a recorded decision and inspect the observed queues, requested stage, executed signal intervals and reward measurements. Recalculate a supported reward and compare it with the recorded score. Open the matching report. Where playback is available, ask before loading a trusted checkpoint and launch the existing simulator viewer.

Check that the browser leaves the original files unchanged. Compare its readings with the command line on Windows and Linux. A missing dataset, a stale evaluation or an unsupported playback configuration should explain what the reader can still inspect.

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
