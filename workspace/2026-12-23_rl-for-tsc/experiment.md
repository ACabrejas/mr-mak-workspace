# Signal control

An agent requests a stage. The clock enforces the sequence of indications while SUMO moves vehicles. This separation allows a queue rule and a neural policy to use the same timings.

## Inspect the eight-stage junction

```python
from rl_tsc.simulators.sumo import make_env

with make_env("protected_cross", duration=300) as env:
    state, info = env.reset(options={"sumo_seed": 1001})
    print(env.network.lanes)
    print(env.stage_names)
    for _ in range(4):
        state, reward, done, truncated, info = env.step(5)
        print(info["sim_time_s"], state[-5:], reward)
```

Read the first 14 values as lane queues. The last five values give the current or outgoing stage, green age, remaining clearance time, target stage and fraction of the episode left.

The default eight-stage example starts at stage 2. If you keep asking for stage 5, the first six seconds remain green on stage 2. Three seconds of amber and three of all-red follow. Stage 5 receives green on second 13. Each decision covers up to three seconds. The default green limit is 45 seconds.

## Change what the agent learns

The default reward for these five junctions sums the negative halted vehicle count over each second of the decision. The simpler `SingleCrossEnv` uses a final queue snapshot. The corridor environment offers network and local rewards.

To limit the eight-stage design to a four-stage cycle, set `stage_indices=(2, 0, 3, 1)`. The policy then requests indices 0 through 3 in that order. The constructor checks that every controlled movement has a green.

[Stage clock](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/stages.md) · [Reward functions](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/rewards.md) · [Observations](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/observations.md) · [Decision timing](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/timing.md)
