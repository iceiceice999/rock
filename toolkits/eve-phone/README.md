# Eve Phone (iPhone 8 local design)

This toolkit follows [work item 423](../../codex/tasks/423-eve-phone-model.md). The model returns one work label per sentence; deterministic code builds the agent plan and carries the original conditions into it. It does not execute tasks or send the plan elsewhere.

## Current state

- The core, training-data generator, LoRA trainer, scorer, and iOS bridge source from the design appendices are present.
- Local syntax and core smoke checks passed in a scratch workspace. Repository integration tests and CI are pending.
- The iPhone speed gate, Xcode build, RTX 5080 training, and physical-device acceptance are not verified. No training job has been started.
- Model files, datasets, checkpoints, and generated Xcode files stay outside Git.

## Order

Follow work item 423 in order. Measure the untrained Q4 model on iPhone 8 before spending time on GPU training. The tool commands, pinned model revisions, hashes, acceptance thresholds, and stop conditions are in that work item. Do not mark hardware-dependent steps as passed without measurements.
