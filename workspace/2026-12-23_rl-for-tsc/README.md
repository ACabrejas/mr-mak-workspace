# JunctionRL 0.1.0 release and backlog

The public package is called **JunctionRL**. In Python, at the terminal and in package metadata the name is `junctionrl`. The GitHub address still contains the original repository name. We keep that address so the review and its history stay together.

## Decide what to install

Use [the manual](media/manual.pdf) for a first installation. The source archive includes the notebooks, example configurations and tests. A wheel is convenient when you already have a configuration or need to open a dataset on a second computer. Uninstall the former `rl-tsc` distribution before reusing its environment. Older scripts can still import `rl_tsc`.

The development checkout keeps the wheel, source archive, `JunctionRL-manual.pdf` and `junctionrl-guide-0.1.0.zip` together in `dist`. Check each file against `SHA256SUMS`. Extract the whole HTML archive and open `junctionrl-guide/index.html`.

## Release review

[Review commit e264d061](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/tree/e264d06164e8a299ce08bcbc64a7a620e3083e1f) · [Hosted checks](https://github.com/ACabrejas/Vissim_RL_Traffic_Lights_Control/actions/runs/51611563975) · [Private validation report](media/validation.pdf)

All eight hosted jobs passed on this revision. The review branch contains the candidate. The default branch still points to the earlier public project. No release tag, PyPI publication or site deployment has been made.

| Check | Evidence |
| --- | --- |
| Migration | Earlier PPO and Rainbow policies gave identical requests on the saved inputs. Rainbow resumed with its replay buffer. |
| Learning | All 24 learners reached 1,500 episodes. Each final model reproduced 600 seconds of traffic on its first held-out schedule using the installed wheel. See **Release validation**. |
| First use | Independent readers followed the student, researcher, developer and traffic engineering exercises. The corrected exercises passed a separate repeat. |
| Installation | Windows passed 229 checks with the core package and 483 with additional libraries. Ubuntu passed 474 with 15 skipped. The wheel and source archive passed installation checks on both platforms. |
| Documentation | The public manual contains 48 chapters and 82 reward examples. Its PDF has 172 pages. The offline site passed checks at three screen widths. |
| Linux container | The Ubuntu job built and ran the CPU image. **Cloud training** records recovery, persistent mounts and failure handling. |

## Which results am I looking at?

**Diagnostics** is a short software check with six training episodes per method. Use it to find the fields recorded by each optimiser. **Explorer** opens the older research runs. They contain traffic outcomes and episode histories, but the original training did not save optimiser losses. **Studies A to C** describes the questions, comparison rules and limitations of those runs. **Release validation** follows freshly trained policies with both forms of input and independently held traffic.

The original models and datasets remain in the local development checkout under `runs`. The wiki keeps the explanatory material, visual examples and selected summaries so the project can be read from another computer. Copying the wiki alone will not recover a checkpoint. Check local storage before adding data. The project ceiling is 100 GB including temporary files.

## After the review

1. Decide whether to merge the candidate, publish the distribution and deploy the public manual. Keep research records private.
2. Check the desktop SUMO camera, signal colours and playback speed on an interactive workstation. The automated checks cover headless playback and a simulated GUI connection.
3. Use **Cloud training** for the verified Linux image. Scheduler integrations and remote training require separate evaluation and authorisation.
4. Keep the graphical interface on the separate v0.2 track. See **Future work** for the first read-only exercise and later research questions.

For a new network, repeat the reconstruction checks on the intended simulator build. Native snapshot continuation diverged in the congested fixture. Vissim remains a compatibility adapter tested with simulated COM objects. The supported examples use SUMO.