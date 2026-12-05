/**
 * Noah 意図マッチ（Ask 入口用・決定論・依存ゼロ）
 * ========================================================================
 *
 * 本人が Noah に打ち込んだ・話した言葉から負を読み、合うエージェントを
 * 理由つきに出す。棚(lib/noah-shelf.ts)の決定論を尊重し、学習モデルも乱数も
 * 使わない。意味マッチ(ハッシュ化 TF-IDF)＋ topic 一致＋固定の重みだけで並べる。
 * 学習(LinUCB)は棚にも Ask にも入れない。学習は個人化フィード側に限る
 * (INTEGRATION.md 参照)。
 *
 * 入力は本人の意図シグナル(typed / in_app_search / push_to_talk / history_opt_in)
 * のみ。受動収集ソースは拒否する。
 *
 * この参照移植は Python 版(noah_reco)と同じロジック。自己完結のため型を最小限に
 * 再定義してある。Noah 本体に入れる時は、カタログを ResearchSummary(lib/
 * noah-research-types.ts)で受け、topic を Noah の正規タグ付けに合わせる。
 */

// ---- 型（自己完結の最小定義。本体では ResearchSummary 等に合わせる）----------
export type NoahTopic =
  | 'dev' | 'research' | 'support' | 'office' | 'study' | 'home' | 'health';

export const TOPIC_LABELS: Record<NoahTopic, string> = {
  dev: '開発', research: '調査', support: '顧客対応',
  office: '事務・文章', study: '勉強', home: '家のこと', health: '健康',
};
export const SHELF_OF: Record<NoahTopic, 'earn' | 'learn' | 'life'> = {
  dev: 'earn', research: 'earn', support: 'earn', office: 'earn',
  study: 'learn', home: 'life', health: 'life',
};

export interface MatchAgent {
  id: string;
  name: string;
  summary: string;
  tags: string[];        // capabilities / ResearchSummary.tags
  topic: NoahTopic | '';
  available?: boolean;
  url?: string | null;
}

export interface MatchResult {
  agent: MatchAgent;
  score: number;
  reason: string;
}

export interface Proposal {
  topic: string;
  bestRelevance: number;
}

const ALLOWED_SOURCES = new Set([
  'typed', 'in_app_search', 'push_to_talk', 'history_opt_in',
]);
const FORBIDDEN_SOURCES = new Set([
  'ambient_mic', 'background_audio', 'third_party_scrape',
]);

export class ConsentError extends Error {}

export function assertConsent(source: string, consentGranted = true): void {
  if (FORBIDDEN_SOURCES.has(source)) {
    throw new ConsentError(`source '${source}' is a passive/non-consented signal; refused by design`);
  }
  if (!ALLOWED_SOURCES.has(source)) {
    throw new ConsentError(`source '${source}' is not an allowed, user-directed signal`);
  }
  if (!consentGranted) throw new ConsentError('consent not granted');
}

// ---- 意図抽出（topic ラベル -> 語彙。lib/noah-shelf.ts の topic に対応）--------
const LEX: Record<string, string[]> = {
  '開発': ['コード', 'バグ', '実装', 'リファクタ', 'プログラム', 'デバッグ', 'エラー', 'ビルド', 'code', 'bug', 'debug', 'refactor', 'build', 'error'],
  '調査': ['調べ', 'リサーチ', '情報収集', '出典', '論文', 'まとめ', 'ポッドキャスト', '文字起こし', 'research', 'sources', 'podcast', 'transcribe', 'transcription'],
  '顧客対応': ['問い合わせ', '返信', 'クレーム', 'カスタマー', '営業', '交渉', '接客', '商談', 'inquiry', 'reply', 'customer', 'support', 'sales', 'negotiation'],
  '事務・文章': ['要約', '資料', '翻訳', '議事録', '口述', '字幕', '動画', 'CSV', '書き起こし', '会議', 'summary', 'translate', 'minutes', 'dictation', 'subtitle', 'meeting', 'csv'],
  '勉強': ['勉強', '学習', '教材', '小テスト', '暗記', '問題', '復習', '辞書', 'study', 'learn', 'quiz', 'memorize', 'review'],
  '家のこと': ['掃除', '料理', '洗濯', '片付け', '献立', 'ゴミ', '収納', '買い物', '買い忘れ', '買わ', '切らし', '在庫', '家事', 'clean', 'cook', 'laundry', 'tidy', 'meal', 'groceries'],
  '健康': ['痛い', '痛み', 'だるい', '眠れ', '眠く', '疲れ', '肩こり', '頭痛', '咳', '熱', '不安', '落ち込', 'しんどい', 'やる気', 'ストレス', '睡眠', '体調', 'pain', 'tired', 'sleep', 'headache', 'anxious', 'stressed', 'health'],
};
const URGENCY = ['今すぐ', '急', 'すぐに', 'やばい', '間に合わ', '今日中', '期限', '締切', 'もう無理', 'urgent', 'asap', 'now', 'today', 'deadline'];

export interface Need { text: string; cats: Set<string>; keywords: string[]; urgency: number; }

export function extract(text: string): Need {
  const cats = new Set<string>();
  const keywords: string[] = [];
  for (const [label, triggers] of Object.entries(LEX)) {
    for (const t of triggers) if (text.includes(t)) { cats.add(label); keywords.push(t); }
  }
  let urgency = 0;
  for (const u of URGENCY) if (text.includes(u)) urgency = Math.min(1, urgency + 0.5);
  return { text, cats, keywords: [...new Set(keywords)], urgency };
}

