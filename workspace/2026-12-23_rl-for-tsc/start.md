# Get oriented in JunctionRL

If you are new to the project, start with **Project overview**. Pick **Request a stage** and then **Apply the signal clock** to follow an instruction from the controller to the road. The same controls work without a simulator installed.

In **Release & backlog**, try the JunctionRL 0.3.0 walkthrough with your own AI client or follow a recorded decision using the offline comparison helper. Both exercises let you review a plan before starting a study. **Cloud training** explains how to keep the review offline. **Release validation** contains the earlier 1,500-episode learning checks.

## Try one complete exercise

1. Open **Walkthrough**. Choose a green for four waiting vehicles, then count the seconds that choice takes.
2. Use **Network gallery** to see a real stage plan. Choose the eight-stage protected crossroads and compare stages 0 and 2.
3. In **First run**, try the six-episode browser lesson or compare two traffic rules and train PPO from the terminal. Use **Read results** to check admissions, completions and queues before comparing scores.

## Follow your own question

| Question | Tab |
| --- | --- |
| Why did the learner ask for a green that never appeared? | Signal control |
| What changes when we penalise long queues more heavily? | Reward lab |
| Can I reuse decisions I already recorded? | Record data and Offline analysis |
| What would another request have done from the same state? | Branch lab and Replay |
| How large will a collection be? | Data lab and Resources |

**Explorer** and **Studies A to C** use historical runs. **Diagnostics** uses separate software checks. See **Release & backlog** for the settings and verification status.

The checkout builds its PDF at `dist/JunctionRL-manual.pdf`. The wiki copy is linked in **Project overview**. Build the [offline HTML guide](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/site.md) to read it from `.venv/site/index.html`.
