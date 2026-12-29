# 📦 Backup Master — 2026-12-30

## Objective
Complete backup system to survive PC crashes and enable quick restoration on any machine. Preserves chat context, source code, uncommitted changes, design docs, decisions, tooling, and progress.

## Current Branch State
- **Active Branch**: `codex/eve-backup-production-20261230`
- **Repository**: `iceiceice999/rock`
- **Working Directory**: `C:\Users\Administrator\source\rock`
- **Platform**: Windows (PowerShell)

## 🗂️ Saved Artifacts

### 1. Completed Deliverables
- ✅ `lib/eve-compensation-estimate.ts` — Eve compensation system
- ✅ `lib/eve-investigation.mjs` — Investigation utilities
- ✅ `lib/eve-schedule-store.ts` — Schedule tracking
- ✅ `lib/eve-types.ts` — Type definitions
- ✅ `toolkits/sky-mcp-connector/server.mjs` — MCP connector
- ✅ `tests/noah-inbox.test.mjs` — Noah inbox tests
- ✅ `.codex/403-noah-x-scheduling-backup/` — 403 agent backup

### 2. Development Source Code
- **Eve System**: `lib/eve-*.ts` (4 files)
- **MII Sensor**: `scripts/mii-sensor-*.mjs` (2 files) + `mii-sensor-state.json`
- **Debug Tools**: 9 `debug-normalize*.mjs` files for data normalization
- **Test Suite**: 15+ `test-*.mjs` files in root
- **Data Layer**: `data/proposals/` and `data/scripts/`

### 3. Uncommitted Changes
- **4 Modified Files** in core:
  - `lib/eve-combination-score.ts`
  - `lib/noah-inbox.ts`
  - `lib/noah-sns-posts.ts`
  - `lib/noah-sns-x.ts`
- **4 Modified Scripts**:
  - `scripts/amc-autonomy-store.mjs`
  - `scripts/proposal-scoring.mjs`
  - `tests/noah-inbox.test.mjs`
  - `toolkits/sky-mcp-connector/server.mjs`

### 4. Design Docs & Specs
- `AGENTS.md` — Master rules (119 lines, 8,000+ file repo)
- `docs/services/eve-compensation-system.md` — Compensation design
- `docs/mii/design/ak47/` — 3D model design files (AK47)
- `docs/structure/` — 12 design structure files

### 5. Decisions & Rationale
- **Role Names**: Eve, AMC, Jev, Spider, Sky, Work/Job/Receipt, Broker, Wallet, Game
- **Eve Integration**: Nov 24, 2026 — Noa merged into Eve
- **Amc Absorption**: Old Jennifer absorbed into AMC
- **Cursors**: 1-indexed pages, `pages >= MAX_TOOL_PAGES` boundary
- **5 Complete Pages**: Page 2 empty, Page 5 has `nextCursor: undefined`

### 6. Tooling & Methods
- **Map System**: `node scripts/map.mjs <role>` for role-based exploration
- **Areas**: 18 mapped areas (rules, esim, mii, jev, spider, amc, etc.)
- **Timeline System**: `npm run timeline:sync` for spec evolution
- **MCP Connector**: Sky's tool/agent market with cursor tracking

### 7. Chat History & Prompts
- **Key Insight**: "Most Priority: Complete Backup · GitHub Save"
- **Focus**: Preserve context for remote AI to resume work
- **Strategy**: Git-backed with metadata overlays for deep context

### 8. Dependencies & Environment
- **Node**: Git-sourced (check `package.json`)
- **Models**: Local Qwen3.5 9B (RTX 5080)
- **Branches**: 14 branches including 3 codex branches
- **Lock Files**: `test-lock-dir/`, `test-sync-dir/` variants

### 9. Test Results & Errors
- **Pagination Test**: 3 failure patterns (cursor tracking, page alignment)
- **Connector**: `/connect` returns 404 instead of 200
- **Harness**: Returns `202` for initialize, `200` for tools/list
- **Cursors Array**: `[undefined, 'é'.repeat(512), 'page-2', 'page-3', 'page-4']`

### 10. Current Progress & Pending
- **Active**: Enhanced `/connect` handler logging
- **Validating**: Upstream `list` receives correct page (1-5)
- **Tracing**: Connector's `observeTools` iteration sequence
- **Next**: Run "five complete pages" test with full logging

## 🔄 Restoration Procedure (Any Machine)

### Step 1: Clone Repository
```powershell
cd C:\Users\Administrator\source\rock
git fetch --all
git checkout codex/eve-backup-production-20261230
```

### Step 2: Install Dependencies
```powershell
npm install
npm run map:sync
```

### Step 3: Reconstruct Context
```powershell
# Re-read AGENTS.md to understand the workflow
node scripts/map.mjs eve  # For Eve-related exploration
node scripts/map.mjs noah # For Noah-related exploration
```

