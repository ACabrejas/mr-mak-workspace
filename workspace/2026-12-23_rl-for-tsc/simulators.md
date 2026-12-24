# Choose a simulator

For the shortest path through a complete experiment, use **SUMO**. Start with **First run**, then use **Network gallery** to choose a synthetic junction. JunctionRL provides timing rules, measurements, recording and the experiment runner. SUMO moves the vehicles and pedestrians.

| Simulator | Exercise | What to verify |
| --- | --- | --- |
| SUMO | `junctionrl.simulators.sumo.make_env` selects a packaged layout | Check the installed backend and version before repeating an experiment |
| UXsim | Run the [fixed-plan replay](https://github.com/ACabrejas/JunctionRL/blob/v0.2.1/docs/uxsim.md) or the [offset exercise](https://github.com/ACabrejas/JunctionRL/blob/v0.2.1/docs/corridor.md) | Read the timing and link-transfer conventions before comparing outcomes with SUMO |
| PTV Vissim | Use the [experimental Gymnasium adapter](https://github.com/ACabrejas/JunctionRL/blob/v0.2.1/docs/vissim.md) with a licensed Windows installation and an existing network | Confirm controller and signal IDs, compatible movements, queue readings and shutdown in the live application |

The Vissim integration has automated checks with mock COM objects. The earlier Vissim research implementation in the private archive is historical. Single Cross Triple and the eight-stage SUMO crossroads use different geometry and signal definitions.

A trained policy expects a particular observation and action layout. Check those two interfaces before trying to use it on another road or simulator.
