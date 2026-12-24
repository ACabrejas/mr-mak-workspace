# First run

You need a local source checkout, Python 3.11 and a terminal. The commands below use PowerShell. Open the project folder first. The active branch in this workspace contains local additions beyond the earlier hosted review.

## Install

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[experiment]"
```

Skip creation if this checkout already has a working environment. The virtual environment keeps the package and SUMO libraries together. Windows uses in-process libsumo for headless operation. No SUMO window should open during these exercises.

## Compare two rules

```powershell
.\.venv\Scripts\rl-tsc-compare.exe --eval-seeds 1001 --eval-seconds 600
```

The command runs a fixed programme and a queue rule for ten simulated minutes each. Both see the same scheduled arrivals. Under `pairs`, compare scheduled vehicles with the number inserted and the number that arrived. Some may still be waiting to enter or travelling at the time limit.

## Follow a learner from start to finish

The example below runs four short episodes to check installation and recording. Use a new directory for a fresh run.

```powershell
$tool = ".\.venv\Scripts\rl-tsc.exe"
& $tool train --config examples/configs/recorded-junction.yaml --run runs/lesson
& $tool evaluate --run runs/lesson
& $tool report --run runs/lesson
& $tool inspect --run runs/lesson/policies/15/experience
```

Open `runs/lesson/report.html`. In the training chart set the window to 1 to see the four raw values. The inspector should report 32 decisions and 288 simulated seconds. If interrupted after a checkpoint, run `& $tool resume --run runs/lesson`.

## Continue

Open **Network gallery** to see a signal in motion. **Reward lab** explains the scores. **Learning lab** introduces controllers. **Explorer** shows the longer historical training runs. The complete software manual in `dist/MLforFlowOptimisation-manual.pdf` includes Linux instructions and troubleshooting.