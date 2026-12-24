# Give the junction to a learner

Start with **First run**. Open `examples/configs/recorded-junction.yaml` and trace one setting from each section before editing a copy.

| Section | What it controls in the lesson |
| --- | --- |
| Environment | Eight-stage `protected_cross`, arterial traffic, 72 seconds and 9-second requests |
| Algorithm | CPU PPO with eight decisions per rollout and one update epoch |
| Training | Policy seed 15, traffic seeds 30–33, one checkpoint per complete episode |
| Validation | Traffic seed 40 for comparing checkpoints |
| Evaluation | Separate traffic seeds 50 and 51 for the final comparison |

The policy seed sets up the learner and its exploratory choices. The traffic seeds draw vehicle arrivals. The `traffic_v1` input mapping scales the queue and clock fields for the model and gives stage identities their own indicator positions. The stored dataset keeps the original counts.

## Change one setting

Run `junctionrl algorithms` to see which methods accept your environment and their parameter names. DQN expects one discrete request. A corridor uses one request for each signal. Open **Learning lab** to compare the method families.

Copy the YAML before changing a setting. Use a fresh `--run` directory. Validation traffic stays separate from training and final evaluation. A larger training budget can require extra decisions to finish the learner's native rollout.

```sh
junctionrl train --config examples/configs/recorded-junction.yaml --run runs/experiment
junctionrl validate-checkpoints --run runs/experiment
```

In the unmodified exercise, `checkpoint-validation.json` should list four checkpoints for seed 40. Check the mean queue and admission totals before choosing a policy. To recover after an interruption, run `junctionrl resume --run runs/experiment`. Resume uses the last committed checkpoint and can repeat unfinished work.

Read [method compatibility](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/methods.md), [policy inputs](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/inputs.md) and [runner settings](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/runner-reference.md) before changing the action space, reward or recording profile.
