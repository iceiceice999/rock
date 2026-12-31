/**
 * Noah のピンタレスト風の一覧（task 115。2026-11-22 の本人の決定）: 並べる Agent の分野と色、カードの高さ、数えた実績の点、並べ方。
 *
 * 通信も保存もしない関数だけ（保存は lib/noah-boards-store.ts、入口は lib/noah-pins-api.ts）。
 * 並びに、学習したモデルを使わない。乱数も使わない。使うのは、数えた事実（保存した人・頼んで成果が返った人・「表示しない」にした人の数）と、決まった式だけ。
 * 借りた考え（どれも、学習の部分は借りない）:
 * - X の For You（github.com/xai-org/x-algorithm、Apache-2.0）の作りの形: 候補の出所 → 外す規則 → 重み付きの和 → 同じ作者が続くと下げる → 新しい物を少し試す。
 *   X は重みを「学習したモデルが予測した確率」に掛けるが、Noah は数えた人数に掛ける（予測はしない）。
 * - Reddit の hot（reddit の公開コード r2/lib/db/_sorts.pyx）: sign × log10(max(|票|, 1)) + (時刻 − 1134028003) / 45000。12.5 時間ごとに、票が 10 倍の物と並ぶ。
 * - Pinterest の Pixie（arXiv:1711.07601）: ピン ↔ ボードの 2 部グラフを歩いて、よく行き着くピンを薦める。複数の起点から届いた物を強くする (Σ√回数)²。
 *   乱数で歩く代わりに、1 往復（Agent → ボード → Agent）で行き着く見込みを、決まった値で数える。
 * 仕様: docs/noah/spec-115-pin-grid.md。
 */
import { noahAdultCard } from './noah-adult.ts';

// ---------------------------------------------------------------------------
// 分野（カードの色と、続けて同じ分野を並べない決まりに使う）。決まった語の一致だけで決める（学習しない）。
// ---------------------------------------------------------------------------

/**
 * 分野。当たった語の点がいちばん多い分野（同じなら上の分野）。どれにも当たらなければ other。足す時は、ここへ 1 行足す。
 * words は目的を表す語（1 点）、weak は目的に関係なく多くの説明に出る語（0.5 点）。
 * 例: api・cli・data・web は多くの Agent の説明に出る。natural language の language、designed の design、
 * state of the art の art、in your browser の browser も、目的を表さない。
 * 2026-12-04: 本番の一覧の 41%（3,829 件中 1,585 件）が other だったので、語を足し、weak を分け、assist（アシスタント・操作）を一番下に足した。
 * 人が分野を付けた Agent（data/noah-agent-registry.json の category）は noahCuratedTopic で決める。
 * 6 文字より短い英字の語は、後ろも語の切れ目でだけ当たる（下の WORD_PATTERNS）。複数形は別の語として書く（stocks・images など）。
 */
