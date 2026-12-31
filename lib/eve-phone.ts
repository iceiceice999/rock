// 携帯の中のエヴァ。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルが答えるのは、文ごとの札だけ。設計書の文は、全部ここで組み立てる。
export const PHONE_WORKS = ['search', 'code', 'write', 'chores', 'image'] as const;
export type PhoneWork = (typeof PHONE_WORKS)[number];
export type PhoneLabel = 'rule' | 'no' | PhoneWork[];
export type PhoneAgent = { role: string; goal: string; needs: 'request' | 'previous' | 'all'; expect: string; keyword: ''; quote: false; work: PhoneWork };
type Lang = 'ja' | 'en' | 'zh';

export const PHONE_SYSTEM = 'Label each line of the request. Work to do: a list of search, code, write, chores, image. A condition: "rule". Something not to do: "no". Do not do the work.';
const MAX_LINES = 20;

/** 依頼を1行にそろえる。制御文字は空白にする。 */
export const phoneRequest = (raw: string) => raw.replace(/[\p{Cc}\s]+/gu, ' ').trim();

/** 依頼を文に区切る。文字は1つも捨てない。21文目からは、最後の1つにまとめる。 */
export function phoneLines(raw: string): string[] {
  const lines = phoneRequest(raw).split(/(?<=[。！？!?；;])|(?<=\.)(?=\s)/u).map(s => s.trim()).filter(Boolean);
  return lines.length <= MAX_LINES ? lines : [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')];
}

/** モデルへ渡す文。学習の時と1文字も変えない。 */
export function phonePrompt(raw: string): string {
  const user = phoneLines(raw).map((line, i) => `${i + 1}. ${line}`).join('\n').replace(/<\|/gu, '< |');
  return `<|im_start|>system\n${PHONE_SYSTEM}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}

/** 札の形。文の数と同じ数の札しか書けない（GBNF）。 */
export function phoneGrammar(raw: string): string {
  const count = phoneLines(raw).length;
  if (!count) throw Error('依頼を入れてください。');
  return [`root ::= "[" ${Array(count).fill('label').join(' "," ')} "]"`,
    'label ::= "\\"rule\\"" | "\\"no\\"" | "[" work ("," work){0,2} "]"',
    `work ::= ${PHONE_WORKS.map(work => `"\\"${work}\\""`).join(' | ')}`].join('\n');
}

export function readPhoneLabels(raw: string, answer: string): PhoneLabel[] {
  const bad = () => Error('札を読めませんでした。');
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw bad(); }
  if (!Array.isArray(value) || value.length !== phoneLines(raw).length) throw bad();
  return value.map(label => {
    if (label === 'rule' || label === 'no') return label;
    if (!Array.isArray(label) || !label.length || label.length > 3 || !label.every(w => PHONE_WORKS.includes(w))) throw bad();
    return [...new Set(label)] as PhoneWork[];
  });
}

const WORDS: Record<Lang, { role: Record<PhoneWork, string>; expect: Record<PhoneWork, string>; part: Record<PhoneWork, string>; keep: string; no: string; more: string; again: (round: number) => string }> = {
  ja: {
    role: { search: '調べる担当', code: 'コードの担当', write: '文章の担当', chores: '整理の担当', image: '絵の担当' },
    expect: { search: '調べた事に、出どころが1つずつ付いている。分からない事は「不明」と書いてある。', code: '省略のない全文と、動かし方がある。', write: '条件を全部守った文章がある。依頼に無い事実を足していない。', chores: '依頼にある物だけを使い、抜けと重複が無い。', image: '描く物・構図・雰囲気が、依頼と合っている。' },
    part: { search: '次の中の、調べる部分だけを行う。', code: '次の中の、コードを書く部分だけを行う。', write: '次の中の、文章を書く部分だけを行う。', chores: '次の中の、抜き出し・並べ替え・整える部分だけを行う。', image: '次の中の、絵の部分だけを行う。' },
    keep: '条件: ', no: '禁止: ', more: 'ほかの条件は、依頼の原文を読む。', again: round => `（${round}回目）`,
  },
  en: {
    role: { search: 'Researcher', code: 'Coder', write: 'Writer', chores: 'Organizer', image: 'Illustrator' },
    expect: { search: 'Every fact has its source. Anything not found is marked unknown.', code: 'The full program is there with nothing left out, and how to run it.', write: 'The text follows every condition and adds no facts that are not given.', chores: 'Only items from the request are used, with none missing or repeated.', image: 'The subject, composition and mood match the request.' },
    part: { search: 'Do only the research part of this: ', code: 'Do only the programming part of this: ', write: 'Do only the writing part of this: ', chores: 'Do only the picking out, sorting or tidying part of this: ', image: 'Do only the picture part of this: ' },
    keep: 'Conditions: ', no: 'Not allowed: ', more: 'Read the original request for the other conditions.', again: round => ` (round ${round})`,
  },
  zh: {
    role: { search: '查资料', code: '写代码', write: '写文章', chores: '整理', image: '画图' },
    expect: { search: '每条事实都附有出处。查不到的写明“不明”。', code: '有完整的代码和运行方法，没有省略。', write: '遵守全部条件，没有添加未给出的事实。', chores: '只使用请求里的内容，没有遗漏和重复。', image: '主题、构图和气氛符合请求。' },
    part: { search: '只做以下内容中查资料的部分。', code: '只做以下内容中写代码的部分。', write: '只做以下内容中写文章的部分。', chores: '只做以下内容中挑选、排序、整理的部分。', image: '只做以下内容中画图的部分。' },
    keep: '条件：', no: '禁止：', more: '其他条件请看原文。', again: round => `（第${round}次）`,
  },
};
// かなの無い漢字の文は、中国語だけの字か日本語だけの字で決める。どちらも無い時だけ、画面の言葉に合わせる。
const ZH_ONLY = /[这个们说请让吗么为时发对气价图经调资费买卖钱网书长问见语话认识读课业东车过还进运远邮设计该应查给帮别這們說嗎麼]/u;
const JA_ONLY = /[価図込働発経対気円売読駅楽薬桜検験営単戦実県辺変仮仏広渋焼団総続払応帰権挙丼辻峠畑栃凪]/u;
export const phoneLang = (text: string, screen?: string): Lang => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? 'ja'
  : !/\p{Script=Han}/u.test(text) ? 'en' : ZH_ONLY.test(text) ? 'zh' : JA_ONLY.test(text) || screen === 'ja' ? 'ja' : 'zh';

// 前の担当の結果がいらないと、文にはっきり書いてある言葉だけ。推し量らない。
// どれも文の中身にも出る言葉なので（「地域別に」「会社から独立して働く人」「独立游戏」）、文や節の頭に置いた時（英語は文の終わりも）だけ数える。
const ALONE: Record<Lang, RegExp> = {
  ja: /(?:^|[、，,])\s*(?:(?:また|そして|あと|それから|それと|さらに|なお|次に)[、，,]?\s*)?(?:独立して|別に)|(?:それ|これ)とは別に/u,
  en: /(?:^|[,:])\s*(?:(?:and|also|then|but|please)\s+)*(?:separately|independently)\b|(?<!sold |live |living )\b(?:separately|independently)(?=\s*[.!?]*$)/iu,
  // A comma starts a new clause above the repeated words. Consume each space only once.
  zh: /(?:^|[，,、：:])\s*(?:(?:另外|此外|同时|并且?|再|也|请)\s*)*(?:单独|独立(?!游戏|音乐|电影|董事|日|宣言|战争|运动|团|性))/u,
};
// 仕事の文の中で、読点などで分かれた、はっきりした禁止の一句。「忘れないで」「気にしないで」や、「客が来ないで」のような様子の話は数えない。
const BAN: Record<Lang, RegExp> = {
  ja: /(?:(?<!少|危|切|汚|問題|違い|しか|仕方|しょうが|もったい|忘れ|気にし|心配し|遠慮し)(?:ないで(?:ください|下さい|くれ|ね|ほしい|欲しい|おいて)|(?<!が.*)ないで)|禁止(?:です|だ)?)[。．.！!？?」』）)\s]*$/u,
  en: /^(?:(?:but|and|also|then|so|please|just)\s+)*(?:(?:don['’]t|do not|never)(?!\s+(?:mind|worry|forget|hesitate|bother|need|have to)\b)|without\s+(?!worrying|forgetting)\w+ing\b)/iu,
  zh: /^(?:(?:但是?|并且|而且|同时|另外|也|请|绝对|千万|一定|务必)\s*)*(?:不要(?![紧求忘担客])|别(?![的人处墅致具名样称忘担客])|禁止)/u,
};
const bans = (line: string, lang: Lang) => {
  const clauses = line.split(/[、，,；;]/u).map(clause => clause.trim()).filter(Boolean);
  return clauses.length > 1 ? clauses.filter(clause => BAN[lang].test(clause)) : [];
};

// 取り消す仕事を文全体で指定した場合だけ扱う。引用、対象を限定した禁止
// （「住所を書かないで」など）や「忘れないで」で別の仕事を消さない。
type Cancellation = PhoneWork | 'all' | 'last';
function cancelledWork(line: string, lang: Lang): Cancellation | undefined {
  const s = line.trim().replace(/[。.!！?？;；]+$/u, '').trim();
  if (lang === 'ja') {
    // 文頭の言い直しと、末尾の取消表現を外し、残った対象を完全一致で判定する。
    const body = s.replace(/^(?:(?:やっぱり|やはり|やっぱ|でも|いや|ごめん|訂正|今回は|もう)[、,：:\s]*)+/u, '');
    const end = /(?:取り消し(?:ます)?|取り消して|取消し?|取り下げ(?:ます|て)?|中止|キャンセル|やめて|止めて|やめる|しないで|しなくて(?:いい|大丈夫)|しない|なし|無し|不要|いらない|要らない|禁止)(?:で|です|して)?(?:ください|下さい|ほしい|ね|よ)?$/u;
    if (end.test(body)) {
      const target = body.replace(end, '').replace(/(?:だけ|を|は|も|で)$/u, '');
      const scope = target.replace(/(?:全件|全員|全部|全て|すべて)$/u, '').replace(/(?:だけ|を|は|も)$/u, '');
      const task = scope.replace(/^(?:今回の|先ほどの|さっきの|今の|これまでの|ここまでの|その)/u, '');
      if (/^(?:依頼全体|全作業|(?:全部|全て|すべて|全員|全件)(?:の?(?:仕事|作業|担当|依頼|指示))?)$/u.test(target) ||
          /^(?:依頼|作業|担当|指示|仕事|お願い)$/u.test(task) && (target !== scope || /^(?:これまでの|ここまでの)/u.test(scope))) return 'all';
      if (/^(?:それ|直前の依頼|直前の作業|最後の依頼|最後の作業|依頼|指示|お願い|の)?$/u.test(task) &&
          /(?:取り消|取消|取り下げ|中止|キャンセル|やめて|止めて)/u.test(body)) return 'last';
      const action = task.replace(/(?:の?(?:担当|作業|仕事|依頼|件)|の)$/u, '');
      if (/^(?:(?:ネット|ウェブ|Web|外部|オンライン)(?:での|で)?|追加の?)?(?:検索|調査|リサーチ|調べ物|調べる|調べること)$/iu.test(action)) return 'search';
      if (/^(?:(?:画像|イラスト|絵|図)(?:の?(?:生成|作成|制作)|を(?:描く|作る))?|描画|描く)$/u.test(action)) return 'image';
      if (/^(?:コーディング|実装|(?:コード|プログラム)(?:の?(?:作成|生成)|を書く)?)$/u.test(action)) return 'code';
      if (/^(?:執筆|作文|要約|(?:文章|下書き|記事|原稿|文)(?:の?作成|を書く)?)$/u.test(action)) return 'write';
      if (/^(?:整理|並べ替え|抽出|集計|表作成|表の作成|抜き出し|分類|整理する)$/u.test(action)) return 'chores';
    }
    const verb = body.replace(/(?:ないで|なくていい)(?:ください|ね|です)?$/u, '');
    if (verb !== body) {
      if (/^(?:(?:ネット|ウェブ|Web|外部)で)?調べ$/iu.test(verb)) return 'search';
      if (/^(?:(?:絵|イラスト|画像|図)(?:は|を)?)?描か$/u.test(verb)) return 'image';
      if (/^(?:コード|プログラム)(?:は|を)?書か$/u.test(verb)) return 'code';
      if (/^(?:(?:文章|記事|原稿|下書き)(?:は|を)?)?書か$/u.test(verb)) return 'write';
    }
  } else if (lang === 'en') {
    const body = s.toLowerCase().replace(/^(?:(?:actually|instead|on second thought|please|but|and|then)[, ]+)+/u, '');
    if (/^(?:cancel|stop|skip|drop|never mind|forget|scratch) (?:it all|everything|all(?: tasks| steps)?|the whole (?:request|plan))$/u.test(body)) return 'all';
    if (/^(?:(?:cancel|skip|drop|scratch|forget) (?:it|that|the (?:last|previous) (?:task|step))|never mind)$/u.test(body)) return 'last';
    const action = body.match(/^(?:do not|don['’]t|never|no|cancel|stop|skip|drop|omit) (?:the |any )?(.+?)\s*(?:please)?$/u)?.[1];
    if (/^(?:search(?: the (?:internet|web)| online|ing)?|research(?: it|ing)?|web search|look(?:ing)? (?:it|anything) up|(?:browse|browsing)(?: the web)?)$/u.test(action ?? '')) return 'search';
    if (/^(?:code|coding|write (?:any |the )?code|programming|implementation)$/u.test(action ?? '')) return 'code';
    if (/^(?:write|writing|draft|write (?:it|the draft|the article))$/u.test(action ?? '')) return 'write';
    if (/^(?:draw(?:ing)?(?: it)?|illustration|illustrating|image(?: generation)?|generate (?:an |the |any )?images?)$/u.test(action ?? '')) return 'image';
    if (/^(?:sort(?:ing)?|organi[sz](?:e|ing)|extract(?:ing|ion)?)$/u.test(action ?? '')) return 'chores';
  } else {
    const body = s.replace(/^(?:(?:还是|算了|改主意了|请|但是|不过)[，, ]*)+/u, '');
    if (/^(?:全部取消|取消全部|取消所有(?:任务|工作)|都不要做了)$/u.test(body)) return 'all';
    if (/^(?:取消刚才的(?:任务|请求)|取消上一步|取消这个|取消吧)$/u.test(body)) return 'last';
    const action = body.match(/^(?:别再|不要再|不要|取消|别|停止|不用|无需|禁止)(.+?)(?:了|吧)?$/u)?.[1];
    if (/^(?:上网)?(?:查|查找|搜索|查询|检索|查资料|调查|联网搜索)$/u.test(action ?? '')) return 'search';
    if (/^(?:画|画画|画图|生成图片|绘图)$/u.test(action ?? '')) return 'image';
    if (/^(?:写代码|编程|写程序)$/u.test(action ?? '')) return 'code';
    if (/^(?:写|写作|写文章|撰写|写文案)$/u.test(action ?? '')) return 'write';
    if (/^(?:整理|提取|排序|分类)$/u.test(action ?? '')) return 'chores';
  }
  return undefined;
}

/** 前の端末内設計に対する取消だけの発言。別の会話、通常相談、クラウドの設計にはつながない。 */
export function phoneCancellationUpdate(raw: string, screen?: string) {
  const lines = phoneLines(raw), lang = phoneLang(raw, screen);
  return lines.length > 0 && lines.every(line => !!cancelledWork(line, lang));
}

// 元の札と入力は訓練・評価用に保つ。担当を束ねる前に取り消しを適用し、
// 残った文だけから工程・依存関係・回数・合格条件を組み直す。
function resolveWork(lines: string[], labels: PhoneLabel[], lang: Lang) {
  const active = new Map<number, PhoneWork[]>();
  const blocked = new Set<PhoneWork>();
  const rules: string[] = [], no: string[] = [];
  let cancelled = false, conflict = false;
  labels.forEach((label, i) => {
    const line = lines[i];
    const lineLang = phoneLang(line, lang);
    const whole = cancelledWork(line, lineLang);
    const clauses = line.split(/[、，,]/u).map(c => c.trim()).filter(Boolean);
    const stops = whole ? [[line, whole] as const] : clauses.length > 1
      ? clauses.flatMap(c => { const work = cancelledWork(c, phoneLang(c, lineLang)); return work ? [[c, work] as const] : []; }) : [];
    const pending = Array.isArray(label) && !whole ? [...label] : [];
    if (label === 'no' || whole) no.push(line);
    else {
      if (label === 'rule' && !stops.length) rules.push(line);
      no.push(...new Set([...bans(line, lang), ...stops.map(([c]) => c)]));
    }
    if (pending.length) active.set(i, pending);
    for (const [, work] of stops) {
      cancelled = true;
      if (work === 'all') active.clear();
      else if (work === 'last') {
        const last = [...active.keys()].at(-1);
        if (last !== undefined) active.delete(last);
      } else {
        blocked.add(work);
        for (const [index, jobs] of active) {
          const keep = jobs.filter(w => w !== work);
          if (keep.length) active.set(index, keep);
          else active.delete(index);
        }
      }
    }
    if (active.get(i)?.some(work => blocked.has(work))) conflict = true;
  });
  return { active, rules, no, cancelled, conflict };
}

/** 札から担当を作る。担当は依頼の順。同じ仕事が続く間は1人で、別の仕事の後に戻ったら次の担当。max を超えた分は、最後の担当にまとめる。 */
export function buildPhonePlan(raw: string, labels: PhoneLabel[], screen?: string, max: number = PHONE_WORKS.length, limit = 600): { agents: PhoneAgent[]; hold?: boolean; title?: string } {
  const lines = phoneLines(raw), lang = phoneLang(raw, screen), words = WORDS[lang];
  const { active, rules, no, cancelled, conflict } = resolveWork(lines, labels, lang);
  if (conflict) return { agents: [], hold: true };
  if (!active.size && (cancelled || labels.every(label => label === 'no'))) return { agents: [] };
  // 文字数は画面の制限を含めて一度だけ計算。入り切らない禁止文は切らずに聞き返す。
  const banText = no.join(' ');
  let suffix = no.length ? ' ' + words.no + banText : '';
  if (lang === 'en' && suffix.length + 8 > limit) suffix = ' No: ' + banText;
  if (suffix.length + 2 > limit) return { agents: [], hold: true };
  type Step = { work: PhoneWork; lines: string[]; alone: boolean };
  const steps: Step[] = [];
  let before: { key: string; steps: Step[] } | undefined;
  let previousLine = -1;
  active.forEach((label, i) => {
    // 取り消した工程の前後は別の仕事として依頼された。勝手に1回にまとめない。
    const separate = cancelled && labels.slice(previousLine + 1, i).some(Array.isArray);
    previousLine = i;
    const key = label.join(), same = !separate && before?.key === key ? before.steps : undefined;
    before = { key, steps: label.map((work, at) => {
      const open = same?.[at] ?? (!separate && steps.at(-1)?.work === work ? steps.at(-1) : undefined);
      // 依頼だけでよいのは、その担当の文が全部そう書いてある時だけ。
      if (open) { open.lines.push(lines[i]); open.alone &&= ALONE[lang].test(lines[i]); return open; }
      // 同じ文の2つ目の仕事は、1つ目の結果を使う。
      const step = { work, lines: [lines[i]], alone: at === 0 && ALONE[lang].test(lines[i]) };
      steps.push(step);
      return step;
    }) };
  });
  // 仕事が1つも無い時は、文章の担当が全部を受け持つ。
  if (!steps.length) steps.push({ work: 'write', lines, alone: false });
  const rounds = new Map<PhoneWork, number>();
  const named = steps.map(step => {
    const round = (rounds.get(step.work) ?? 0) + 1;
    rounds.set(step.work, round);
    return { ...step, role: words.role[step.work] + (round > 1 ? words.again(round) : '') };
  });
  const groups = named.length > max ? [...named.slice(0, max - 1).map(step => [step]), named.slice(max - 1)] : named.map(step => [step]);
  const agents = groups.map((group, i): PhoneAgent => {
    const parts = group.map(step => words.part[step.work] + step.lines.join(' '));
    if (rules.length) parts.push(words.keep + rules.join(' '));
    const room = limit - suffix.length;
    // 禁止文が長い場合、役割名は別の欄にあるので、定型の前置きより依頼の本文を優先する。
    const text = suffix && room <= words.part[group[0].work].length + 20
      ? group.flatMap(step => step.lines).join(' ') : parts.join(' ');
    const more = limit === 600 && room >= 60 ? '… ' + words.more : '…';
    const goal = (text.length <= room ? text
      : text.slice(0, room - more.length).replace(/[\uD800-\uDBFF]$/u, '') + more) + suffix;
    return { role: group.map(step => step.role).join(' + '), goal, needs: i === 0 || group.every(step => step.alone) ? 'request' : i === 1 ? 'previous' : 'all',
      expect: [...new Set(group.map(step => words.expect[step.work]))].join(' '), keyword: '', quote: false, work: group[0].work };
  });
  return cancelled ? { agents, title: [...active.keys()].map(i => lines[i]).join(' ') } : { agents };
}

/** 人が読む設計書。画面と「コピー」で使う。 */
export function phonePlanText(raw: string, plan: { agents: PhoneAgent[] }, screen?: string): string {
  const lang = phoneLang(raw, screen);
  const head = { ja: ['依頼', '担当', '完成の条件'], en: ['Request', 'Agent', 'Done when'], zh: ['请求', '负责人', '完成条件'] }[lang];
  return [`${head[0]}: ${phoneRequest(raw)}`, ...plan.agents.flatMap((a, i) => ['', `${head[1]}${lang === 'en' ? ' ' : ''}${i + 1}: ${a.role}`, a.goal, `${head[2]}: ${a.expect}`])].join('\n');
}
