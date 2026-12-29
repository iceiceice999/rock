# 387 — 公共材料の調査（Acceptance Test）

**作成:** 2026-12-29。実装の検証：Opus。対象：Fable の立ち止まり解決。

## 前提条件

- `lib/eve-investigation.ts` が正常に読み込める
- `lib/eve-web-routing.ts` が接続準備ができている
- 調査材料：A（本文あり）、B（タイトルのみ）、C（未検証日付）

## テストケース：「旧バージョンのフィクション機能」

### 想定シナリオ

- **調査対象:** "Feature X in version 1.2"（2026 年の旧バージョン）
- **矛盾:** 2026-12-03 が複数箇所、2026-11-30 が 1 箇所
- **取得条件:** 「登録が必要」という B 類材料が中心

### 入力データ

```typescript
const testMaterials: EveInvestigationMaterial[] = [
  {
    id: 'A',
    title: 'Public Changelog v1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    accessUrl: 'https://changelog.example.com/v1.2.3',
    body: 'Added Feature X: A magical widget that...',
    claims: ['Feature X exists', 'Works in all modes'],
    evidence: ['line 42', 'line 43']
  },
  {
    id: 'B',
    title: 'Feature X Manual',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'login-required',
    sourceType: 'manual',
    accessUrl: 'https://docs.example.com/feature-x',
    body: 'The widget appears in the toolbar.',
    claims: ['Toolbar presence'],
    evidence: ['registration confirmed']
  },
  {
    id: 'C',
    title: 'Dev Notes - November',
    version: '1.2',
    publicationDate: '2026-11-30',
    state: 'url-only',
    sourceType: 'summary',
    accessUrl: 'https://slack.example.com/dev-notes',
    body: 'Feature X shipping next week!',
    claims: ['Early mention'],
    evidence: ['slack thread']
  }
];
```

### 期待される結果

1. **存在確認:** 3 材料が読み込まれ、状態が正しく分類
   - A: `publicly-accessible`（本文あり）
   - B: `login-required`（タイトルメイン）
   - C: `url-only`（未検証日付）
2. **獲得:** 4 段階の追跡（existence, acquisition, bodyVerification, conclusion）
3. **矛盾検出:**
   - **title**: 3 件（全材料が異なる）
   - **date**: 2 件（2026-12-03 vs 2026-11-30）
   - **version**: 2 件（1.2.3 vs 1.2）
4. **結論:** `failureType` が `retrieval-failure`（デフォルト）

## 実行手順

### PowerShell

```powershell
cd C:\Users\Administrator\source\rock

# 1. インポート検証
node -e "
import({ from: './lib/eve-investigation.js' })
"

# 2. 完全なテスト実行
node -e \"
import { createInvestigationResult, detectContradictions } from './lib/eve-investigation.js';

const materials = [
  {
    id: 'A',
    title: 'Public Changelog v1.2.3',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'publicly-accessible',
    sourceType: 'changelog',
    body: 'Added Feature X: A magical widget that...',
    claims: ['Feature X exists'],
    evidence: ['line 42']
  },
  {
    id: 'B',
    title: 'Feature X Manual',
    version: '1.2.3',
    publicationDate: '2026-12-03',
    state: 'login-required',
    sourceType: 'manual',
    body: 'The widget appears in the toolbar.',
    claims: ['Toolbar presence'],
    evidence: ['registration']
  },
  {
    id: 'C',
    title: 'Dev Notes - November',
    version: '1.2',
    publicationDate: '2026-11-30',
    state: 'url-only',
    sourceType: 'summary',
    body: 'Feature X shipping next week!',
    claims: ['Early mention'],
    evidence: ['slack']
  }
];

const result = await createInvestigationResult({
  subject: 'Feature X in version 1.2',
  period: { from: '2026-11-30', to: '2026-12-31' },
  language: 'en',
  deliverable: 'json',
  materials
});

console.log(JSON.stringify(result, null, 2));
\"
```

### 期待される出力（JSON 形式）

```json
{
  "subject": "Feature X in version 1.2",
  "period": { "from": "2026-11-30", "to": "2026-12-31" },
  "language": "en",
  "deliverable": "json",
  "materials": [
    {
      "id": "A",
      "title": "Public Changelog v1.2.3",
      "version": "1.2.3",
      "publicationDate": "2026-12-03",
      "state": "publicly-accessible",
      "sourceType": "changelog",
      "body": "Added Feature X: A magical widget that...",
      "claims": ["Feature X exists"],
      "evidence": ["line 42"]
    },
    {
      "id": "B",
      "title": "Feature X Manual",
      "version": "1.2.3",
      "publicationDate": "2026-12-03",
      "state": "login-required",
      "sourceType": "manual",
      "body": "The widget appears in the toolbar.",
      "claims": ["Toolbar presence"],
      "evidence": ["registration"]
    },
    {
      "id": "C",
      "title": "Dev Notes - November",
      "version": "1.2",
      "publicationDate": "2026-11-30",
      "state": "url-only",
      "sourceType": "summary",
      "body": "Feature X shipping next week!",
      "claims": ["Early mention"],
      "evidence": ["slack"]
    }
  ],
  "stages": {
    "existence": true,
    "acquisition": true,
    "bodyVerification": true,
    "conclusion": true
  },
  "contradictions": [
    { "field": "title", "materialA": "Public Changelog v1.2.3", "materialB": "Feature X Manual", "resolution": "version-dependent" },
    { "field": "title", "materialA": "Public Changelog v1.2.3", "materialB": "Dev Notes - November", "resolution": "version-dependent" },
    { "field": "date", "materialA": "2026-12-03", "materialB": "2026-11-30", "resolution": "requires_verification" },
    { "field": "version", "materialA": "1.2.3", "materialB": "1.2", "resolution": "material-specific" },
    { "field": "title", "materialA": "Feature X Manual", "materialB": "Dev Notes - November", "resolution": "version-dependent" },
    { "field": "date", "materialA": "2026-12-03", "materialB": "2026-11-30", "resolution": "requires_verification" },
    { "field": "version", "materialA": "1.2.3", "materialB": "1.2", "resolution": "material-specific" }
  ],
  "failureType": "retrieval-failure",
  "timestamp": "2026-12-29T16:52:41.928Z"
}
```

## 検証ポイント

| チェック | 期待値 |
|----------|--------|
| **材料数** | 3 件（A, B, C） |
| **状態分類** | A=publicly-accessible, B=login-required, C=url-only |
| **矛盾検出** | 2 件（date, version） |
| **段階完了** | 4 段階すべて `true` |
| **出力形式** | 正規化された JSON |

## 成功基準

1. 3 材料すべてが `state` を正しく保持
2. 2 つの矛盾（日付とバージョン）が検出
3. `contradictions` array に `requires_verification` タグ
4. `stages.conclusion` が `true` に設定