export const NOAH_PIN_TOPICS = [
  { id: 'money', label: 'お金・税', words: ['税', '会計', '経理', '仕訳', '請求', 'インボイス', '給与', '年金', 'invoice', 'tax', 'accounting', 'payroll', 'finance', 'crypto', 'bank', 'budget',
    'finops', 'fintech', 'trading', 'invest', 'wallet', 'wallets', 'defi', 'expense', 'billing', 'insurance', 'loan', 'loans', 'mortgage', 'options trading', 'credit card', 'revenue', 'bookkeep', 'forex', 'equity',
    'stocks', 'taxes', 'banks', 'banking', 'financial',
    '投資', '株価', '為替', '経費', '保険', '確定申告', '家計', '金融', '決済', '見積', '财务', '报价'],
  // stock は在庫（in stock）にも、payment は従量課金の説明（pay per call）にも出る。
  weak: ['stock', 'price', 'pricing', 'prices', 'payment'] },
  // server は MCP の説明のほとんどに出る（「MCP server」）ので入れない。入れると、天気の MCP なども開発になる。
  { id: 'dev', label: '開発', words: ['git', 'coding', 'developer', 'deploy', 'database', 'sql', 'kubernetes', 'devops', 'debug', 'manpage',
    'development', 'software', 'programming', 'programmer', 'devtools', 'repo', 'repository', 'repositories', 'repos', 'terminal', 'shell', 'linux', 'aws', 'gcp', 'azure', 'infrastructure', 'testing', 'security', 'vulnerab', 'pentest',
    'monitoring', 'observability', 'frontend', 'backend', 'ide', 'vscode', 'next.js', 'dns', 'ssl', 'firewall', 'malware', 'exploit', 'mlops', 'code review', 'pull request',
    'evaluation', 'evals', 'benchmark', 'qa testing', 'llm gateway', 'ai gateway', 'api gateway', 'postgres', 'kafka', 'redis', 'mongodb', 'mysql', 'cms', 'wordpress', 'bash', 'powershell', 'zsh', 'url shortener', 'link shortener', 'short link',
    'コード', '開発', 'プログラ', 'エンジニア', 'セキュリティ', '开发', '代码'],
  // 配る場所・作った言語・つなぎ方（GitHub・npm・Python・API・CLI など）は、何をする Agent かを表さない。
  weak: ['github', 'code', 'api', 'apis', 'sdk', 'sdks', 'npm', 'python', 'typescript', 'javascript', 'golang', 'rust', 'cli', 'log', 'logs', 'docker', 'sandbox', 'hosting', 'vm', 'vms', 'gpu', 'gpus'] },
  { id: 'research', label: '調べもの', words: ['web search', 'search engine', 'serp', 'google search', 'deep research', 'research', 'news', 'paper', 'papers', 'arxiv', 'scholar', 'wiki', 'wikis', 'wikipedia', 'law', 'laws', 'legal', '法令', '調べ', '検索', 'statistics', 'patent',
    'encyclopedia', 'science', 'scientific', 'academic', 'citation', 'fact-check', 'regulation', 'government', 'court', 'pubmed', 'clinical', 'biomed', 'chemistry', 'physics', 'biology', 'genom', 'bioinformatic',
    '法務', '弁護士', '研究', '論文', '調査', '情報収集', '法律', '判例', '法規', '学术', '检索'],
  // search は「search, read and send」のように道具の動きとして多くの説明に出る。
  weak: ['search', 'web', 'docs', 'documentation', 'knowledge', 'lookup', 'look up'] },
  { id: 'work', label: '仕事', words: ['hiring', 'recruit', '求人', 'crm', 'sales', 'marketing', 'seo', 'email', 'emails', 'calendar', 'meeting', 'invoice', 'invoices', 'contract', 'contracts', 'ad copy', '広告',
    'productivity', 'helpdesk', 'ticket', 'proposal', 'rfp', 'leads', 'lead generation', 'outreach', 'resume', 'interview', 'slack', 'notion', 'presentation', 'ppt', 'pptx', 'slides', 'schedul', 'erp', 'procurement',
    'b2b', 'ecommerce', 'e-commerce', 'shopify', 'seller', 'freelanc', 'onboarding', 'compliance', 'call center', 'phone call', 'phone calls', 'front desk', 'receptionist', 'job search', 'job board', 'job boards', 'remote jobs', 'job postings', 'job listings', 'google drive', 'dropbox', 'onedrive', 'merchant', 'merchants',
    'カレンダー', '営業', '採用', '顧客', '業務', '提案', '会議', '議事録', 'スケジュール', 'ビジネス', '面接', '招聘', '办公'],
  // jobs は処理の仕事（background jobs）にも、project・task はコードの作業にも出る。予定は「〜の予定です」にも出る。
  weak: ['job', 'jobs', 'project', 'task', 'tasks', 'business', 'company', 'customer', 'office', '予定', '受付'] },
  { id: 'learn', label: '学び', words: ['learn', 'lesson', 'lessons', 'course', 'courses', 'quiz', 'quizzes', 'school', 'teacher', 'student', 'students', 'tutor', 'dictionary', 'vocabulary', 'pronunciation', 'pronounce',
    'math', 'mathemat', 'pinyin', 'speaking', 'exam', 'exams', 'kids', '英語', '中国語', '学習', '勉強',
    // english・japanese などの言語名だけでは学びと決めない（「日本の保育施設のデータ」「タイ語と英語の音声認識」が学びになった）。
    'education', 'tutorial', 'flashcard', 'homework', 'teaching', 'curriculum', 'university', 'classroom', 'kanji', 'grammar quiz', 'language learning',
    '教育', '学び', '先生', '授業', '受験', '教材', '学习'],
  // language は natural language（自然言語で頼める）にも、study は case study にも出る。
  weak: ['language', 'study'] },
  { id: 'life', label: '暮らし', words: ['travel', 'hotel', 'hotels', 'weather', 'recipe', 'recipes', 'food', 'foods', 'restaurant', 'transit', 'locker', 'toilet', 'shopping', 'family', 'childcare', '保育', '紅葉', '旅', '料理',
    'healthcare', 'health care', 'health record', 'medical', 'doctor', 'fitness', 'workout', 'diet', 'nutrition', 'sleep', 'mental health', 'wellness', 'pet', 'pets', 'real estate', 'rental', 'housing', 'apartment',
    'grocery', 'groceries', 'cooking', 'rent', 'rents', 'railway', 'rail', 'subway', 'metro', 'meal', 'meals', 'wine', 'beer', 'flight', 'flights', 'trip', 'trips', 'tourism', 'telehealth', 'patient', 'cancer', 'game', 'games', 'gaming', 'sports', 'anime', 'movie', 'movies',
    'dating', 'fashion', 'car', 'cars', 'vehicle', '쇼핑', 'ショッピング',
    '健康', '医療', '病院', '介護', '育児', '子育て', '買い物', '旅行', 'ペット', '不動産', '天気', '推し', 'アニメ', 'ゲーム', 'グルメ'],
  // map は concept map、home は Home Assistant や home page、event は event-driven、health は health check にも出る。
  // train は train a model（モデルの学習）の方が多いので入れない（電車は transit・railway・metro などで拾う）。
  weak: ['map', 'maps', 'home', 'homes', 'event', 'events', 'health'] },
  { id: 'data', label: 'データ', words: ['dataset', 'datasets', 'csv', 'analytics', 'chart', 'charts', 'sensor', 'sensors', 'iot', 'blockchain', 'onchain', 'census', 'open data',
    'spreadsheet', 'excel', 'bigquery', 'warehouse', 'etl', 'visualiz', 'dashboard', 'neo4j', 'graph database', 'time series', 'scraping', 'scraper', 'business intelligence', 'bi dashboard',
    '統計', '集計', 'グラフ', '数据'],
  weak: ['data', 'registry', 'catalog', 'metrics', 'geo', 'analysis', 'analyze', 'analyse', 'vector', 'embedding', 'データ', '分析'] },
  { id: 'media', label: '画像・動画・音', words: ['image', 'images', 'photo', 'photos', 'video', 'videos', 'audio', 'music', 'figma', 'youtube', 'podcast', '画像', '動画', '音楽',
    'voice', 'voices', 'speech', 'tts', 'avatar', 'animation', 'camera', 'film', 'films', '3d', 'diffusion', 'comfyui', 'svg', 'logo', 'logos', 'thumbnail', 'meme', 'memes', 'sticker', 'song', 'songs', 'singing',
    'talking head', 'illustrat', 'drawing', 'tiktok', 'instagram', 'sdxl', 'stable diffusion', 'poster', 'posters', 'text-to-image', 'image generation', 'face swap', 'faceswap', 'upscal',
    '写真', '音声', '映像', 'イラスト', 'デザイン', '声', '图像', '视频', '语音'],
  // design は designed（作られた）、art は state of the art にも出る。
  weak: ['design', 'color', 'colors', 'font', 'fonts', 'icon', 'icons', 'art', 'arts'] },
  { id: 'words', label: '言葉・文章', words: ['writing', 'translate', 'translation', 'summar', 'markdown', 'pdf', 'grammar', '文章', '翻訳', '要約',
    'writer', 'blog', 'article', 'essay', 'novel', 'transcri', 'ocr', 'proofread', 'paraphras', 'docx', 'note-taking', 'newsletter', 'chatbot', 'chat demo', 'content generation', 'content creation',
    '文書', '記事', 'ブログ', '小説', '文字起こし', '写作', '翻译'],
  // prompt は prompt injection、copy は copy files、story は user story にも出る。
  weak: ['text', 'document', 'prompt', 'copy', 'story', 'stories', 'notes'] },
  // desktop は「Claude Desktop で使える」と書く MCP が多いので、desktop automation などの言い回しだけ入れる。
  { id: 'assist', label: 'アシスタント・操作', words: ['assistant', 'computer use', 'computer-use', 'desktop automation', 'desktop agent', 'browser automation', 'browser agent', 'browser use', 'browser control',
    'web automation', 'rpa', 'orchestrat', 'multi-agent', 'secretary', 'n8n', 'zapier', 'agent platform', 'agent framework', 'agent runtime', 'personal agent', 'general agent', 'general-purpose', 'do anything',
    'on your behalf', 'app control', 'phone control', 'team of agents', 'ai team', 'ai workforce', 'digital worker', 'ai employee', 'workflow automation', 'task automation',
    'アシスタント', '秘書', '自動化', '自動操作', '代行', '助手', '自动'],
  // browser は「ブラウザで動く」、automat は automated tests にも出る。
  // copilot は「Claude Code・Cursor・Copilot で使える」のように、使える道具の名前としても出る。
  weak: ['copilot', 'automat', 'browser', 'gui', 'autonomous', 'workflow', '操作'] },
] as const;
export type NoahPinTopic = (typeof NOAH_PIN_TOPICS)[number]['id'] | 'other';
export const NOAH_PIN_TOPIC_LABELS: Record<NoahPinTopic, string> = { ...Object.fromEntries(NOAH_PIN_TOPICS.map((topic) => [topic.id, topic.label])), other: 'いろいろ' } as Record<NoahPinTopic, string>;

