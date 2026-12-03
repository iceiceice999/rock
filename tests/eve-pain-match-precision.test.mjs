// 話から道を出す口の「自分で選ばない」決まり（task 148・149。lib/eve-pain-intake.ts）。合う部品が無い時に、近いだけの物を道として出さない。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EVE_PAIN_NONE, evePainCardKey, evePainCards, evePainPlan, evePainTerms } from '../lib/eve-pain-intake.ts';

const cards = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;
const key = (plan) => (plan.chosen ? evePainCardKey(plan.chosen) : null);

void test('本人の言葉の半分も受け止められない時は選ばず、候補と「どれも違う」を出して聞く', () => {
  // 「背景を消す」部品は棚に無い。証明写真の部品は「写真」だけで合う。
  const plan = evePainPlan('写真の背景を消したい', cards);
  assert.equal(plan.chosen, null);
  assert.ok(plan.question, '聞く');
  assert.equal(plan.question.options.at(-1).key, EVE_PAIN_NONE, '最後は「どれも違う」');
  assert.equal(plan.question.options.at(-1).label, 'どれも違う');
  assert.ok(plan.matches[0].coverage < 0.5);

  // 選んだら、その道になる。「どれも違う」なら、道は出さず、Eve に作ってもらう候補にする。
  const picked = evePainPlan('写真の背景を消したい', cards, plan.question.options[0].key);
  assert.equal(key(picked), plan.question.options[0].key);
  assert.equal(picked.question, null);
  const declined = evePainPlan('写真の背景を消したい', cards, EVE_PAIN_NONE);
  assert.equal(declined.declined, true);
  assert.equal(declined.chosen, null);
  assert.equal(declined.question, null);
  assert.equal(declined.verdictLine, null);
});

void test('棚に無い仕事は、近い語があっても道にしない（中国の鉄道・GitLab・天気予報・鍵）', () => {
  for (const said of ['中国の鉄道の切符を検索したい', 'GitLab のマージリクエストや課題をまとめて見たい', '世界の天気予報と、今の天気を知りたい', '家の鍵をどこに置いたか忘れる']) {
    assert.equal(evePainPlan(said, cards).chosen, null, said);
  }
});

void test('漢字 1 字だけで合った物は、自分では選ばない（「鍵」は家の鍵か、秘密の鍵か分からない）', () => {
  const plan = evePainPlan('家の鍵をどこに置いたか忘れる', cards);
  assert.ok(plan.matches.every((match) => match.firm === false));
  assert.ok(plan.question === null || plan.question.options.at(-1).key === EVE_PAIN_NONE);
});

void test('2 つに分かれて聞く時も、最後に「どれも違う」を置く', () => {
  const plan = evePainPlan('今日の星の位置が知りたい。毎朝見てる', cards);
  assert.ok(plan.question);
  assert.ok(plan.question.options.length >= 3, '2 つ以上の候補と「どれも違う」');
  assert.equal(plan.question.options.at(-1).key, EVE_PAIN_NONE);
});

void test('点が近くても、本人の言葉の半分を受け止めない物とは競わせない（ポーランドの会社に、スイスの登記は並べない）', () => {
  const plan = evePainPlan('ポーランドの取引先の会社が本物か確かめたい', cards);
  assert.equal(key(plan), 'mcp-registry:ai.firmy/mcp#search_companies');
  assert.equal(plan.question, null);
});

