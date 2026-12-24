# When does a requested green begin?

Open **Network gallery** and choose `protected_cross`. Stage 2 serves north–south left turns. Now ask repeatedly for stage 5. A stage is a set of movements that may receive a green together.

```python
from junctionrl.simulators.sumo import make_env

with make_env("protected_cross", duration=15) as env:
    obs, info = env.reset(options={"sumo_seed": 1001})
    print(env.stage_names)
    for _ in range(5):
        obs, reward, done, truncated, info = env.step(5)
        print(info["sim_time_s"], obs[-5:].tolist())
```

| Simulation time | What drivers see |
| --- | --- |
| 0–6 s | Stage 2 finishes its minimum green |
| 6–9 s | Amber for the outgoing stage |
| 9–12 s | Every vehicle movement shows red |
| 12–15 s | Stage 5 receives green |

In each printout, the last five values give the current or outgoing stage, green age, clearance time left, committed target and episode fraction remaining. Watch how the target can be 5 during clearance while the reported outgoing stage remains 2. Stage 5 starts over the interval from second 12 to second 13.

The repeatable rule comes from the [stage clock](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/stages.md). The [worked lesson](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/first-run.md) follows a nine-second request and sums the nine queue readings to check its reward.
