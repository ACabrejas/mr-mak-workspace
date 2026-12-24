# Integrations

Choose the simulator that fits your network. The common pieces are the signal clock, observation conventions and reward calculations.

## SUMO

This is the reference implementation for full experiments. `rl_tsc.simulators.sumo.make_env` selects an environment by scenario. SUMO handles vehicle dynamics, lane changing and junction traversal. The toolkit manages policy requests, training and measurements.

## PTV Vissim

The optional [Gymnasium adapter](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/vissim.md) opens an existing `.inpx` on Windows through COM. It supports one controlled junction, configurable stages and lane groups. Specify the controller ID, all signal group IDs, permitted green sets and observed lanes. An accepted set of IDs alone cannot establish that opposing movements are safe together.

**Validation status.** Automated checks use mock COM objects. Before relying on a licensed model, check the displayed groups, lane readings, simulation time, repeatability and shutdown against the live application. Use a working copy and review the model's output settings.

The original [Vissim research code](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/tree/8e955766bf9cc40b5872e190e26b6097430609c9/Vissim) and the private PhD repository retain the earlier agent implementations. The active package uses modern Gymnasium interfaces. Single Cross Triple and the new eight-stage SUMO example have different geometry and signal definitions.

## UXsim

The [fixed-plan replay](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/uxsim.md) reuses timing, seeded demand and queue rewards. The [corridor exercise](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/corridor.md) varies an offset. UXsim uses link transfers and treats clearance intervals differently from SUMO. The experiment runner currently operates on SUMO.
