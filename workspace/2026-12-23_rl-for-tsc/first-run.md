# First run

You will give two simple rules the same arrivals, then let PPO learn on four short runs. Use Python 3.11 and the JunctionRL source checkout. Start in the folder containing `pyproject.toml` and `examples`.

## Get the simulator ready

In PowerShell, create a virtual environment if you do not already have one.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

On Linux, run `python3.11 -m venv .venv` and `source .venv/bin/activate`. If PowerShell blocks activation, use `.\.venv\Scripts\python.exe` and the executables in the same folder. If you used the earlier package, follow the [migration steps](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/changes.md#if-you-have-used-the-earlier-python-package). Follow the [installation checks](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/first-run.md) if an import fails.

```sh
python -m pip install -e ".[experiment]"
junctionrl-compare --eval-seeds 1001 --eval-seconds 600
```

The fixed rule follows a clock. The queue rule asks to serve the busier axis. Each runs for ten simulated minutes on the two-stage crossroads. In the JSON, compare **scheduled**, **inserted** and **arrived**. Both rules receive the same scheduled traffic. Waiting to enter and still travelling at the cutoff are different outcomes.

## Train and read a short run

The next example uses the eight-stage junction. A request covers up to nine seconds. Four 72-second episodes make 32 decisions.

```sh
junctionrl train --config examples/configs/recorded-junction.yaml --run runs/lesson
junctionrl validate-checkpoints --run runs/lesson
junctionrl evaluate --run runs/lesson
junctionrl report --run runs/lesson
junctionrl inspect --run runs/lesson/policies/15/experience
```

Look for four validation measurements and **4 episodes, 32 transitions, 288 simulated seconds** in the inspection. Open `runs/lesson/report.html`, set the rolling window to **1** and look for four raw training points. Switch the reference from **Queue** to **Fixed** and notice which differences change.

Use `junctionrl resume --run runs/lesson` after an interruption. To repeat the lesson from scratch, choose a new directory and use it in every command. The [full worked lesson](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/blob/shareable-tsc/docs/first-run.md) follows a request through amber, all-red and green.