### Step 4: Validate State
```powershell
git status  # Check for 8 modified files
npm test  # Run core test suite
```

### Step 5: Resume Work
- Read `AGENTS.md` §1 for reading order
- Use `node scripts/map.mjs <role> <topic>` for targeted exploration
- Run `test-eve-integration-final.mjs` for Eve state validation

## 📊 File Inventory (Snapshot)

### Root Level (50+ files)
- **Debug Tools**: 9 `debug-normalize*.mjs`
- **Test Suite**: 12 `test-*.mjs`
- **Scripts**: `scripts/amc-autonomy-store.mjs`, `scripts/proposal-scoring.mjs`
- **Data**: `data/proposals/`, `data/scripts/`

### `lib/` (Eve Core)
- `eve-compensation-estimate.ts`
- `eve-combination-score.ts`
- `eve-investigation.mjs`
- `eve-investigation.ts`
- `eve-schedule-store.ts`
- `eve-types.ts`
- **Noah Lib**: `noah-inbox.ts`, `noah-sns-posts.ts`, `noah-sns-x.ts`

### `toolkits/sky-mcp-connector/`
- `server.mjs` (MCP server with cursor tracking)
- `server.mjs.patch` (diff tracking changes)

### `.codex/403-noah-x-scheduling-backup/`
- Agent TOML configs (18+ files)
- AMC reviewer/worker definitions

### `codex/tasks/` (387-series)
- Integration tests
- Investigation markdown
- Pair/trio/single tests
- Status tracking

### `docs/`
- `services/eve-compensation-system.md`
- `mii/design/ak47/` — 3D model assets

### **AK47 3D Design Files**
- `AK47_3D_DESIGN.html`
- `AK47_3D_DESIGN.stl`
- `AK47_3D_DESIGN.txt`
- `AK47_3D_DESIGN_v2.html`
- `AK47_DESIGN.pdf`

## 🔍 Deep Context: The "Five Complete Pages" Puzzle

### The Problem
The upstream harness's cursor tracking mismatches the connector's page-bound iteration logic.

### The Solution
- **Upstream**: Tracks `cursors` array length, pushes `cursorBefore` at line 559
- **Connector**: `pages` is 1-indexed, increments after each RPC call
- **Boundary**: Changed `>` to `>=` to allow 5 complete iterations
- **Signal**: Page 5 returns `nextCursor: undefined` to end the `while` loop

### Current Hypothesis
The connector's `/connect` endpoint returns 404 instead of 200, suggesting the hub's `connect` method's state transitions aren't completing properly.

## 🧪 Active Test: "Five Complete Pages"

### Input
- Role identifier + `list` function returning 5 pages with specific cursor patterns

### Expected Output
- File paths with line counts
- Description of test harness and connector logic

### Tooling
```powershell
node --experimental-strip-types --test tests/mcp-connector.test.mjs
```

### Key Variables
- `cursors` array (length drives page number)
- `pages` variable (1-indexed, matches upstream array counting)
- `MAX_TOOL_PAGES` = 6 (page-bound check threshold)
- `seenCursors` Set (tracks cursors to detect loops)

## 📈 Git State Verification

### Branches (14 total)
1. `codex/403-noah-x-scheduling-backup-20261230`
2. `codex/archive-eve-opencode-20261229`
3. `codex/eve-backup-production-20261230` ← **Active**
4. `codex/eve-investigation-checkpoint-20261229`
5. `codex/eve-k-header`
6. `codex/eve-opencode-resume-20261230`
7. `codex/eve-security-agent-design-20261229`
8. `codex/eve-standalone-opencode-prompt`
9. `codex/fix-eve-manifest-windows-20261229`
10. `codex/fix-local-compaction-20261229`
11. `codex/fix-mcp-checkpoint-wait-20261229`
12. `main` (upstream正本)
13. `remotes/origin/main`
14. `remotes/origin/tools/rock-opencode-rtx5080-20261229`

## 🎯 Next 5 Moves
1. Run "five complete pages" test with enhanced `/connect` handler logging
2. Confirm upstream's `list` function receives correct page (1-5) and cursor
3. Validate connector's `observeTools` iteration sequence with corrected `>=`
4. Verify `cursors` array in harness is properly populated at line 555
5. Run "rejects looping" test cases to ensure cursor validation still works

## 📝 Notes for Remote AI
- **Read Order**: Task → Map role → Topic → File range
- **Search**: Use `rg` with role-specific paths (e.g., `rg -n "page" lib/noah-*.ts`)
- **Large Files**: 40KB+ docs and 600-line code files need `node scripts/map.mjs outline <file>`
- **Language**: Japanese for docs, JavaScript/TypeScript for code
- **Model**: Local Qwen3.5 9B for fast iteration on RTX 5080
