# Future work

The first section collects research proposals. The software plans cover portable replay, remote execution and extensions to the workbench.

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

## Software verification backlog

1. **Keep the external client exercise reproducible.** On each release candidate, use a clean install and a fresh brief. Check discovery, a correction, an unsupported configuration and the revised workload. For an authorised local fixture, compare the agent's cited figures with the saved evidence. Remove one required file from a disposable copy and confirm that the affected comparison is withheld. Keep verification separate from scientific training campaigns.
2. **Retain offline spending checks.** A new workspace must block a credit-funded job. After a simulated approval, switch spending off, reopen the workspace and replay the old request. Check that no provider upload occurs, cancellation remains possible in live mode and older approvals stay invalid after re-enabling. Include two variants competing for the remaining allowance.
3. **Verify live recovery only with separate approval.** The [London trial](cloud.md) used an earlier Python operator. A future browser exercise should reconnect to a known job after a disconnect, verify scheduler status, exercise cancellation and retrieve a successful archive. Any retry needs a new estimate, attempt ID and approval. Verify the downloaded evidence on another machine without credentials or model weights.

## Candidate improvements to the workbench

The current [notebook lesson](README.md) covers one local investigation. The following ideas need separate assessment before work begins.

- Compare the distribution of served waits alongside superseded and unserved counts. Check whether a shorter mean hides a longer tail on an individual approach.
- Let a researcher inspect a collection before choosing an offline learning split. Show gaps in coverage and keep related trajectories together.
- Where replay has passed the platform checks, let a researcher inspect the evidence for a reconstructed decision before comparing feasible alternatives.

### Engineering constraints

Keep the interface optional so scripts and headless jobs continue to work independently. Read the package’s capability declarations and use its existing configuration validators, execution routines and report generators. A configuration should survive a round trip through the interface with the same resolved settings. Custom components remain Python code. The interface can expose their registered parameters and point to the relevant manual section.
