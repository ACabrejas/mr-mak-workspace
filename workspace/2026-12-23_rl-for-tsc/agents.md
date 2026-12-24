# Experiments

Use the local checkout for the expanded runner. Start with the four-episode configuration in **First run** before launching a larger job.

## Choose the learner

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[advanced]"
.\.venv\Scripts\rl-tsc.exe algorithms
```

**Learning lab** describes all 13 names. The default experiment installation includes PPO, A2C, DQN, Double DQN, Dueling DQN, their combination, C51, Rainbow and discrete SAC. The advanced installation adds TRPO, recurrent PPO, maskable PPO and QR-DQN. Corridor requests are vectors. Choose PPO, A2C, TRPO, recurrent PPO or maskable PPO for that action space.

Use the **Diagnostics** selector to see what each learner stores. The six short episodes there check the software. Use independent training and evaluation budgets to answer a scientific question.

## Read the neural network inputs

The recorder retains vehicle counts and signal times. New online policies use `algorithm.inputs: traffic_v1` by default. Five queued vehicles become 0.5, ten become 0.667 and twenty become 0.8. A junction with eight stages receives separate indicators for the current stage and the target. Stage 8 has no greater numerical weight than stage 1. Green, clearance and remaining time are fractions of their respective limits.

Use `inputs: raw` to reproduce the old input convention in a new training job. Existing policies load their original inputs. For the historical check, see **Studies A to C**. See the manual chapters on neural network inputs and learner diagnostics for the complete mapping.

For saved policies run `rl-tsc validate-checkpoints --run runs/trial`, then regenerate the report. Check traffic outcomes on the validation seeds before interpreting the optimisation traces. The final evaluation uses separate traffic.

## Configure traffic and recording

Copy `examples/configs/recorded-junction.yaml` and change a single factor for a first comparison. In a staged junction, `decision_s` sets the hold. If the learner uses a discounted interval objective, keep the bootstrap factor consistent with its physical time scale. See the runner reference in the manual.

Set `training.recording` to choose a measurement profile, episode sampling frequency and byte limit. Each learner has an independent experience directory. Omit this setting for training without portable transitions. Training draws, validation traffic and final evaluation traffic must be separate.

## Run and recover

```powershell
$tool = ".\.venv\Scripts\rl-tsc.exe"
& $tool train --config examples/configs/recorded-junction.yaml --run runs/lesson
& $tool evaluate --run runs/lesson
& $tool report --run runs/lesson
```

After interruption use `& $tool resume --run runs/lesson`. The runner reloads the committed learner, optimiser and any replay buffer. It restarts an incomplete traffic episode. Random number streams and the subsequent training trajectory can differ. Check the recorded discarded decisions and recovery count.

For a longer example, `examples/configs/protected-cross.yaml` requests at least 1,500 episodes per training seed. Choose the budget from the research question, pilot variability and convergence evidence. A request for 1,500 episodes alone offers no guarantee of convergence.

## Read the run

Open `runs/lesson/report.html`. Set the rolling window to one, choose a traffic outcome, then switch between the fixed and queue references. The matched measurements are downloadable. Read **Read results** for diagnostics and **Record data** for the transition files.