// タイムラインのジャンル。既存の分野はカードの色・並べ方と旧リンクに残す。
export const NOAH_DESIRE_LABELS = {
  pride: '認められたい',
  greed: '稼ぎたい',
  envy: '憧れに近づきたい',
  wrath: 'モヤモヤを晴らしたい',
  lust: '恋をしたい',
  gluttony: 'おいしく食べたい',
  sloth: '手間を減らしたい',
} as const;
type Desire = keyof typeof NOAH_DESIRE_LABELS;
const byTopic: Record<NoahPinTopic, Desire> = {
  money: 'greed', media: 'pride', words: 'pride', learn: 'envy', research: 'envy',
  dev: 'sloth', assist: 'sloth', work: 'sloth', life: 'sloth', data: 'sloth', other: 'sloth',
};

// タイトルの具体的な目的を優先し、説明、従来の分野の順に補う。提供元や利用者の情報は使わない。
function desireOf(text: string): Desire | undefined {
  if (/恋愛|恋人|恋活|婚活|結婚|マッチングアプリ|デートプラン|出会い|片思い|告白|\b(dating|romance|romantic|matchmaking|flirting|love letters?)\b/i.test(text)) return 'lust';
  if (/レシピ|料理|グルメ|献立|食べ物|食べたい|食事|食材|飲食店|レストラン|栄養|おやつ|\b(recipes?|cooking|foods?|meals?|restaurants?|dining|groceries|nutrition|cuisine|baking)\b/i.test(text)) return 'gluttony';
  if (/悩み|迷った時|不安|怒り|ストレス|深呼吸|しんこきゅう|瞑想|仲直り|気持ち|メンタル|愚痴|詐欺|トラブル|苦情|クレーム|不具合|\b(stress|anger|anxiety|meditation|breathing|therapy|mental health|complaints?|fraud|scams?|troubleshoot\w*|debug\w*)\b/i.test(text)) return 'wrath';
  if (/稼ぎ|副業|収入|収益|売上|集客|営業|投資|販売|商談|受託|求人|報酬|\b(sales|revenue|income|profit|investing|investments?|investors?|trading|traders?|finance|jobs|freelance|marketing)\b/i.test(text)) return 'greed';
  if (/上達|練習|勉強|英会話|スキル|トレーニング|語学|美容|\b(tutor\w*|lessons?|courses?|fitness|workouts?|coaching|practice)\b/i.test(text)) return 'envy';
  if (/投稿|作品|発信|自己紹介|履歴書|プレゼン|ポートフォリオ|\b(portfolio|resumes?|social media|presentations?|followers?)\b/i.test(text)) return 'pride';
  if (/自動化|時短|効率化|代行|\b(automate\w*|automation|productivity|scheduling)\b/i.test(text)) return 'sloth';
}

