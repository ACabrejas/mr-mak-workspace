# Engineering decisions

## Who decides what runs?

The researcher sets the question and accepts the design. Their external AI client translates the brief into explicit configurations and interprets the returned measurements. JunctionRL checks the settings and calculates the results. This lets a second reader inspect the same plan, files and comparisons without the original conversation.

One approval covers the reviewed local study, including its variants and learner seeds. A change of destination, configuration or requested metric requires a new preview. The study ID lets the runner detect a change. Human consent depends on the host's command permissions. A client with unrestricted shell access can invoke training directly. Keep approval in the host and restrict access to private files.

## Why keep the offline comparison helper?

A researcher tracing one delayed green may already know exactly which interval to change. The [notebook exercise](README.md) binds the selected evidence, saved revision and measurement to that question. Its fixed rules work offline without a model. A reviewer can accept a proposal as a draft while leaving the worker idle. If commentary fails, the verified measurements remain available. The researcher can inspect them and decide whether another study is warranted.

## Why require a separate cloud approval?

A local study ID says nothing about the price of a remote VM. The [Batch operator](cloud.md) checks the workspace setting and the estimated gross cost of each attempt before staging files. Spending starts off, with a zero limit. Credits affect the eventual invoice and can expire. Counting gross commitments before credits lets the operator check all variants and retries against one allowance.

A failed connection can leave a job running. Reopen the existing attempt and check the provider state before considering recovery. Turning spending off prevents new commitments while preserving access to cancellation. An estimate cannot guarantee a final bill.

## Why compare scheduled routes in 0.2.1?

At the same junction, three learners and two reference controllers should face the same scheduled journeys for each evaluation draw. Identical vehicle counts can hide a different mix of turns. The workbench compares route fingerprints, flags missing evidence and keeps the reference for each decision interval separate. A six-second clock and a nine-second clock can offer different switching opportunities even to the same fixed rule.

## How do we recover a study?

Keep the original run directory, package version and job receipt. If training stops during a checkpoint save, validation follows the committed history. If you copy the results, verify the report before analysis. Report checksums cover the listed files. Model compatibility and episode readability need separate checks.

## What did the original 0.1.0 learning checks investigate?

We want to know whether a controller learns a reproducible policy and whether we can explain the observed traffic outcomes. The first comparison uses the four-stage arterial crossing and the eight-stage protected crossroads. Both allow through traffic and turns. The second gives a controller more ways to serve movements separately.

Each of PPO and Double Dueling DQN receives the old observations and the revised policy inputs in separate runs. Within a junction, every learner sees the same ordered traffic demand. We initialise each combination three times. The two representations differ in their numerical scales, how they encode stage identity and the width of the first layer. A difference between them cannot be attributed to normalisation alone.

Each training episode begins empty and lasts ten minutes. We include that initial loading period because the question concerns this complete finite episode. One request every six seconds gives 100 decisions per episode. We save a checkpoint every 250 episodes through episode 1,500. Eight validation sequences show how traffic changes during learning. Thirty other traffic sequences are reserved for the final comparison. The three trained policies in each group are the independent learner observations.

The primary measure includes the waiting of vehicles unable to enter before the end of the episode. A controller can otherwise appear to reduce congestion by holding traffic outside the area we can see. The frozen protocol is in `runs/release-validation/protocol.md` in the development checkout. Release checks and the earlier Studies A to C use separate records.

## Why keep the deployment interface small?

A researcher can supply the same JSON plan to a local process or a Linux container. The plan specifies the work. The caller chooses the number of processes, thread limits and persistent working directory. The package has no reason to know the identity of a cloud account or scheduling service.

A worker records the paths it used in its task receipt. After moving a sweep, start the same plan with the new mount. The aggregate summary resolves training and evaluation paths in the current working directory and preserves the original receipts. Dataset paths are relative to the summary directory, so the host can open them without reproducing the container's mount point.

