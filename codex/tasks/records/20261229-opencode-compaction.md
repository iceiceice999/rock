# OpenCode local compaction repair — 2026-12-29

The user reported more than ten interruptions with `Compaction summary reached the output token limit` and requested a local, earlier compaction path that does not repeatedly block work.

## Observed cause and distinction

The affected OpenCode session records identify provider `local`, model `qwen35-9b`, reasoning tokens 0, and reported model cost 0. The local provider URL is loopback. The active llama.cpp process uses the Qwen3.5 9B GGUF, CUDA0, all GPU layers, a 32,768-token context and one inference slot. These observations do not support the hypothesis that these failed summaries were being billed through OpenAI. OpenAI-compatible names the transport interface, not the owner of the running model.

The loaded OpenCode configuration nevertheless advertised only 8,192 context tokens and 2,048 maximum output tokens. Two failed automatic summaries stopped after 1,228 output tokens. This is a completion-budget failure; it does not mean that the GPU has run out of physical memory. A bigger GPU alone does not change the client's configured context or summary budget.

## Applied changes

1. Backed up the previous local configuration and both launchers before editing.
2. Set `providers.local.models.qwen35-9b.limit` to `context: 32768`, `input: 32768`, `output: 6144`, matching the active server context.
3. Set `compaction` to `auto: true`, `background: false`, `buffer: 12288`, `keep.tokens: 2048`. This requests automatic compaction at approximately 20,480 tokens, retaining headroom instead of waiting until the window is full. Actual triggering also depends on OpenCode's token accounting and request boundaries.
4. Explicitly assigned `agents.compaction.model` to `local/qwen35-9b`. Its system instruction asks for a factual checkpoint within 1,200 tokens covering objective, requirements, decisions, completed/verified work, active work, blockers, next move, and relevant files. It retains critical paths, identifiers, ownership and pending user requests, and references durable records instead of reproducing whole documents. Older conversation remains stored; a summary is a working index, not an archival substitute.
5. Capped tool output at 180 lines / 12,000 bytes, and instructed the local coding agent to read named sections, edit in small complete calls, and keep XML markup out of shell commands.
6. Kept the existing disabled-thinking provider setting. The active model has only one inference slot, so background summarization was disabled to avoid additional overlapping summary requests. Early automatic compaction remains enabled.
7. Reloaded the active background service at port 28894 with the supported location-reload API. Read the normalized configuration and model catalog back through that service and verified the new values.
8. Updated both the installed launcher and its Downloads copy, including the llama-server `-c 32768` argument and the generated OpenCode JSON. This prevents the next normal launch from silently regenerating the old 8k/2k configuration. The PowerShell payloads and embedded JSON were parsed after modification. The launchers were not executed to restart the already-running GPU process.
9. Requested manual compaction for the two previously failed sessions, waited for completed events, and then submitted continuation instructions without deleting or recreating their conversation histories.

The unrelated service on port 4096 rejected the available credential during an attempted reload. It was not stopped, its credentials were not changed, and it is not counted as verified. The shared on-disk configuration was updated, but only the relevant service on port 28894 was confirmed to have loaded it.

## Verification evidence

| Session | New compaction event creation time (UTC epoch ms) | Result | Provider/model | Input | Cached input | Output | Reasoning | Reported cost |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| Workflow refusal handling | 1798553674137 | completed | local/qwen35-9b | 5158 | 2595 | 1130 | 0 | 0 |
| Deep reading/application | 1798553674509 | completed | local/qwen35-9b | 5146 | 2595 | 1183 | 0 | 0 |

The on-device Agent session also recorded a completed automatic compaction after the configuration reload: input 19,911, cached input 4,277, output 668, reasoning 0, reported cost 0. It was not interrupted to perform this repair.

The two failed sessions were confirmed idle with outcome `succeeded` after their manual compactions, and both continuation requests were accepted. This confirms compression recovery, not completion of their application-development tasks.

## Remaining boundaries and follow-up

This repair passed the observed failures. It cannot guarantee that every future model response or oversized fixed instruction set will fit. The five-minute Luna Max monitor should inspect new compaction failures, preserve checkpoints, and escalate to Sol rather than resubmit the identical failing request indefinitely. A future launcher replacement or model/server change must keep the client limits synchronized with the actual context; do not advertise a window larger than the running server.

The separate incomplete `manifest.py` Windows change still requires its owner's correction. Its backup was preserved locally; the owner can compare against Git HEAD without accessing the supervisor's private backup directory. A recovered summary is not evidence that Windows MLX training or the original eleven items are complete.

Routine monitoring was moved to the actual Luna Max chat. The mistakenly targeted previous heartbeat was deleted only after the replacement heartbeat was confirmed active. Only the replacement should remain.

References checked:
- https://opencode.ai/docs/compaction
- https://opencode.ai/docs/config
- https://github.com/anomalyco/opencode/issues/57187

Machine credentials, complete private transcripts, book contents and private reasoning are excluded from this record.
