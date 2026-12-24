# Navigate the project

The desktop wiki is an interactive companion to the software manual. In the development checkout, open `dist/MLforFlowOptimisation-manual.pdf` for the full text, installation, API, equations and operating instructions. Extract `dist/rl-tsc-guide-0.1.0.zip` for the offline HTML edition. The package import is `rl_tsc` and the command is `rl-tsc`.

## First visit

1. **Project overview** follows a request from the policy through SUMO to the recorder. Watch the same arrivals under three controllers.
2. **First run** sets up the package. **Walkthrough** explains how traffic approaches the lights.
3. **Network gallery** highlights the movements receiving green. **Traffic** covers fleets and crossings. **Signal control** explains how safety timing affects requests.
4. **Reward lab** calculates different objectives for the same traffic. **Learning lab** compares methods and lets you change the discount time.
5. **Experiments** describes a longer run. **Diagnostics** uses short tests to demonstrate what each algorithm records. **Read results** explains the files.
6. **Record data**, **Data lab** and **Offline analysis** cover experience and its reuse. **Branch lab** shows how the same junction changes after one alternative request. **Replay** explains verification.

## Research visit

**Explorer** contains 27 PPO learners, nine configurations and the paired outcomes of the final policies. Use the checkpoint selector to compare the initial 180 seconds on common traffic. **Studies A to C** explains the experiment design, the results and the revised manuscripts. The original learners have no recorded optimiser histories. The short software fixtures in Diagnostics are separate.

## Prepare another run

Use **Resources** and the Data lab calculator before running **Workers**. **Cloud training** describes optional CPU execution in Colab. **Integrations** covers UXsim and Vissim. Use **Future work** for research proposals and the possible graphical interface. **Release & backlog**, **Decisions** and **Changes** record verification and open issues.