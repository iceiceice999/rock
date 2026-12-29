# 🤝 HANDOFF.md — Resume Your Work Anywhere

## Quick Start (First 5 Minutes)

### 1. Confirm Git State
```powershell
git status
git branch  # Should show: codex/eve-backup-production-20261230
```

### 2. Re-run the Map System
```powershell
node scripts/map.mjs eve
node scripts/map.mjs noah
```

### 3. Identify Active Context
Read these in order:
1. `AGENTS.md` — The 119-line rulebook
2. `BACKUP-MASTER-20261230.md` — This file's context
3. `00-index.md` in `codex/tasks/` — Current task queue

### 4. Run the "Big Test"
```powershell
node tests/test-eve-integration-final.mjs
```

## 🎯 The Current Mission

### Problem: "Five Complete Pages" Pagination
The upstream harness tracks cursors in an array, but the connector iterates with a 1-indexed `pages` variable. They need to sync.

### Expected Behavior
- Page 1: Has cursor `'é'.repeat(512)`
- Page 2: Empty, cursor `'page-2'`
- Page 3: Normal, cursor `'page-3'`
- Page 4: Normal, cursor `'page-4'`
- Page 5: Last page, `nextCursor: undefined`

### The Fix (Applied)
- Changed connector's boundary check from `>` to `>=`
- Added console.log after `pages++` to trace iteration
- Added logging to `/connect` handler to verify request flow

## 📁 File Locations Cheat Sheet

| What You Need | Where to Find It |
|--------------|------------------|
| **Role-based map** | `node scripts/map.mjs <role>` |
| **Eve lib files** | `lib/eve-*.ts` (6 files) |
| **Noah lib files** | `lib/noah-*.ts` (3 files) |
| **MCP Connector** | `toolkits/sky-mcp-connector/server.mjs` |
| **Test suite** | `tests/*.test.mjs` |
| **Debug tools** | `debug-normalize*.mjs` (9 files) |
| **AK47 3D model** | `AK47_3D_DESIGN.html` |
| **Agent configs** | `.codex/agents/*.toml` (18 files) |

## 🔧 Common Commands

### Explore by Role
```powershell
node scripts/map.mjs eve          # Eve's consulting layer
node scripts/map.mjs noah         # Noah's agent store
node scripts/map.mjs sky          # Sky's tool market
node scripts/map.mjs amc          # AMC's command center
```

### Explore by Topic
```powershell
node scripts/map.mjs eve schedule # Schedule-related files
node scripts/map.mjs noah inbox   # Inbox-related files
```

### Check Specific File Range
```powershell
node scripts/map.mjs outline "lib/eve-compensation-estimate.ts"
```

### Run Targeted Tests
```powershell
node --experimental-strip-types --test tests/eve-schedule-friday-0900.test.mjs
```

## 🐛 Known Issues & Active Debugging

### 1. The 404 Mystery
- **Where**: Connector's `/connect` endpoint
- **Symptom**: Returns 404 instead of 200
- **Hypothesis**: Hub's `connect` method state transitions incomplete
- **Status**: Enhanced logging added, awaiting verification

### 2. Cursor Alignment
- **Where**: Upstream harness line 559
- **Symptom**: `cursors.length > 7` signals "done"
- **Status**: Logging added to trace `cursors` array evolution

### 3. Page Boundaries
- **Where**: Connector's `observeTools` block
- **Symptom**: `pages >= MAX_TOOL_PAGES` (6) not triggering at right time
- **Status**: Post-increment logging added after line 711

## 📊 Environment Checklist

- [ ] **Node.js**: Check version in `package.json`
- [ ] **Local Model**: Qwen3.5 9B (RTX 5080)
- [ ] **Working Dir**: `C:\Users\Administrator\source\rock`
- [ ] **Git Branch**: `codex/eve-backup-production-20261230`
- [ ] **Modified Files**: 8 core files (see `git status`)

## 🎨 Design System Quick Ref

### Naming (from AGENTS.md §2)
- **Eve**: The consulting layer, 2026-11-24 merged Noa into it
- **AMC**: Old Jennifer absorbed, now the commander
- **Jev**: The qualifier (no authority)
- **Spider**: The reader-only scout
- **Sky**: Tool and agent market, cloud, MCP
- **Work/Job/Receipt**: The old Zema trio

### Reading Order (from AGENTS.md §1)
1. Task file → 2. Role map → 3. Topic map → 4. File range → 5. Word search

## 📈 Metrics to Watch

### Test Results
- **Pagination**: 3 failure patterns to resolve
- **HTTP Status**: `/connect` returning 404 vs expected 200
- **Iteration Count**: Should match `cursors.length`

### File Stats
- **Total Files**: 8,000+ (don't search all, use roles!)
- **Average File**: 40KB docs, 600 lines code
- **Untracked**: 30+ files need committing

## 🔄 Git Workflow

### For This Branch
1. **Read**: `AGENTS.md` §8 (Merging rules)
2. **Commit**: PR-based, not force-push
3. **Merge**: Auto-inspected PRs only
4. **Resolve**: Conflict on date lines in `CHANGELOG.md`

### Branch Naming Pattern
```
codex/<context>-<date>
```
Example: `codex/eve-backup-production-20261230`

## 🧪 The "Five Complete Pages" Test

### Input Parameters
- **Role identifier**: String
- **List function**: Returns 5 pages of tools

### Output Expectations
- **File paths**: With line counts
- **Descriptions**: Test harness vs connector logic

### Tooling
```powershell
node --experimental-strip-types --test tests/mcp-connector.test.mjs
```

### Key Variables
- `cursors` array (harness-managed)
- `pages` variable (1-indexed, connector-managed)
- `MAX_TOOL_PAGES`: 6 (boundary threshold)
- `seenCursors` Set: Loop detection

## 📝 Decision Log

### Cursor Tracking (2026-12-29)
- **Upstream**: `cursors` array length drives page number
- **Connector**: `pages` is 1-indexed to match upstream counting
- **Change**: `>` → `>=` boundary check at line 711

### Role Integration (2026-11-24)
- **Noa**: Merged into Eve (internal structure preserved)
- **AMC**: Absorbed old Jennifer
- **Result**: Eve becomes the "consultant-assembler"

### 3D Model (AK47)
- **Files**: HTML, STL, TXT, PDF formats
- **Purpose**: Visual reference for mii/sensor design
- **Location**: Root level for quick access

## 🎯 Success Criteria

1. **Test Pass**: "Five complete pages" returns 200 with 5 iterations
2. **Cursor Sync**: `cursors.length` matches `pages` at each step
3. **Boundary Hit**: `pages >= 6` triggers "done" signal
4. **Undefined End**: Page 5 returns `{ nextCursor: undefined }`

## 📞 Contact Points

### If You Need to Ask
- **Read**: `AGENTS.md` §5 (Record-keeping)
- **Ask**: About the "five complete pages" scenario
- **Check**: `lib/eve-types.ts` for type signatures

### If Something Breaks
- **Rollback**: Last commit had `cursors` logging
- **Restore**: `git stash list` for unstaged changes
- **Map**: Re-run `node scripts/map.mjs` to rebuild context

---

**Last Updated**: 2026-12-30  
**Active Branch**: `codex/eve-backup-production-20261230`  
**Next Reader**: Whoever picks up this terminal session