export function noahDesireGenre(card: {name: string; summary: string; topic: NoahPinTopic}): Desire {
  return desireOf(card.name) ?? desireOf(card.summary) ?? byTopic[card.topic];
}


/** 英字の語の当たり方: 前は語の切れ目。6 文字以上の語は語幹として後ろを問わず、短い語は後ろも切れ目（api が rapid に、log が catalog に当たらないように）。 */
const pattern = (word: string) => (/^[\x20-\x7e]+$/u.test(word)
  ? new RegExp(`(?<![a-z0-9])${word.trim().replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}${word.trim().length >= 6 ? '' : '(?![a-z0-9])'}`, 'u')
  : word);
const WORD_PATTERNS = new Map(NOAH_PIN_TOPICS.map((topic) => [topic.id, { words: topic.words.map(pattern), weak: topic.weak.map(pattern) }]));
/**
 * 分野を決める時に外す、出どころの名前。Hacker News から来た物の説明は「Hacker Newsで紹介されたAgentです。…」で、
 * news の語だけで調べものになっていた（2026-12-04 に 232 件中 181 件）。
 */
const SOURCE_NAMES = /hacker\s*news/gu;
const hitCount = (patterns: readonly (string | RegExp)[], text: string) => patterns.filter((word) => (typeof word === 'string' ? text.includes(word) : word.test(text))).length;
/** 名前と説明から分野を決める。英字は小文字にして、当たった語の点（words は 1 点、weak は 0.5 点）がいちばん多い分野（同じなら上の分野）。どれにも当たらなければ other。 */
export function noahPinTopic(name: string, summary: string): NoahPinTopic {
  // 成人向け・無検閲・顔の差し替えの物（18 歳以上と答えた人にだけ見せる物。決め方は lib/noah-adult.ts の一つだけ）は、
  // 学び・暮らしなどの普段の分野に出さない。「中国語の成人向け対話小説」が学びになっていた（2026-12-04）。
  if (noahAdultCard({ name, summary })) return 'other';
  const text = ` ${name} ${summary} `.toLowerCase().replace(SOURCE_NAMES, ' ');
  let best: NoahPinTopic = 'other', most = 0;
  for (const topic of NOAH_PIN_TOPICS) {
    const patterns = WORD_PATTERNS.get(topic.id)!;
    const score = hitCount(patterns.words, text) + hitCount(patterns.weak, text) / 2;
    if (score > most) { best = topic.id; most = score; }
  }
  return best;
}