void test('同じ困りごとの文のカード（同じ相手の別の入口）は 1 枚だけ並べ、それで聞かない', () => {
  const plan = evePainPlan('海外送金が届かない。SWIFTの状態の意味を知りたい', cards);
  assert.equal(plan.question, null);
  assert.match(key(plan), /^mcp-registry:ai\.ohmyfin\/[^#]+#gpi_status_codes$/u);
  const pains = plan.matches.map((match) => match.card.pain);
  assert.equal(new Set(pains).size, pains.length, '同じ文が 2 度出ない');
});

void test('語の分け方: 回数・分数の言い方は語にしない。送り仮名の入った名詞と国の呼び方は 1 語にする', () => {
  const quantity = evePainTerms('1回15分かかる。月に3回。1時間半。3社');
  for (const term of ['回', '分', '月', '時間', '時間半', '間半', '社']) assert.ok(!quantity.has(term), term);
  const words = evePainTerms('PDF の読み上げと、ビザの手続き、アメリカの支払い');
  for (const term of ['読上', '手続', '米国', '支払', 'pdf']) assert.ok(words.has(term), term);
  assert.ok(evePainTerms('米国の売上税').has('米国'), '「米国」と書いても同じ語');
  assert.ok(evePainTerms('.ai のドメイン').has('.ai'), 'ドメインの終わり');
  assert.ok(!evePainTerms('毎朝見てる').size, '「毎朝」と送り仮名の前の「見」だけの文には、語が無い');
});

void test('言い換えた 18 文（カードの文を写さずに書いた物）で、違う道を自分で選ばない。15 文以上は聞かずに選ぶ', () => {
  const cases = [
    ['UAEのスーパーでどこが一番安いか比べたい', 'ae.brainy/grocery-prices#grocery_compare_list'],
    ['UAEに会社を作らずに社員を雇う手続きを知りたい', 'ae.employerofrecord/moha#how_to_hire_in_the_uae'],
    ['ドバイの家庭菜園で今何を植えたらいい？', 'ae.plantguide/dubai-gardening#what_to_plant'],
    ['とうもろこしの育て方を、畑の準備から収穫まで知りたい', 'africa.divisi/divisi#read_guide'],
    ['アメリカの薬局が薬をいくらで仕入れているか知りたい', 'ai.agentlookups/counterscript#drug_price'],
    ['アメリカで荷物を出せる近くの郵便局を探したい', 'ai.airboxship/shipping-public#find_pickup_hubs'],
    ['LDLコレステロールを下げるサプリを知りたい', 'ai.aviado/health#get_supplements_for_biomarker'],
    ['リトアニアの最低賃金を知りたい', 'ai.buhalteris/mcp#get_tax_rates'],
    ['ポーランドの取引先の会社が本物か確かめたい', 'ai.firmy/mcp#search_companies'],
    ['パスポートの証明写真のサイズを知りたい', 'ai.idphoto/mcp#list_photo_specs'],
    ['ブラジルの法律の条文を探したい', 'ai.kivohub/pesquisa-de-leis#search_legislation'],
    ['血液検査の項目の意味が分からない', 'ai.mediora/mediora#mediora__list_markers'],
    ['緊張した時にできる呼吸の練習を知りたい', 'ai.mosaya/practice#find_practice'],
    ['海外送金が届かない。SWIFTの状態の意味を知りたい', 'ai.ohmyfin/banking-intelligence#gpi_status_codes'],
    ['無料で使えるフォントを探してる', 'ai.onlyfonts/onlyfonts#search_fonts'],
    ['持ち主から直接予約できる民泊を探したい', 'ai.openstays/property-passports#search_stays'],
    ['性格診断のテストを探したい', 'ai.freudly/tests#search_tests'],
    ['ベトナムの温室効果ガスの報告義務を知りたい', 'ai.ecocheck/ecocheck#get_ghg_regulations'],
  ];
  const pool = evePainCards(cards);
  const painOf = (cardKey) => pool.find((card) => evePainCardKey(card) === `mcp-registry:${cardKey}`)?.pain;
  let chosen = 0;
  for (const [said, expected] of cases) {
    const want = painOf(expected);
    assert.ok(want, `${expected} のカードがある`);
    const plan = evePainPlan(said, cards);
    if (plan.chosen) {
      // 同じ困りごとの文のカード（同じ道具の別の入口）は、同じ道として数える。
      assert.equal(plan.chosen.pain, want, `${said} で違う道を選んだ`);
      chosen++;
    } else {
      assert.ok(plan.question?.options.some((option) => painOf(option.key.replace(/^mcp-registry:/u, '')) === want), `${said} の候補に、合う物が無い`);
    }
  }
  assert.ok(chosen >= 15, `聞かずに選んだのは ${chosen} 文`);
});
