# First run

The browser and terminal lessons use different examples. The browser walks you through a six-episode study. The terminal lesson compares two traffic rules before training a controller for four episodes. Both use Python 3.11 and SUMO, a simulator that moves individual vehicles along the road network.

## Prepare Python for either lesson

Open a terminal in a writable directory. In PowerShell, create a virtual environment if you do not already have one.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

On Linux, run `python3.11 -m venv .venv` and `source .venv/bin/activate`. If PowerShell blocks activation, use `.\.venv\Scripts\python.exe` and the executables in the same folder. If you used the earlier package, follow the [migration steps](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/changes.md#if-you-have-used-the-earlier-python-package). Follow the [installation checks](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/first-run.md) if an import fails.

## Try the workbench first

In the environment you just activated, run

```sh
python -m pip install "junctionrl[gui,experiment]==0.3.0"
junctionrl-gui --workspace my-study
```

1. In **Designer**, leave the protected cross, 108-second episode and nine-second decision interval unchanged. PPO is the learning algorithm. The learner gets twelve chances per episode to request a green.
2. In **Review & jobs**, look for learner 11, training traffic 101 through 106, validation traffic 23 and evaluation traffic 24 and 25. Each number identifies a reproducible random sequence. Keeping the evaluation traffic separate lets you check the final policy on previously unseen arrivals.
3. Choose **Run locally**. Read the proposed settings and output directory before choosing **Confirm and run**. You can leave the browser and reconnect using the same workspace. In **Local jobs**, use **Recover** only after an interrupted attempt has stopped.
4. Choose **Open results** and inspect the 72 decisions. Pick a request for a different stage. Did the signal change immediately? Read the minimum green and clearance intervals before attributing a delay to the learner.

**Project overview** includes screenshots of both screens. The [workbench guide](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/gui.md) also covers changing the decision interval and comparing variants.

### Follow up a request

To keep a decision for later, choose **Cite interval** at the original request and again when the signal first gives it green. Open **Write note** to explain what happened. The illustrated [notebook lesson](README.md) shows how to compare two intervals and review a plan without launching another job.

## Try the terminal lesson

Extract the [versioned source archive](https://github.com/ACabrejas/JunctionRL/archive/refs/tags/v0.3.0.zip). In the same terminal, change to the directory containing `pyproject.toml` and `examples`. If you open a new terminal, reactivate your environment first.

Install the package from the extracted source.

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
junctionrl verify-report --run runs/lesson
junctionrl inspect --run runs/lesson/policies/15/experience
```

Look for four validation measurements and **4 episodes, 32 transitions, 288 simulated seconds** in the inspection. Open `runs/lesson/report.html`, set the rolling window to **1** and look for four raw training points. Switch the reference from **Queue** to **Fixed** and notice which differences change.

When moving results, copy the complete run directory, including the manifest, raw measurements, charts and checksum file. For example, if you copied `runs/lesson` to `review/lesson`, run `junctionrl verify-report --run review/lesson` from its parent workspace. If a file is missing or changed, the command identifies it and exits with code 2. Recover the original before regenerating anything.

Use `junctionrl resume --run runs/lesson` after an interruption. To repeat the lesson from scratch, choose a new directory and use it in every command. The [full worked lesson](https://github.com/ACabrejas/JunctionRL/blob/v0.3.0/docs/first-run.md) follows a request through amber, all-red and green.