/**
 * 人が付けた分野（data/noah-agent-registry.json の category。20 種類）から、Noah の分野へ。
 * この台帳の説明（summary）は確かめた事のメモなので、語で分けると多くが other になる（2026-12-04 に 786 件中 616 件）。
 * 知らない分野の名前は null を返す（呼ぶ側は語で分ける）。ゲーム・シミュレーションは当てる分野が無いので、語で分ける。
 */
const CATEGORY_TOPICS: Readonly<Record<string, NoahPinTopic>> = {
  '汎用・個人業務': 'assist', 'ブラウザ・Web操作': 'assist', 'PC操作': 'assist', 'スマホ操作': 'assist',
  '開発・コード': 'dev', 'IT運用': 'dev', '検証・テスト': 'dev', 'セキュリティ': 'dev',
  '調査・一般': 'research', '調査・科学': 'research', '法律・専門業務': 'research', '医療・研究': 'research',
  '調査・金融': 'money', 'データ分析': 'data', '創作・文書': 'words', '顧客対応': 'work', '営業・採用': 'work', '教育': 'learn', '健康管理': 'life',
};
export function noahTopicFromCategory(category: string | null | undefined): NoahPinTopic | null {
  return category ? CATEGORY_TOPICS[category.trim()] ?? null : null;
}
/**
 * 人が分野を付けた Agent の分野。名前の語で分野が決まればそれを先にする（「汎用・個人業務」の旅程の Agent は、暮らしの方が探しやすい）。
 * 名前で決まらなければ人が付けた分野、それも無ければ名前と説明の語で決める。
 */
export function noahCuratedTopic(name: string, summary: string, category: string | null | undefined): NoahPinTopic {
  const byName = noahPinTopic(name, '');
  if (byName !== 'other') return byName;
  return noahTopicFromCategory(category) ?? noahPinTopic(name, summary);
}

/** 文字の並びから、決まった 32 bit の数（FNV-1a）。カードの高さと、色の濃さを決めるだけに使う（並びには使わない）。 */
export function noahPinHash(value: string): number {
  let hash = 0x811c9dc5;
  for (const char of value) { hash ^= char.codePointAt(0) ?? 0; hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash >>> 0;
}
/** カードの絵の面の高さ（3 段）。同じ Agent はいつも同じ高さ（並べ直しても、カードの形が変わらない）。 */
export const noahPinShape = (id: string): 0 | 1 | 2 => (noahPinHash(id) % 3) as 0 | 1 | 2;
/** 絵の面に大きく出す文字（名前の頭の 1〜2 文字。英字は大文字）。 */
export function noahPinInitials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return '?';
  const first = Array.from(words[0]);
  if (/^\p{Script=Latin}/u.test(first[0] ?? '')) return (words.length > 1 ? first[0] + Array.from(words[1])[0] : first.slice(0, 2).join('')).toUpperCase();
  return first[0];
}

// ---------------------------------------------------------------------------
// 数えた実績の点（Reddit の hot）
// ---------------------------------------------------------------------------

export const NOAH_PIN_RANK = {
  /** 票の重み。保存した人 1、頼んで成果が返った人 2、「表示しない」にした人 −5（X と同じく、嫌がられた事を強く引く）。 */
  saveWeight: 1, succeededWeight: 2, hideWeight: 5,
  /** Reddit の hot の時間の幅（秒）と、起点（2005-12-08）。 */
  hotSeconds: 45_000, hotEpoch: 1_134_028_003,
  /** 5 枚に 1 枚は、まだ実績の無い新しい物を試しに出す（X の新しい投稿のお試し・棚の 5 枚に 1 枚と同じ考え）。 */
  trialEvery: 5,
  /** お試しの並び: 新しく握手が通った順。押すだけで試せる物は、この分（3 日）新しく扱う（task 121）。 */
  freshOneTapMs: 259_200_000,
  /** 同じ提供者が、近くに続いてよい数（直近 lookback 枚の中で）。X の同じ作者が続くと下げる決まりの代わり。 */
  sameProviderWithin: 6, sameProviderMax: 1,
  /** 同じ分野が続いてよい枚数。 */
  sameTopicRun: 2,
  /** 「これも使われています」に使う最小の人数（docs/noah-detailed-design.md 18 章の「見せる最小の人数」と同じ）。 */
  minPeople: 5,
  /** 本人の保存の重みの半減期（日）。新しい保存ほど、おすすめに強く効く（Pixie の起点の重み）。 */
  halfLifeDays: 7,
  /** 1 頁の枚数・本人のおすすめの起点の数・「これも使われています」の枚数。 */
  pageSize: 30, personalQueries: 20, related: 12,
};

