# Task 387 interrupted checkpoint — 2026-12-30

The OpenCode session `ses_d3db901abffeVgBVVxkfU68Y20` stopped with `Compaction produced no summary`. This folder preserves the four files present in the shared checkout at that point, byte for byte, with `.txt` added to keep draft code out of executable paths. The originals remain in the shared checkout.

| Original path | Snapshot | SHA-256 |
| --- | --- | --- |
| `codex/tasks/387-eve-investigation.md` | `387-eve-investigation.md.txt` | `9255563D9E678553659A07641B1F55DC4E4E92731B16B3D9344E281D07F606BD` |
| `codex/tasks/387-eve-investigation-test.md` | `387-eve-investigation-test.md.txt` | `D6D80EA5DEFA3E70D3F8F8D3EE03294999656753A02C0A7CC484A895D96DB06E` |
| `lib/eve-investigation.ts` | `eve-investigation.ts.txt` | `6C1FD81FFF12E3E8A1E302AC35CB41D0349639D5C11941E6D65FB070DDBA79E9` |
| `lib/eve-investigation.mjs` | `eve-investigation.mjs.txt` | `1395B624FD4ADE26FD88EE452FB230935DDBFCC02493D07C3DA23DB4ED8F98C8` |

Status: interrupted draft, not implemented or validated. `node --check lib/eve-investigation.mjs` failed at line 3 with `SyntaxError: Unexpected token 'export'` because the `.mjs` draft contains TypeScript declarations. The test document is a plan, not a passing test. Statements inside the drafts have not been verified. Resume by reviewing the design and source claims, correcting the module and adding real tests before moving code into `lib/`.

On 2026-12-30 the incomplete checksum for the stored .mjs.txt snapshot was replaced with the SHA-256 of the bytes in Git. The pre-checkpoint working copy was not available for comparison.
