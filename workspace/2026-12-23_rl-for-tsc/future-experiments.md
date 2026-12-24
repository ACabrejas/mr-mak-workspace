# Research questions after the first studies

The three working papers use one synthetic junction and a single demand profile. The software checks do not add independent observations to those studies. These follow-ups are proposals. No further training is scheduled.

## 1. When can the controller decide less often?

Start with the timing question in Study B. Repeat one reward at two intervals on a junction with different stage geometry. Keep the arrival schedule and simulated exposure paired. Include an alternative minimum green to see whether the result depends on the six-second clock. Measure wall time alongside signal changes and clearance onsets. Recurrent or masked policies would add a separate experimental factor.

## 2. Which lanes benefit from a quadratic penalty?

For Study A, link each long wait to the lane, competing movements and earlier service. Measure the distribution across approaches over more independent training runs. A comparison of linear queues with lane squares addresses the most promising secondary outcome without repeating all five reward families.

## 3. Do more recorded alternatives improve offline learning?

Study C measures coverage and sensitivity. Test their practical value by holding the interaction budget fixed and varying how many seconds are spent on prefix replay and alternative actions. Separate complete trajectory families before fitting. Compare held-out policies on disjoint traffic, including the demand build-up and congested parts separately.

## Before a campaign

Use the manual chapter **Design an experiment** to select the horizon, pilot and evaluation separation, learner replication and primary outcomes. Check that the chosen measurements support relabelling. Calculate storage for the full collection and temporary files. A new scientific campaign or cloud execution requires a separate decision.