# Read a comparison

Open `runs/lesson/report.html` from **First run**. To compare what the controllers did to traffic, select **Mean queue** and choose **Queue** as the reference. A value of −2 means the learner had two fewer halted vehicles on average for that traffic seed.

1. Open `runs/lesson/report.json` and check `routes_verified`. A value of `true` means the scheduled routes matched across controllers for each held-out traffic seed. If the field is absent or false, treat the comparison as provisional. Two schedules can have the same number of vehicles and different turning movements. Pick one held-out seed. Check its scheduled, inserted and completed counts before reading queue or arrival-time averages. Fewer admitted vehicles can make the measured queue smaller.
2. Change the reference to **Fixed**. The learner and traffic stay the same. The difference changes because the reference changes.
3. Set the training rolling window to **1**. Look at each raw episode before smoothing. The training arrivals vary, so a change in return also reflects the traffic the learner encountered.
4. Look at the validation panel. It evaluates each checkpoint on the same validation traffic. Use those scores during development. Save separate traffic for the final comparison.

| File | Use |
| --- | --- |
| `manifest.json` | Confirm the road, traffic, timing and seed roles |
| `report.csv` | Keep signed paired differences with their traffic identifiers |
| `policies/15/diagnostics.jsonl` | Inspect what the learner recorded at update boundaries |
| `policies/15/experience` | Inspect observations, requested stages and executed seconds |

An optimisation loss measures the learner's update. Journey time loss measures traffic. A learner can predict poor traffic accurately. Open **Diagnostics** to see the difference.

The four-episode exercise checks the workflow. Before reporting learned performance, set the comparison in advance, train independent seeds, separate selection from evaluation and require at least **1,500 completed training episodes per reported policy**. Read the [reporting guide](https://github.com/ACabrejas/JunctionRL/blob/v0.2.1/docs/reports.md) and [experiment requirements](https://github.com/ACabrejas/JunctionRL/blob/v0.2.1/docs/agents.md#report-learned-controller-performance).
