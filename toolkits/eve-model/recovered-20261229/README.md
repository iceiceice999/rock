# Eve local prototype — 2026-12-29 source snapshot

This is a source-only preservation snapshot of locally prepared deliverables. It is not a production integration or a claim of device acceptance. The manifest records original ZIP names, sizes, SHA-256 and the recovered source paths. Identical source bytes are stored once (see each archive member mapping). Original ZIPs, training datasets, model adapters and third-party runtime binaries are not published by this snapshot.

## Project outcomes
- 4B Japanese 136-example CPU experiment: 34 updates, mean loss on 22 held-out examples from 4.0417 to 2.2936; free-generation acceptance and RTX 5080 hardware remain unverified.
- RTX 5080 launch kits include GPU evaluation and separately selected 36-layer QLoRA; autonomous deadline control is a design, not an implemented milestone.
- Local design comparison (see records): 10 prompts each, task sequence matched 5/10 (LFM3 1.7B) and 3/10 (LFM2.5 1.2B JP), JSON output 10/10 each. Results are not full design correctness.
- 0.8B training/export/Jev bridge kits and iPhone source are prototypes; no physical iPhone acceptance is asserted.
- The current public-branch implementation and model routing proposal have already been pushed separately: #516, #532, #534, #536, #539, #540, #541. This snapshot neither merges nor overwrites them.

## Reproduction
Consult the original package inventory for source mapping. This source-only collection is not a complete runnable package; dependencies, models, approved data, configuration, and device verification remain separate. Do not start duplicate training jobs. The existing artifacts are retained by their owners.
