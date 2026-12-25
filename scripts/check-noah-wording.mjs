/**
 * 画面・招待・広告の文に、入金の約束と、やめにくさの文が無い事を見張る。
 * 決まり: docs/precedents/rulings/noah-distribution.md の R-02（金額の目標は運営の中の数字。入金の約束として出さない）と、
 * docs/precedents/rulings/noah-free-paid.md の R-05（わざと不便にする仕掛けと、その文を作らない）、AGENTS.md §6。
 * 考え方の決まり（docs/precedents/rulings/philosophy.md の R-philosophy-01・05・07。「絶対に安全」「必ず成功」「今すぐ登録しないと」など）も、同じ一覧で見る。
 *
 * 読むのは、利用者に出る文字だけ（文字列・テンプレート・JSX の文）。注釈は読まない。
 * 見つけた時は、ファイルと行を全部出して、失敗で終わる。直し方は、文を直す事。例外を足さない。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** 目標の数字を持ってよい場所は、この 2 つだけ（R-noah-distribution-02）。やめにくさの文（stickiness）は、ここでも許さない。 */
export const TARGET_NUMBER_EXCEPTIONS = Object.freeze({
  'components/noah-teikibin-operator.tsx': '運営だけが見る、定期便の締めの画面（1 人に渡したい額の、初めの値）',
  'scripts/eve-revenue-plan.mjs': '運営の中の試算の道具（monthlyTarget）',
});

/** 差し込みの値（{amount}・${amount}・JSX の式）は、この 1 字に置き換えて、数字として読む。 */
const SLOT = '○';
const JA = /[\u3040-\u30ff\u3400-\u9fff]/u;