Ordinary Linux training and replay have different verification requirements. Linux training must record the right traffic and recover committed work. Reconstructing a specific decision requires comparing the microscopic trajectory as well. We retain the verified Windows libsumo path for that task.

## Why save the input mapping with the model?

Raw observations remain usable for relabelling, recording, controllers and replay. A fixed, versioned policy extractor keeps the same mapping across training, checkpoint recovery and inference without fitting statistics to held-out traffic. New junction policies encode stage identity separately from queue intensity. Existing checkpoints keep their original features. Changes to training performance require a separate comparison.

Checkpoint selection uses the validation seeds. The test set stays separate. A training loss is meaningful only with its algorithm, targets and reward scale.

## Why separate the manual, visual workspace and public overview?

The manual contains runnable instructions, mathematical definitions and interface contracts. Interactive pages use the same catalogue and read recorded outcomes. The public overview introduces the toolkit. Personal studies and model files remain outside the package.

## How do algorithms join a run?

The online registry uses trusted Python providers. Each declares the supported action space and whether inference needs masks or memory. Masks on staged junctions retain distinct signal and commitment traces over the hold. Pedestrian timing is excluded from masking until the crossing pauses are represented. Offline fitting has a separate input contract. Fitted Q Evaluation estimates a named policy and produces no competing controller.

## What is measured in a short verification?

An update, a saved policy, reproducible evaluation and a readable dataset verify that interfaces work together. The independent traffic and training replication needed for a performance claim are set by the scientific protocol. Historical gaps stay visible. No later diagnostic run supplies an earlier loss curve.

## How should the three local studies be compared?

Use a common 900 s horizon and paired demand draws. The unit of replication for learning is a trained policy. Report the three seeds separately and retain unfavourable outcomes. For timing comparisons keep discounting, rollout exposure and the number of optimiser steps fixed in physical time. A request can become effective between observations.

For offline data, choose the target distribution and observation definition before comparing coverage. The follow-up check in **Studies A to C** shows how grouping lane counts can change the ranking. Retain the original observations so these definitions can be changed without another simulation.

## What belongs in the active repository?

Publish the reusable Python package, practical examples, tests, documentation and configuration files. The separate PhD repository preserves the original experiments, trained weights and legacy environments. The active release drops the old agent managers and TensorFlow implementations. The owner chose JunctionRL as the public name. The distribution, Python import and main command use `junctionrl`. The GitHub address stays in place through review, and the earlier commands and imports remain available for migration.

## Why three simulator integrations?

SUMO supports open-source training and evaluation. Vissim users can reuse timing and observations with an existing licensed model. UXsim demonstrates component reuse in a smaller link-based example. Each interface retains its native traffic assumptions.

## Why put the eight-stage junction in the middle?

Three and four stages introduce individual approaches and protected turns. Eight stages allow combined and individual approaches. The fourth design adds skew and dual turn lanes. The fifth adds another approach and 22 controlled lane connections. The count refers to selectable green sets. Amber and all-red intervals are part of each transition.

## What does recovery guarantee?

Checkpoints occur after complete learner updates. Recovery uses the last committed learner state and restarts any unfinished episode. It preserves traffic seed accounting. Random choices after restarting can differ. Checkpoint records are the authority for completed episodes.

## What stays outside release claims?

A fixed offset is a user-selected timing plan. It does not solve the coordination problem. Synthetic layouts need separate calibration for particular sites. Publish RL performance only after protocol review, at least 1,500 completed episodes per policy, independent retraining and held-out evaluation.

## Which records does a dataset need?

Store experiment settings once. Keep decision boundaries, requested actions, executed signals, observations and original rewards. For reward studies, retain the measurements required by each equation over its stated time window. Retain microscopic state only at selected decisions. A restored run must reproduce the reference before its alternatives can be used.

Single Cross Triple used three incoming lanes on each arm. The SUMO protected crossroads has the same twelve movements with an extra through lane on each major approach.
