// 見本に使う 4 つの実在の Agent。数・工程・道具の名前は、2026-12-25 の本番（https://avoado.si/api/noah/intake?id=…）の値のまま（data/*.json）。
// pain（困りごとの 1 行）・does・give・get は、提供者の説明と道具の説明から、この設計のために書いた見本の文（本番にはまだ無い）。
import { readFileSync } from 'node:fs';
import { ROOT } from './lib.mjs';
const { NOAH_PIN_TOPIC_LABELS } = await import(ROOT + 'noah-pins.ts');
/** 本番の入口（/api/noah/intake?id=…）の答えから、カードに使う欄だけを残した写し（2026-12-25 に取った物）。 */
const prod = (key) => JSON.parse(readFileSync(new URL(`./data/${key}.json`, import.meta.url), 'utf8'));

/** 見本の文。source は、根拠にした元の文（提供者の説明・道具の日本語の 1 行）。 */
const COPY = {
  fitcard: {
    pain: 'ネットで買うシャツ、どのサイズか迷う。',
    does: '合うシャツを入れると、買うサイズが返る。',
    give: '持っていて合うシャツ', get: '買うサイズ',
    source: '「ほしいシャツと、持っていて合うシャツを入れると、合うサイズを勧めます。」（道具「シャツのサイズを選ぶ」の日本語の 1 行）',
  },
  idphoto: {
    pain: '証明写真の大きさと決まりが、分からない。',
    does: '顔写真を入れると、規格に合う証明写真が返る。',
    give: '顔写真と書類の規格', get: '規格に合う証明写真',
    source: '「顔写真と書類の規格を入れると、パスポートやビザなどの規格に合う写真にします。」（道具「証明写真を作る」）',
  },
  lifescenario: {
    pain: '子どもが困った場面で、何と言えばいいか迷う。',
    does: '場面を入れると、合う練習の場面が返る。',
    give: '子どもが直面している場面', get: '合う練習の場面',
    source: '「子どもが直面している場面を入れると、合う練習の場面を最大 3 つ出します。」（道具「場面に合う練習を探す」）',
  },
  pakki: {
    pain: '米国の包装のブランドを、出典つきで調べたい。',
    does: '探したい言葉を入れると、合うブランドが返る。',
    give: '探したい言葉', get: '合うブランドの一覧',
    source: '「ブランド名・分類・包装の形などの言葉を入れると、合うブランドを出します。」（道具「包装のブランドを探す」）',
  },
};

export function agent(key) {
  const d = prod(key);
  const holders = d.pass ? d.pass.holders : d.users;
  return {
    key, id: d.id, name: d.name, host: d.host, topic: d.topic, topicLabel: NOAH_PIN_TOPIC_LABELS[d.topic], ...COPY[key],
    summaryJa: d.summaryJa, steps: d.steps,
    tools: d.steps.filter((s) => s.id.startsWith('tool:')).map((s) => s.labelJa ?? s.label),
    toolCount: d.tools, taps: d.connect.taps, typed: d.connect.typed, free: d.connect.price.model === 'free',
    placeLabel: d.connect.placeLabel, holders, checkedAt: new Date(d.checkedAt + 9 * 3600_000).toISOString().slice(0, 10),
  };
}
export const KEYS = Object.keys(COPY);
