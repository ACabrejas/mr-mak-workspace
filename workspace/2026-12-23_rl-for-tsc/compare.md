# Read results

Start at the run directory you selected with `--run`. For the example in **Experiments**, open `runs/lesson`.

| File or directory | What to check |
| --- | --- |
| `manifest.json` | Resolved configuration, simulator backend, package versions and source revision where available |
| `policies/` | Learner seeds, saved models, checkpoint state, completed episodes, partial decisions and optional TensorBoard logs |
| `validation.json` | Development measurements for completed policies |
| `evaluation.json` | Held-out measurements for the policies and reference controllers on matched traffic |
| `report.json` | Differences by policy and baseline, completed episode counts and budget checks |
| `report.html` | Interactive learning curves, held-out outcomes, diagnostics and downloadable SVG and CSV |
| `report.csv` | Paired differences by reference and learner |
| `policies/15/diagnostics.jsonl` | Update scalars in the short lesson |
| `policies/15/experience` | Optional episode records in the short lesson |

A rolling window of one gives raw values. A larger trailing window suppresses isolated events. Compare the plotted data export with the raw episode export before interpreting a trend. Optimisation loss and journey time loss have different units. Read the former with the algorithm definition and the latter with admitted and unfinished demand.

## Read a matched pair

1. Confirm the same road, permitted movements, signal timings, horizon and scheduled traffic.
2. Compare scheduled, inserted and completed trips. A short queue can coincide with vehicles waiting outside the network.
3. Check mean halted vehicles alongside throughput, waiting and time loss where available. Arrival averages describe only completed trips.
4. Inspect each learner seed and each traffic seed. Variation across traffic seeds says little about how much retraining changes the policy.

## Before reporting performance

Require **at least 1,500 completed training episodes per reported policy**. Define the comparison in advance, train independent models, keep evaluation traffic separate from tuning and document any unequal information available to the controllers. Check learning curves and the checkpoint selection rule. A flag in the report can confirm the episode floor. It cannot determine whether the experiment answers the research question.

Use [the reporting requirements](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/agents.md#report-learned-controller-performance) and [metric definitions](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/experiments.md). Only load models and replay buffers from trusted sources.
