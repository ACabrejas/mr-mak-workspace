# Share the junction with pedestrians

In **Network gallery**, choose **Mixed urban** and play **Sharing the junction**. Watch the cars wait while pedestrians cross. In the exercise below, `360` sets a rate of 360 people per hour per junction. The traffic seed determines who actually arrives.

```python
from junctionrl.junction_env import JunctionEnv

with JunctionEnv("protected_cross", duration=180, pedestrians=360, composition="mixed_urban") as env:
    _, info = env.reset(options={"sumo_seed": 42})
    done = False
    while not done:
        _, _, done, _, info = env.step(env.baseline("fixed"))
    print(info["traffic_metrics"]["pedestrians"])
```

Compare scheduled and completed pedestrian trips in the printed metrics. Set the pedestrian rate to zero to compare vehicle traffic under the same vehicle arrival schedule. Omit the pedestrian metric lookup for a vehicle-only run.

## What the signal checks before WALK

Positive demand adds 2 m pedestrian-only sidewalk lanes and signal-controlled
crossings. SUMO connects sidewalks through walking areas. Each walker starts
4 m from one end of a crosswalk approach, crosses one road arm in either
direction and finishes 4 m along the opposite sidewalk. Per-junction arrival
trials and route draws use separate streams derived from the SUMO seed.
Adding walkers preserves the scheduled vehicle IDs, departure times and route
choices.

After at least 25 vehicle-service seconds, a walker approaching or waiting
for a crossing can request an exclusive pedestrian phase. Active vehicle
greens reach their configured minimum before yielding. Vehicle signals
show three seconds of amber followed by all red. The junction must then
remain clear of vehicles on its internal lanes for four seconds before
pedestrians receive ten seconds of WALK. Occupancy includes vehicle tails
that still extend into the junction. When vehicles prevent the junction from
clearing within 16 seconds, the request is deferred and vehicle service
resumes to let traffic move. Pedestrian clearance is calculated
using the longest crossing in metres divided by 0.8 m/s, rounded up with two
seconds added. Vehicle service resumes only when that clearance has elapsed
and the crossings are empty. The vehicle control clocks pause during
pedestrian service, while the simulation horizon and queue accounting use
elapsed simulation time. In corridors the signals pause together, so the
vehicle signal plans keep their relative offsets.

The `traffic_metrics.pedestrians` object reports scheduled and departed
walkers, people observed entering and leaving a crossing, completed trips,
and walkers unfinished at the horizon. Mean travel and waiting times cover
completed trips. The object also reports pedestrian phase counts, seconds
spent on pedestrian service and SUMO collision counts. Queues and actions
retain their vehicle-only dimensions.

## Vehicle composition

| Preset | Cars | Delivery vans | Buses | Trucks |
| --- | ---: | ---: | ---: | ---: |
| `cars` | 100% | 0% | 0% | 0% |
| `mixed_urban` | 83% | 10% | 4% | 3% |
| `freight` | 65% | 15% | 0% | 20% |
| `bus_corridor` | 80% | 6% | 12% | 2% |

These are illustrative probabilities. To set your own, pass a mapping such as `composition={"passenger": 0.9, "bus": 0.1}`. The probabilities must sum to one. A separate random stream assigns a class after choosing the departure time and route. A larger vehicle may enter later if the approach is occupied.

SUMO supplies dimensions and behaviour for each [vehicle class](https://sumo.dlr.de/docs/Vehicle_Type_Parameter_Defaults.html). Buses travel in ordinary traffic. The presets have no passenger service, stops or timetable.