/** 票: 保存した人 + 2 × 成果が返った人 − 5 × 表示しない人。どれも人数（同じ人の 2 回目は数えない）。 */
export function noahPinVotes(stats: { savers: number; succeeded: number; hides: number }): number {
  return stats.savers * NOAH_PIN_RANK.saveWeight + stats.succeeded * NOAH_PIN_RANK.succeededWeight - stats.hides * NOAH_PIN_RANK.hideWeight;
}
/** Reddit の hot と同じ式。anchorAt は、その Agent が一覧に載った時刻（ミリ秒）。小数 7 桁で丸める。 */
export function noahPinHot(votes: number, anchorAt: number): number {
  const order = Math.log10(Math.max(Math.abs(votes), 1)), sign = votes > 0 ? 1 : votes < 0 ? -1 : 0;
  const seconds = anchorAt / 1000 - NOAH_PIN_RANK.hotEpoch;
  return Math.round((sign * order + seconds / NOAH_PIN_RANK.hotSeconds) * 1e7) / 1e7;
}

// ---------------------------------------------------------------------------
// 本人へのおすすめ（Pixie を、決まった値で）
// ---------------------------------------------------------------------------

/** 本人の保存（起点）。新しいほど重い（半減期 halfLifeDays）。 */
export type NoahPixieQuery = { familyId: string; savedAt: number };
/** 起点の Agent から、ボードを 1 つ経て行き着く Agent。boardSize は、そのボードの Agent の数。owner は、そのボードの持ち主（人数を数えるため）。 */
export type NoahPixieEdge = { from: string; to: string; boardId: string; boardSize: number; owner: string };

/**
 * 起点ごとに、1 往復（Agent → そのAgent を含むボード → そのボードの Agent）で行き着く見込みを数え、Pixie の (Σ√(重み × 見込み))² で合わせる。
 * 見込み = Σ_{起点と行き先を両方含むボード} 1 / (起点を含むボードの数 × ボードの Agent の数)（乱数で歩いた時の、1 歩目の行き着く割合と同じ）。
 * 行き先へ届いた人（ボードの持ち主）が minPeople 人より少ない物は使わない（少ない人の保存から、誰のボードか分からないように）。起点そのもの・exclude の物は出さない。
 */
export function noahPixieScores(queries: readonly NoahPixieQuery[], edges: readonly NoahPixieEdge[], now: number, exclude: ReadonlySet<string> = new Set()): { familyId: string; score: number; people: number }[] {
  const weight = new Map<string, number>();
  for (const query of queries) {
    const age = Math.max(0, now - query.savedAt) / 86_400_000;
    weight.set(query.familyId, Math.max(weight.get(query.familyId) ?? 0, 2 ** (-age / NOAH_PIN_RANK.halfLifeDays)));
  }
  const boardsOf = new Map<string, Set<string>>();
  for (const edge of edges) { const set = boardsOf.get(edge.from) ?? new Set<string>(); set.add(edge.boardId); boardsOf.set(edge.from, set); }
  const visits = new Map<string, Map<string, number>>(), people = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (edge.from === edge.to || !weight.has(edge.from) || weight.has(edge.to) || exclude.has(edge.to) || edge.boardSize < 1) continue;
    const share = 1 / ((boardsOf.get(edge.from)?.size ?? 1) * edge.boardSize);
    const byQuery = visits.get(edge.to) ?? new Map<string, number>();
    byQuery.set(edge.from, (byQuery.get(edge.from) ?? 0) + share);
    visits.set(edge.to, byQuery);
    const owners = people.get(edge.to) ?? new Set<string>(); owners.add(edge.owner); people.set(edge.to, owners);
  }
  const out: { familyId: string; score: number; people: number }[] = [];
  for (const [familyId, byQuery] of visits) {
    const count = people.get(familyId)?.size ?? 0;
    if (count < NOAH_PIN_RANK.minPeople) continue;
    let root = 0;
    for (const [from, value] of byQuery) root += Math.sqrt((weight.get(from) ?? 0) * value);
    out.push({ familyId, score: root * root, people: count });
  }
  return out.sort((a, b) => b.score - a.score || (a.familyId < b.familyId ? -1 : 1));
}

// ---------------------------------------------------------------------------
// 並べ方（候補の出所を混ぜる・新しい物を試す・続けない）
// ---------------------------------------------------------------------------

/** 1 枚分の、並べ方に要る事実。provider は台帳の名前の「/」の前（同じ提供者の物）。 */
export type NoahPinCandidate = { id: string; provider: string; topic: NoahPinTopic };
/**
 * 候補の出所。personal: フォローしたボードに新しく入った物と、本人へのおすすめ（最初の頁だけ）。popular: 票のある物の hot の順。
 * ran: 人が動かして成果が返った物（新しい順）。fresh: まだ実績の無い物（新しく握手が通った順。押すだけで試せる物を先に）。
 */
export type NoahPinSources = { personal: NoahPinCandidate[]; popular: NoahPinCandidate[]; ran: NoahPinCandidate[]; fresh: NoahPinCandidate[] };
/** 席の順。5 枚目ごとに fresh（お試し）。本人へのおすすめがあれば、3 枚目ごとに混ぜる。 */
const PATTERN: (keyof NoahPinSources)[] = ['personal', 'popular', 'ran', 'popular', 'fresh'];
const PIN_ORDERS = PATTERN.map(want => [...new Set([want, ...PATTERN])]);

