# Follow a platoon through two signals

![A southbound platoon crossing two signal bands, with halted vehicles by junction below](media/progression.png)

Pick one blue vehicle path and follow it from left to right. A flat segment shows time spent stopped. The strips mark the signal at each stop line. In the lower panel the queue count includes every approach. A southbound vehicle can pass while vehicles on a side road wait.

At 12 m/s a vehicle takes 15 seconds to travel 180 metres. In the next run, compare simultaneous greens with a 15-second shift. The arrivals stay matched.

```sh
junctionrl-corridor --scenario pair --demand arterial --seconds 180 --seeds 1001 --policies fixed coordinated
```

Read `metrics.mean_queue_vehicles` beside `metrics.mean_side_queue_vehicles`. A shorter network queue can come with a longer side-road queue. Try changing spacing or an offset in the [corridor exercise](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/sumo-corridor.md).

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

## Take the next step

[Change a controller](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/first-contribution.md), [restrict the detector inputs](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/observations.md), or [train one policy for a corridor](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/corridor-training.md). For timing, try the [switch-response exercise](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/switch-response.md) and [elapsed-time discounting](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/timing.md).