// ---- 埋め込み（依存ゼロのハッシュ化 TF-IDF。本番は多言語 embedding に差し替え）--
const DIMS = 8192;
type SparseVec = Map<number, number>;

function fnv(tok: string): number {
  let h = 2166136261;
  for (let i = 0; i < tok.length; i++) h = Math.imul(h ^ tok.charCodeAt(i), 16777619) >>> 0;
  return h % DIMS;
}
function tokens(text: string): string[] {
  text = text.toLowerCase();
  const words = text.match(/[a-z0-9]+/g) ?? [];
  const cjk = (text.match(/[぀-ヿ一-龯]/g) ?? []).join('');
  const bi: string[] = [];
  for (let i = 0; i < cjk.length - 1; i++) bi.push(cjk.slice(i, i + 2));
  return [...words, ...bi, ...cjk.split('')];
}

export class Embedder {
  private idf = new Map<number, number>();
  private n = 0;
  fit(corpus: string[]): this {
    this.n = corpus.length;
    const df = new Map<number, number>();
    for (const doc of corpus) {
      const seen = new Set(tokens(doc).map(fnv));
      for (const h of seen) df.set(h, (df.get(h) ?? 0) + 1);
    }
    for (const [h, c] of df) this.idf.set(h, Math.log((1 + this.n) / (1 + c)) + 1);
    return this;
  }
  vec(text: string): SparseVec {
    const tf = new Map<number, number>();
    for (const t of tokens(text)) { const h = fnv(t); tf.set(h, (tf.get(h) ?? 0) + 1); }
    if (tf.size === 0) return new Map();
    const max = Math.max(...tf.values());
    const v: SparseVec = new Map();
    for (const [h, c] of tf) { const w = (c / max) * (this.idf.get(h) ?? 1); if (w) v.set(h, w); }
    return v;
  }
}

function cosine(a: SparseVec, b: SparseVec): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (const [k, va] of a) { na += va * va; const vb = b.get(k); if (vb) dot += va * vb; }
  for (const vb of b.values()) nb += vb * vb;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// ---- マッチャ（決定論。候補生成 -> ランキング -> 理由）------------------------
const W = { sem: 1.0, cat: 0.6, qual: 0.0, urg: 0.2 }; // Ask は品質学習を使わない
const POOL = 12;
const PROP_THRESHOLD = 0.35;

export class IntentMatcher {
  private emb = new Embedder();
  private vecs = new Map<string, SparseVec>();
  constructor(private agents: MatchAgent[]) {
    const corpus = agents.map(a => this.profile(a));
    this.emb.fit(corpus);
    for (const a of agents) this.vecs.set(a.id, this.emb.vec(this.profile(a)));
  }
  private profile(a: MatchAgent): string {
    const label = a.topic ? TOPIC_LABELS[a.topic] : '';
    return [a.name, a.summary, ...a.tags, label].join(' ');
  }
  private cats(a: MatchAgent): Set<string> {
    const s = new Set<string>(a.tags);
    if (a.topic) s.add(TOPIC_LABELS[a.topic]);
    return s;
  }
  private features(need: Need, a: MatchAgent, q: SparseVec) {
    const sem = cosine(q, this.vecs.get(a.id) ?? new Map());
    const agentCats = this.cats(a);
    const overlap = [...need.cats].filter(c => agentCats.has(c)).length;
    const catScore = need.cats.size ? overlap / need.cats.size : 0;
    const urgMatch = overlap ? need.urgency : need.urgency * 0.3;
    const hasRel = overlap > 0 || sem > 1e-6 ? 1 : 0;
    const base = W.sem * sem + W.cat * catScore + hasRel * (W.urg * urgMatch);
    return { sem, overlap, catScore, relevance: catScore + sem, base };
  }
  private candidates(need: Need, q: SparseVec) {
    return this.agents
      .filter(a => a.available !== false)
      .map(a => ({ a, f: this.features(need, a, q) }))
      .filter(x => x.f.base > 0)
      .sort((p, n) => n.f.base - p.f.base)
      .slice(0, POOL);
  }
  recommend(text: string, source: string, topK = 4): MatchResult[] {
    assertConsent(source);
    const need = extract(text);
    const q = this.emb.vec([need.text, ...need.keywords, ...need.cats].join(' '));
    return this.candidates(need, q)
      .map(({ a, f }) => ({ agent: a, score: f.base, reason: reasonText(need, a, this.cats(a), f.overlap) }))
      .sort((p, n) => n.score - p.score)
      .slice(0, topK);
  }
  /** どの topic にも当てはまらない負なら、新規エージェント提案を返す（Eve に渡す用）。*/
  proposeNewAgent(text: string, source: string): Proposal | null {
    assertConsent(source);
    const need = extract(text);
    if (!need.text.trim() || need.cats.size > 0) return null;
    const q = this.emb.vec([need.text, ...need.keywords].join(' '));
    const best = this.candidates(need, q).reduce((m, { f }) => Math.max(m, f.relevance), 0);
    if (best >= PROP_THRESHOLD) return null;
    return { topic: need.text.slice(0, 18), bestRelevance: best };
  }
}

function reasonText(need: Need, a: MatchAgent, agentCats: Set<string>, overlap: number): string {
  const bits: string[] = [];
  if (need.keywords.length) bits.push(`「${need.keywords[0]}」と伝えてくれたから`);
  const matched = [...need.cats].filter(c => agentCats.has(c));
  if (matched.length) bits.push(`${matched.join('・')} の相談に合うから`);
  if (bits.length === 0) bits.push('書いてくれた内容と意味的に近いから');
  if (need.urgency >= 0.5 && overlap) bits.push('急ぎと判断したので上位に');
  return bits.join('、') + '。';
}