/** 分野ごとに、各提供者の先頭の位置を最小ヒープで持つ。位置は元の出所の中での順番。
 * 同じ分野や提供者が何千枚続いても、毎回その全部を調べず、出せる物のうち元の位置が最も早い物を選ぶ。 */
function indexPinSource(items: NoahPinCandidate[], used: ReadonlySet<string>, exclude: ReadonlySet<string>) {
  const topics = new Map<NoahPinTopic, { heads: number[]; last: Map<string, number> }>();
  const next: number[] = [];
  items.forEach(({ id, provider, topic }, index) => {
    if (exclude.has(id)) return;
    let group = topics.get(topic);
    if (!group) {
      group = { heads: [], last: new Map() };
      topics.set(topic, group);
    }
    const previous = group.last.get(provider);
    if (previous === undefined) group.heads.push(index); // 昇順で追加するので、初めからヒープの順。
    else next[previous] = index;
    group.last.set(provider, index);
  });

  function first(heads: number[], root: number, best: number, recent?: ReadonlyMap<string, number>): number {
    // 子の位置は親より後ろ。親が既に見つけた最良の位置以降なら、その枝は調べない。
    while (root < heads.length && heads[root] < best) {
      const item = items[heads[root]];
      if (!used.has(item.id)) {
        if (!recent || (recent.get(item.provider) ?? 0) < NOAH_PIN_RANK.sameProviderMax) return heads[root];
        // 直近の提供者だけを今回は飛ばす。後の席では再び候補になる。
        const left = first(heads, root * 2 + 1, best, recent);
        return first(heads, root * 2 + 2, left, recent);
      }
      // 他の出所で既に選ばれた物もここで外す。同じ提供者の次の位置を下へ移す。
      const replacement = next[heads[root]] ?? items.length;
      let at = root;
      while (at * 2 + 1 < heads.length) {
        const left = at * 2 + 1;
        const child = left + 1 < heads.length && heads[left + 1] < heads[left] ? left + 1 : left;
        if (heads[child] >= replacement) break;
        heads[at] = heads[child];
        at = child;
      }
      heads[at] = replacement;
    }
    return best;
  }

  return (recent?: ReadonlyMap<string, number>, blocked?: NoahPinTopic) => {
    let best = items.length;
    for (const [topic, group] of topics) {
      if (topic !== blocked) best = first(group.heads, 0, best, recent);
    }
    return best < items.length ? items[best] : undefined;
  };
}

/**
 * 出所を決まった順に混ぜ、同じ Agent を 2 回出さず、同じ提供者が近くに続かないように、同じ分野が sameTopicRun 枚より続かないように並べる。
 * 決まりを守れる候補が無い時は、決まりを緩めて、出所の順に出す（空きを作らない）。size 枚まで。exclude（前の頁で出した物）は出さない。
 */