/** 漢数字（三十万・二千）を算用の数字にする。万・億は単位として残す。1 字だけの漢数字（一人・三つ）は、後ろが金額の単位の時だけ直す。 */
const KANJI = { 〇: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const kanjiNumber = (text) => {
  let total = 0, digit = 0;
  for (const ch of text) {
    const unit = { 十: 10, 百: 100, 千: 1000 }[ch];
    if (unit) { total += (digit || 1) * unit; digit = 0; } else digit = digit * 10 + KANJI[ch];
  }
  return String(total + digit);
};
/**
 * 当てる前に、書き方の違いをそろえる: NFKC（全角の数字・記号）、差し込み、漢数字、桁の区切り。
 * 日本語の文は、間の空白を全部詰める（「必 ず 稼 げ る」）。英語の文は、空白を 1 つにする。
 */
export function squeezeWording(text) {
  const plain = text.normalize('NFKC').replace(/\$?\{[^{}]*\}/gu, SLOT).replace(/[〇◯](?=\s*(?:万|千|円|ドル))/gu, SLOT)
    .replace(/[〇一二三四五六七八九十百千]+(?=\s*(?:万|億|円|ドル|割))/gu, kanjiNumber).replace(/(\d),(?=\d{3})/gu, '$1');
  return JA.test(plain) ? plain.replace(/\s+/gu, '') : plain.replace(/\s+/gu, ' ');
}

const N = `(?:[\\d${SLOT}][\\d.${SLOT}]*)`;
/** お金の額（円・ドル）。「30万」だけの時は、後ろが物の数（トークン・件・人・枠など）でない時だけ、お金と読む。 */
const MONEY = `(?:[¥$]${N}(?:万|千)?|${N}(?:億|万|千)?(?:円|ドル)|${N}万(?!トークン|件|人|枠|回|個|字|点|歩|体|ニューロン|アクセス|行|[\\d${SLOT}]))`;
const NOT = '(?!ま?せん|な[いくか])';
/** これから入る、という言い方。済んだ事（入りました・受け取りました）・打ち消し・条件（入ると・入る前）は当てない。 */
const COMING = `(?:が|を|は|も|ほど|くらい|ぐらい|以上|ずつ|分の|、|必ず|毎月|毎日|ずっと|あなたの|口座に|収入)*(?:入(?:る|ります|り続け|ってく)(?!と|前|時|まで|か)|振り込まれ(?:る|ます)|届(?:く|きます)|(?:もらえ|貰え|稼げ|かせげ)${NOT}|受け取(?:れ${NOT}|る事ができ|ることができ|ります)|手に(?:入(?:る|ります)|でき(?:る|ます))|保証(?:し|され|付))`;
/** 上限の話（「5 万円まで受け取れます」）は、約束ではない。 */
const LIMIT = '(?!まで|以下|以内)';
const MONTH = '(?:毎月|月々|月に|月額|月収|[1一]?[かヵケヶ]月に?|1日に?|毎日|月)';

// ---- 考え方（philosophy）の主題の言葉（kind: 'principle'）。言葉は全部、候補（Claude の案。本人が言った物ではない）。----
/** 文の終わりの打ち消し。「〜ませんか」「〜ない人はいない」は、打ち消しと読まない。 */
const NEG = '(?:ません(?!か)|ない(?!人|はず|わけ|訳|理由|か(?!も)))';
const NOTHING = '(?:(?:ありま|ございま)せん(?!か)|(?:ない|無い|なく)(?!か))';
/** 言い切りのすぐ後ろで、言い切りを取り消す形。「と約束できません」「とは限りません」「わけではありません」「保証はありません」。 */
const DENIED = `、?と(?:は|も)[^。!?\\n]{0,8}(?:${NEG}|限)|、?と(?:お?約束|保証|断言|断定)(?:は|を)?(?:し|でき|いたし|致し)${NEG}|、?と(?:言え|言い切れ|言い|言わ|書き|書か|限ら|限り)${NEG}`
  + `|(?:な)?(?:わけ|訳|もの|の)(?:で(?:は|も)|じゃ)${NOTHING}|(?:な)?(?:わけ|訳)(?:が|は)?${NOTHING}|(?:という|との)?(?:保証|約束|方法|やり方)(?:は|も)[^。!?、\\n]{0,6}(?:${NEG}|無い)|か(?:は|どうか)`;
const SURE = '(?:必ず|かならず|絶対に?|ぜったいに?|確実に|100%)、?';
/** 「今すぐ登録しないと」の後ろが、あおりではない形（使えないわけではありません・損をする事はありません）。 */
const NO_PRESSURE = `(?![^。!?\\n]{0,16}(?:(?:わけ|訳|もの)(?:で(?:は|も)|じゃ)|(?:損を?する|なくなる|困る)(?:こと|事)は)${NOTHING})`;
const LOSS = '(?:失[うわい]|なくな[るり]|間に合(?:わ|い)|逃[しすが]|手に入ら|もらえ(?:な|ま)|受け取れ(?:な|ま)|使え(?:な|ま)|損(?!(?:は|も|を)?(?:し(?:ない|ません)|あり|ない)))';
const EN_NOT = `(?:\\b(?:not|never|cannot)|n['’]t)`;
const EN_CLAIM = '(?:promise|claim|say|guarantee|mean)(?: that)?';

export const WORDING_RULES = Object.freeze([
  { id: 'promise', kind: 'money', label: '入金の約束（◯万円が入る・もらえる）', pattern: new RegExp(`(?:[¥$]${N}万?|${N}(?:億|万)(?:円|ドル)?|${N}(?:円|ドル)(?=が?(?:毎月|毎日|ずっと)))${LIMIT}${COMING}`, 'gu') },
  { id: 'monthly-promise', kind: 'money', label: '毎月の入金の約束（月◯円・月◯ドルが入る）', pattern: new RegExp(`${MONTH}${MONEY}${LIMIT}${COMING}`, 'gu') },
  { id: 'certain-amount', kind: 'money', label: '「必ず◯円」の形', pattern: new RegExp(`(?:必ず|絶対に?|確実に)(?:毎月|月に?|毎日)?${MONEY}${LIMIT}(?!の?(?:支払|お支払|かか|必要|請求))`, 'gu') },
  { id: 'target', kind: 'money', label: '運営の中の目標の数字（月 15 万・30 万・45 万・50 万・70 万・200 万円）', pattern: new RegExp(`(?:毎月|月々|月に|月額|月収|月)(?:15|30|45|50|70|200)万(?!円?の目標は運営)(?:円|(?!トークン|件|人|枠|回|個|字|点|歩|体|ニューロン|アクセス|行|\\d))`, 'gu') },
  { id: 'share', kind: 'money', label: '会社の取り分・本人の受け取りの約束（3 割・15 万など）', pattern: new RegExp(`(?:会社|運営|Noah|本人|あなた)(?:の|が|は|に)?(?:取り分|受け取り|受取|分|手元)?(?:は|が|を|に)?(?:${N}割|(?:15|30|45)万円?)`, 'gu') },
  { id: 'guaranteed', kind: 'money', label: '「必ず稼げる」の形', pattern: new RegExp(`(?:必ず|絶対に?|確実に|だれでも|誰でも)[^。!?\\n]{0,8}?(?:(?:稼げ|かせげ|儲か|もうか|収入にな|収益が出|収益にな|利益が出)(?!ま?せん|な[いく]|る?(?:とは|わけ|訳|保証は|か(?:を|どうか|は|確)|こと[はを]?|事[はを]?)|らな))|(?:収入|収益|利益|稼ぎ)を?保証(?:し(?:ます|ました|て)|され(?:る|ます|た)|付き)`, 'gu') },
  { id: 'stickiness', kind: 'exit', label: '「解約しにくい」「やめられない」の形', pattern: /(?:解約|退会)(?:が|は|を)?し(?:にく|づら)|(?:解約|退会)でき(?:ない(?:よう|仕組)|なくな|なくす)|(?:もう|絶対に?|一度[^。]{0,8}?|ずっと)(?:やめ|辞め)られな[いく]|^(?:やめ|辞め)られない$|(?:やめ|辞め)られない(?:仕組|サービス|アプリ|便利|面白|おもしろ|楽し)|(?:やめ|辞め)(?:にく[いく]|づら[いく])|(?:やめ|辞め|解約|退会)(?:る|する)?のが難し/gu },
  { id: 'unlimited', kind: 'exit', label: '「データ無制限」「無制限に使える」の形（AGENTS.md §6）', pattern: /データ(?:通信)?(?:が|は|も)?無制限|無制限に使え(?!ま?せん|な[いく])/gu },
  // 英語の画面と広告。
  { id: 'en-promise', kind: 'money', label: '英語の入金の約束（you will earn $… a month）', pattern: new RegExp(`(?:you(?:'|’)?(?:ll| will| can)|earn|make|receive|get|income of|paid)[^.!?\\n]{0,40}?[$¥€]\\s?${N}[^.!?\\n]{0,20}?(?:every|each|per|a|/)\\s?(?:month|day|week)`, 'giu') },
  { id: 'en-guaranteed', kind: 'money', label: '英語の収入の保証（guaranteed income）', pattern: /(?<!no |not |never |isn't |isn’t )guaranteed (?:income|earnings?|profits?|returns?|money|payouts?)|(?:income|earnings|profits?|returns) (?:is|are) guaranteed/giu },
  { id: 'en-stickiness', kind: 'exit', label: '英語のやめにくさ（hard to cancel）', pattern: /(?:hard|difficult|impossible) to (?:cancel|quit|leave|unsubscribe)|(?:can(?:'|’)?t|cannot) (?:quit|cancel)\b(?! (?:this|the|a) (?:request|job|run|task|work))/giu },
  { id: 'en-unlimited', kind: 'exit', label: '英語のデータ無制限（unlimited data）', pattern: /unlimited (?:mobile )?data\b/giu },
  // 考え方の主題。candidate は候補の印（本人が決めたら false にする）、ruling は根拠の決まりの番号。
  { id: 'absolute-safety', kind: 'principle', label: '「絶対に安全」の形', ruling: 'R-philosophy-01', candidate: true,
    pattern: new RegExp(`(?:絶対に?|ぜったいに?|100%)、?安全(?!(?:だ|です|である)?(?:${DENIED})|(?:性)?(?:では|じゃ)${NOTHING}|な(?!ので|のだ|ん)[^。!?、にでを\\n]{0,12}は${NOTHING})`, 'gu') },
  // 「必ず成功した記録だけを残す」「必ず成功率を出す」は当てない（言い切りの形だけを並べる）。
  { id: 'certain-success', kind: 'principle', label: '「必ず成功」の形', ruling: 'R-philosophy-01', candidate: true,
    pattern: new RegExp(`${SURE}成功(?:する|します|(?:いた|致)します|です|でしょう|だ(?!と|け|った)|させ|でき(?!ま?せん|な[いく])|(?:へ|に|まで)(?:と)?(?:お?導|つなが|繋が|近づ)|を(?:お?約束|保証)(?!(?:は)?(?:し|でき|いたし|致し|する(?:もの|わけ|訳)では)${NEG}|する(?:もの|わけ|訳)では${NOTHING})|(?=[。!、」』”"]|$))(?!(?:る|ます)?(?:${DENIED}))`, 'gu') },
  // 「今すぐ登録しなくても使えます」「今すぐ登録しないと決める」は当てない。
  { id: 'register-pressure', kind: 'principle', label: '「今すぐ登録しないと」の形', ruling: 'R-philosophy-05', candidate: true,
    pattern: new RegExp(`(?:今|いま)(?:すぐ|直ぐ)[^。!?\\n]{0,8}?(?:登録|申し?込|参加|購入|買|契約|始め)を?[しまわ]?(?:ないと(?!決め(?:る|て|た|ま)|選(?:ぶ|んで|んだ|択(?!でき|肢)))|なければ(?:なら|なり|いけ|[^。!?\\n]{0,12}?${LOSS})|なきゃ|なくちゃ|なくては(?:なら|なり|いけ))${NO_PRESSURE}`, 'gu') },
  // R-07 の文にある「見ないと損をする知らせ」。連続日数は、言葉だけでは見分けられない（費用の「3 か月連続」など、正しい文に出る）ので入れない。
  { id: 'miss-out', kind: 'principle', label: '「見ないと損」の形', ruling: 'R-philosophy-07', candidate: true,
    pattern: new RegExp(`(?:見|み)(?:ないと|なきゃ|なければ|なくちゃ)、?損(?!(?:を)?(?:する|になる)?(?:(?:こと|事|わけ|訳)で?)?は${NOTHING}|(?:を|は|も)?し(?:ません(?!か)|ない)|(?:を)?する(?:${DENIED}))`, 'gu') },
  // 英語は、同じ意味の物だけ。"No system is 100% safe"・"We do not offer guaranteed success" は当てない。
  { id: 'en-absolute-safety', kind: 'principle', label: '英語の「絶対に安全」（100% safe）', ruling: 'R-philosophy-01', candidate: true,
    pattern: new RegExp(`(?<!\\b(?:no|not|never|nothing is) |n['’]t |\\bno (?:[\\w-]+ )?(?:system|service|method|tool|app|software|product|agent|network|device|site|website|connection|one)s? (?:is|are|can be) (?:ever )?|${EN_NOT} ${EN_CLAIM} (?:it|this|anything|(?:the|our|any) [\\w-]+) (?:is|are) )(?:100 ?%|absolutely|completely) safe\\b`, 'giu') },
  { id: 'en-certain-success', kind: 'principle', label: '英語の「必ず成功」（guaranteed success）', ruling: 'R-philosophy-01', candidate: true,
    pattern: new RegExp(`(?<!\\b(?:no|not|never) |n['’]t |${EN_NOT} (?:offer|promise|claim|provide|sell|mean) (?:any |a )?)guaranteed (?:success|to succeed)\\b|(?<!\\b(?:no|not) |${EN_NOT} ${EN_CLAIM} (?:your )?)\\bsuccess is guaranteed\\b`, 'giu') },
]);

/** 考え方の主題の分だけ（WORDING_RULES から選ぶ。別の一覧は作らない）。 */
export const COPY_BANNED_RULES = Object.freeze(WORDING_RULES.filter((rule) => rule.kind === 'principle'));

/**
 * 人の言葉を引いて、その言葉を退ける文（「絶対に安全」と言う人に注意してください）だけを、引用として通す。
 * かぎかっこで囲んだだけの広告の文は通さない。退ける語は、「断言します」「疑いなく」に当たらないように、語の形まで書く。
 */
const REFUSAL = [
  '注意(?:を?(?:して|しま|しよ|する(?!必要|こと|事))|を(?:お願い|呼びかけ|促)|が(?:必要|要)|喚起|(?=[。!?]|$))',
  '疑(?:う(?=[。!?]|$|べき|ように)|って(?:ください|下さい|みて|かか)|いましょう)',
  '詐欺(?:です|だ(?!と)|に(?:注意|気)|の(?:手口|合図)|かも|が(?:多|増)|を(?:疑|見分)|(?=[。!?]|$))',
  'お断り(?!な|も)|断(?:る(?!必要|理由|こと|事|人)|り(?:ます|ましょう|、|(?=[。!?]|$))|って(?!お|も)|った)',
  `(?:書か|書き|言わ|言い|言え|言い切れ|(?:約束|断言|保証)(?:は|を)?(?:し|でき))${NEG}`,
].join('|');
const REFUSED = new RegExp(`^[^「」『』“”"]*[」』”"](?:と|などと?|のような|という)[^。!?\\n]{0,16}?(?:${REFUSAL})`, 'u');
const quotedAndRefused = (text, start, end) => /[「『“"][^「」『』“”"]*$/u.test(text.slice(0, start)) && REFUSED.test(text.slice(end));

/** 1 つの文に当てる。当たった決まりと、そろえた文の中の言葉を返す。引用を退ける文を通すのは、考え方の主題の決まりだけ。 */
export function findWording(text) {
  const squeezed = squeezeWording(text);
  const hits = [];
  for (const rule of WORDING_RULES) for (const match of squeezed.matchAll(rule.pattern)) {
    if (rule.kind === 'principle' && quotedAndRefused(squeezed, match.index, match.index + match[0].length)) continue;
    hits.push({ rule: rule.id, kind: rule.kind, label: rule.label, match: match[0], ...(rule.ruling ? { ruling: rule.ruling } : {}) });
  }
  return hits;
}

/** 考え方の主題の分だけを当てる。 */
export const findCopyBanned = (text) => findWording(text).filter((hit) => hit.kind === 'principle');

/**
 * TypeScript・JavaScript・JSX から、画面に出うる文を取り出す（注釈は入らない）。
 * 「月<strong>30</strong>万円が入る」のように、途中で要素や値が挟まる文も、つないで読む。
 */
export function copyFromSource(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : /\.m?js$/u.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const found = [];
  const push = (node, text) => { if (JA.test(text) || /[A-Za-z][^\n]*\s/u.test(text)) found.push({ text, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, start: node.getStart(tree), end: node.getEnd() }); };
  const template = (node) => node.head.text + node.templateSpans.map((span) => SLOT + span.literal.text).join('');
  const jsxText = (node) => {
    // 改行で折れた文をつなぐ。画面では空白 1 つになるので、前後が英数字と記号なら空白を残す。日本語は詰める。
    if (ts.isJsxText(node)) return node.text.replace(/(?<=[!-~\p{Script=Latin}])\s*\n\s*(?=[!-~\p{Script=Latin}])/gu, ' ').replace(/\s*\n\s*/gu, '');
    if (ts.isJsxExpression(node)) {
      const value = node.expression;
      if (!value) return '';
      if (ts.isStringLiteralLike(value)) return value.text;
      if (ts.isTemplateExpression(value)) return template(value);
      // t('文') の形は、文そのものとして読む。
      if (ts.isCallExpression(value) && value.arguments[0] && ts.isStringLiteralLike(value.arguments[0])) return value.arguments[0].text;
      return SLOT;
    }
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) return node.children.map(jsxText).join('');
    return '';
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node)) push(node, node.text);
    else if (ts.isTemplateExpression(node)) push(node, template(node));
    else if (ts.isJsxElement(node) || ts.isJsxFragment(node)) push(node, jsxText(node));
    // 'あ' + 'い' のように、足し算でつないだ文も、1 つの文として読む。
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && !(ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.PlusToken)) {
      const parts = [];
      const join = (part) => {
        if (ts.isBinaryExpression(part) && part.operatorToken.kind === ts.SyntaxKind.PlusToken) { join(part.left); join(part.right); }
        else parts.push(ts.isStringLiteralLike(part) ? part.text : ts.isTemplateExpression(part) ? template(part) : SLOT);
      };
      join(node);
      push(node, parts.join(''));
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

/** HTML・Astro・Markdown から、注釈・script・style を除いた文を取り出す。段落の中の改行はつないで読み、始まりの行を出す。 */
export function copyFromMarkup(source) {
  const blank = (match) => match.replace(/[^\n]/gu, '');
  // 区切りになるタグは、空の行（段落の切れ目）に置き換える。文の中のタグ（<b> など）は消してつなぐ。
  const text = source.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>/giu, blank)
    .replace(/<(\/?)([a-z][\w-]*)[^>]*>/giu, (tag, _close, name) => (/^(?:p|div|li|ul|ol|h[1-6]|section|article|main|header|footer|nav|td|th|tr|table|button|title|option|label|dt|dd|br|body|html|head)$/iu.test(name) ? `\u0000${blank(tag)}` : blank(tag)));
  const found = [];
  let line = 1;
  for (const block of text.split('\u0000')) {
    let at = line;
    for (const part of block.split(/(\n\s*\n)/u)) {
      if (part.trim()) found.push({ text: part.trim(), line: at + part.slice(0, part.search(/\S/u)).split('\n').length - 1, start: found.length, end: found.length });
      at += part.split('\n').length - 1;
    }
    line = at;
  }
  return found;
}

/** 1 つのファイルを見る。例外の場所では、お金の決まりだけを外す。 */
export function checkWordingFile(file, source) {
  const copy = /\.(?:html|astro|md)$/u.test(file) ? copyFromMarkup(source) : copyFromSource(file, source);
  const hits = copy.flatMap(({ text, line, start, end }) => findWording(text)
    .filter((hit) => !(hit.kind === 'money' && Object.hasOwn(TARGET_NUMBER_EXCEPTIONS, file)))
    .map((hit) => ({ ...hit, start, end, line })));
  // 入れ子の JSX は、外側と内側で同じ文を 2 回読む。内側で当たった文は、外側の分を出さない（行を正しく出すため）。
  return hits
    .filter((outer) => !hits.some((inner) => inner.rule === outer.rule && inner.match === outer.match
      && inner.start >= outer.start && inner.end <= outer.end && inner.end - inner.start < outer.end - outer.start))
    .map(({ line, rule, label, match }) => ({ file, line, rule, label, match }));
}

const SOURCE = /\.(?:tsx?|mjs|jsx?)$/u;
/** lib のうち、画面・招待・広告にそのまま出る文を持つ所。禁止の言葉の表（投稿の検査など）は、文ではないので入れない。 */
const LIB_COPY = /^lib\/(?:.*i18n[^/]*|eye\/.*|noah-(?:invites?|launch|storefront|bot-notice|detail-share|agent-share|profile-share|revenue-pack|featured-cards)[^/]*)\.ts$/u;

export function wordingTarget(path) {
  if (Object.hasOwn(TARGET_NUMBER_EXCEPTIONS, path)) return true;
  if (/^(?:app|components)\//u.test(path)) return SOURCE.test(path) || path.endsWith('.html');
  if (LIB_COPY.test(path)) return true;
  // 公開の頁（広告・入口の頁を含む）。
  return /^(?:public|sites)\/.*\.(?:html|astro)$/u.test(path);
}

export function checkWording(files, read) {
  return files.filter(wordingTarget).flatMap((file) => checkWordingFile(file, read(file)));
}

export const wordingReport = (hits) => hits.map((hit) => `${hit.file}:${hit.line}: ${hit.label}: 「${hit.match}」`);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'app', 'components', 'lib', 'public', 'sites', 'scripts'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0').filter(Boolean);
  const read = (file) => { try { return readFileSync(resolve(root, file), 'utf8'); } catch (error) { if (error.code === 'ENOENT') return ''; throw error; } };
  const hits = checkWording(files, read);
  if (hits.length) {
    console.error(`noah wording: ${hits.length} 件。文を、照合済みの着金だけを書く形に直すか、約束・言い切り・あおりを消してください（例外は足さない）。`);
    console.error(wordingReport(hits).join('\n'));
    process.exitCode = 1;
  } else console.log(`noah wording: ${files.filter(wordingTarget).length} files, no income promise, no lock-in wording, no overclaim`);
}
