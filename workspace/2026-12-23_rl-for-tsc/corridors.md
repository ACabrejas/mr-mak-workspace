# Examples

## Work through the notebooks

Use [the setup instructions](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/notebook.md) and open the following files under `examples/`.

| Notebook | Exercise |
| --- | --- |
| `first_experiment.ipynb` | Inspect queues, signal changes and trip completion |
| `corridor.ipynb` | Examine downstream storage and signal offsets |
| `multimodal.ipynb` | Configure pedestrians, vehicle composition and reward inputs |
| `collect_and_inspect.ipynb` | Collect and relabel a dataset |
| `replay_and_branch.ipynb` | Reconstruct a selected decision on Windows |
| `parallel_and_cloud.ipynb` | Estimate resources and configure local workers or an optional Colab run |

## Follow a platoon

![A southbound platoon crossing two signal bands, with halted vehicles by junction below](media/progression.png)

Read time from left to right. Each blue line follows a southbound vehicle. Where the line flattens, the vehicle has stopped. The coloured strips show the indication at each stop line. The lower panel counts all halted vehicles at each junction, including those on the cross streets. Read the colour scale from white (zero vehicles) to dark blue (20 vehicles).

At 12 m/s a vehicle takes 15 seconds to travel 180 metres. The [corridor notebook](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/examples/corridor.ipynb) lets you compare simultaneous greens with an explicit 15-second shift. Change the distance or the offset and see which vehicles reach the next green.

## Try a different exercise

| Question | Open |
| --- | --- |
| What happens between decisions? | [First notebook](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/notebook.md) |
| Can I change the rule for switching? | [Write and test a controller](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/first-contribution.md) |
| What if I only know whether a queue exists? | [Detector inputs](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/observations.md) |
| How does a three-second delay propagate? | [Switch timing](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/timescales.md) and [four crossroads](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/switch-response.md) |
| How do I change the discount clock? | [Queue costs in simulated seconds](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/timing.md) |
| How can one policy control several junctions? | [Corridor PPO](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/corridor-training.md) |

The traffic exercises use synthetic demand. These examples illustrate how to run and inspect a model. Use **Read results** before drawing performance conclusions.