export function noahComposePins(sources: NoahPinSources, size: number, exclude: ReadonlySet<string> = new Set(), personalSlots = Infinity): NoahPinCandidate[] {
  const used = new Set<string>(), out: NoahPinCandidate[] = [];
  const queues = {
    personal: indexPinSource(sources.personal, used, exclude),
    popular: indexPinSource(sources.popular, used, exclude),
    ran: indexPinSource(sources.ran, used, exclude),
    fresh: indexPinSource(sources.fresh, used, exclude),
  };
  const recent = new Map<string, number>();
  let run = 0;
  for (let slot = 0; out.length < size; slot++) {
    const order = PIN_ORDERS[slot % PIN_ORDERS.length];
    const lastTopic = out.at(-1)?.topic;
    const blocked = run >= NOAH_PIN_RANK.sameTopicRun ? lastTopic : undefined;
    let item: NoahPinCandidate | undefined;
    for (const strict of [true, false]) {
      for (const key of order) {
        if (key === 'personal' && slot >= personalSlots) continue;
        item = strict ? queues[key](recent, blocked) : queues[key]();
        if (item) break;
      }
      if (item) break;
    }
    if (!item) break;
    const expired = out[slot - NOAH_PIN_RANK.sameProviderWithin];
    if (expired) {
      const count = recent.get(expired.provider)!;
      if (count === 1) recent.delete(expired.provider);
      else recent.set(expired.provider, count - 1);
    }
    recent.set(item.provider, (recent.get(item.provider) ?? 0) + 1);
    run = item.topic === lastTopic ? run + 1 : 1;
    used.add(item.id); out.push(item);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 頁の印（続きを読む時に、出所ごとの位置を持つ）
// ---------------------------------------------------------------------------

export type NoahPinCursor = {
  /** popular: 最後に出した物の [hot, id]。ran: [l2_at, id]。fresh: [握手が通った時 + 押すだけの加点, id]。null はその出所を最初から（または読み切った）。 */
  popular: [number, string] | null; ran: [number, string] | null; fresh: [number, string] | null;
  /** 読み切った出所。 */
  done: ('popular' | 'ran' | 'fresh')[];
  /** 最初の頁で、本人へのおすすめから出した物（後の頁で重ねて出さない）。30 件まで。 */
  shown: string[];
};
const ID = /^[\x21-\x7e]{3,400}$/u;
/** base64url（Workers と Node の両方で動くよう、Buffer を使わない）。 */
function base64url(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}
function unbase64url(value: string): string {
  const binary = atob(value.replace(/-/gu, '+').replace(/_/gu, '/') + '='.repeat((4 - (value.length % 4)) % 4));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (ch) => ch.charCodeAt(0)));
}
export function noahPinCursorEncode(cursor: NoahPinCursor): string {
  return base64url(JSON.stringify(cursor));
}
/** 壊れた印・形の違う印は null（呼ぶ側が 400 にする）。 */
export function noahPinCursorDecode(value: string): NoahPinCursor | null {
  if (!value || value.length > 8_000 || !/^[A-Za-z0-9_-]+$/u.test(value)) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(unbase64url(value)); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const o = parsed as Record<string, unknown>;
  if (Object.keys(o).some((key) => !['popular', 'ran', 'fresh', 'done', 'shown'].includes(key))) return null;
  const pair = (v: unknown): [number, string] | null | undefined => {
    if (v === null) return null;
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== 'number' || !Number.isFinite(v[0]) || typeof v[1] !== 'string' || !ID.test(v[1])) return undefined;
    return [v[0], v[1]];
  };
  const popular = pair(o.popular), ran = pair(o.ran), fresh = pair(o.fresh);
  if (popular === undefined || ran === undefined || fresh === undefined) return null;
  const done = o.done, shown = o.shown;
  if (!Array.isArray(done) || done.length > 3 || !done.every((key) => key === 'popular' || key === 'ran' || key === 'fresh')) return null;
  if (!Array.isArray(shown) || shown.length > 30 || !shown.every((id) => typeof id === 'string' && ID.test(id))) return null;
  return { popular, ran, fresh, done: [...new Set(done)] as NoahPinCursor['done'], shown: [...shown] as string[] };
}

// ---------------------------------------------------------------------------
// ボード
// ---------------------------------------------------------------------------

export const NOAH_BOARD_LIMITS = { boardsPerOwner: 100, pinsPerBoard: 500, followsPerOwner: 500, nameChars: 40 };
/** ボードの名前: 前後の空白を除いて 1〜40 文字。改行・制御文字を入れない。 */
export function noahBoardName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/gu, ' ');
  const chars = Array.from(name);
  if (chars.length < 1 || chars.length > NOAH_BOARD_LIMITS.nameChars || chars.some((ch) => (ch.codePointAt(0) ?? 0) < 0x20 || ch === '\u007f')) return null;
  return name;
}
export const noahBoardVisibility = (value: unknown): 'private' | 'public' | null => (value === 'private' || value === 'public' ? value : null);

/** 画面の文（決まった文）。 */
export const NOAH_PIN_TEXT = {
  save: '保存', saved: '保存済み', saveTo: '保存先', newBoard: '新しいボード', boardName: 'ボードの名前', public: '公開する（他の人も見られる・フォローできる）',
  create: '作って保存', hide: '表示しない', related: 'これも使われています', boardPicks: 'このボードに合う Agent', boardPicksNote: 'このボードの Agent を一緒に保存している人が多い物です。保存するほど、ボードごとに変わります。', boards: 'ボード', myBoards: 'あなたのボード', following: 'フォロー中のボード',
  follow: 'フォロー', unfollow: 'フォロー中', empty: 'まだ並べられる Agent がありません。少し後で開いてください。', signIn: '保存するには、サインインしてください。',
  closed: 'この一覧は、準備中です。', boardEmpty: 'このボードには、まだ Agent がありません。', more: '読み込んでいます…',
};

// ---------------------------------------------------------------------------
// カードの下の小さい行の、最初の語（誰の物か）。
// ---------------------------------------------------------------------------

/** Noah 自身の紹介の窓口（広告を含む）の印。workers.dev などの送信先の名前だけでは、誰の案内か分からないため（決め: 2026-11-23）。 */
export const NOAH_AD_NOTICE = 'Noahの案内（広告を含む）';
/** ふつうは送信先の名前（無ければ提供元）。Noah 自身の窓口は、その印。送信先は詳細の画面に出す。 */
export function noahCardOrigin(card: { host: string | null; provider: string; notice?: 'noah-ad' }): string {
  return card.notice === 'noah-ad' ? NOAH_AD_NOTICE : card.host ?? card.provider;
}
