# SUMO networks

Choose **Network gallery → Protected crossroads**. Select stage 0, then stage 2. The green arrows show which turns may move together. Change the road layout and try the same question on the three-arm junction.

## Five junctions in order of complexity

![Lane geometry of the five junctions in order of complexity, from a T-junction to a five-leg intersection.](media/junctions.png)

| Order | Scenario | Stages | Incoming lanes | Main feature |
| --- | --- | ---: | ---: | --- |
| 1 | `urban_t` | 3 | 5 | A three-arm junction |
| 2 | `arterial_cross` | 4 | 8 | Protected major-road left turns |
| 3 | `protected_cross` | **8** | 14 | Protected turns on both axes and individual approaches |
| 4 | `skewed_arterial` | 10 | 18 | Skewed geometry, dual left turns and overlapping movements |
| 5 | `five_leg` | 12 | 18 | A fifth approach and 22 controlled lane connections |

The [junction guide](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/junctions.md) explains the lane assignments, turn shares and fixed plans. SUMO generates the network from the road definitions and the toolkit checks candidate greens against the resulting conflicts. These designs are synthetic. They do not recreate the original Vissim intersections.

## Choose a simpler junction or a corridor

| Family | Scenarios | What to change |
| --- | --- | --- |
| Two-stage crossroads | `single_cross`, `short_blocks`, `right_turns`, `arterial_lanes` | Approach length, turn share and lane count |
| T-junction and corridors | `tee`, `pair`, `short_pair`, `arterial3` | Spacing, signal offsets and downstream storage |

Choose `urban_t` for three selectable stages or `tee` for the two-stage corridor interface. The five named profiles are `balanced`, `arterial`, `tidal`, `near_saturation` and `overnight`. The [experiment configuration](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/experiments-runner.md) also accepts hourly demand bins by approach.

[Two-stage crossroads](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/layouts.md) · [Corridor geometry](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/corridor-network.md) · [Demand profiles](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/experiments.md)
