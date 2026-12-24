# Engineering decisions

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

Publish the reusable Python package, practical examples, tests, documentation and configuration files. The separate PhD repository preserves the original experiments, trained weights and legacy environments. The active release drops the old agent managers and TensorFlow implementations. The repository keeps the original MLforFlowOptimisation title. The package name is `rl-tsc`.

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
