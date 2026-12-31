import type { ActivityCue, SupportSignal } from './eve-support-activity.ts';

export type SupportIdea = {
  id: string;
  category: 'film' | 'business' | 'study' | 'housing';
  headline: string;
  summary: string;
  timing: string;
  cost: string;
  next: string;
  official: string;
  url: string;
  items: string[];
  sources: SupportSignal[];
  notify: boolean;
};

export const SUPPORT_CHECKED_ON = '2027-01-01';

type DatedSupportCall = {
  visibleFrom: string;
  calendarFrom: string;
  deadline: string;
  timeZone: string;
  zoneLabel: string;
  official: readonly [ja: string, en: string];
  url: string;
};

const datedSupportCalls = new Map<string, DatedSupportCall>([
  [
    'arts-tokyo-2026-3',
    {
      visibleFrom: '2027-01-01T00:00:00+09:00',
      calendarFrom: '2027-01-01T00:00:00+09:00',
      deadline: '2027-01-21T18:00:00+09:00',
      timeZone: 'Asia/Tokyo',
      zoneLabel: 'JST',
      official: [
        'アーツカウンシル東京 スタートアップ助成',
        'Arts Council Tokyo · Startup Grant',
      ],
      url: 'https://www.artscouncil-tokyo.jp/grants/startup-grant-program/30797/',
    },
  ],
  [
    'ignite-2027',
    {
      visibleFrom: '2026-11-12T00:00:00-08:00',
      calendarFrom: '2027-01-01T00:00:00+09:00',
      deadline: '2027-02-11T11:00:00-08:00',
      timeZone: 'America/Los_Angeles',
      zoneLabel: 'PST',
      official: [
        'Sundance Ignite × Adobe Fellowship',
        'Sundance Ignite × Adobe Fellowship',
      ],
      url: 'https://collab.sundance.org/catalog/2027-Sundance-Institute-Ignite-x-Adobe-Fellowship',
    },
  ],
  [
    'chicken-egg-2027',
    {
      visibleFrom: '2027-01-01T00:00:00+09:00',
      // The published opening date is Jan 5, without an exact opening time.
      calendarFrom: '2027-01-06T00:00:00-05:00',
      deadline: '2027-02-09T23:59:00-05:00',
      timeZone: 'America/New_York',
      zoneLabel: 'EST',
      official: ['Chicken & Egg Films R&D', 'Chicken & Egg Films R&D'],
      url: 'https://chickeneggfilms.com/programs/research-and-development-grant',
    },
  ],
]);

export function activeSupportCall(id: string, now: number) {
  const call = datedSupportCalls.get(id);
  if (
    call &&
    Date.parse(call.calendarFrom) <= now &&
    now < Date.parse(call.deadline)
  )
    return call;
}

export function supportDeadlineLabel(call: DatedSupportCall, ja: boolean) {
  const date = new Date(call.deadline);
  const localDate = new Intl.DateTimeFormat(ja ? 'ja-JP' : 'en-US', {
    timeZone: call.timeZone,
    year: 'numeric',
    month: ja ? 'long' : 'short',
    day: 'numeric',
  }).format(date);
  const localTime = new Intl.DateTimeFormat(ja ? 'ja-JP' : 'en-US', {
    timeZone: call.timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: ja ? 'h23' : 'h12',
  }).format(date);
  return `${localDate} ${localTime} ${call.zoneLabel}`;
}

function has(signal: SupportSignal, cue: ActivityCue) {
  return signal.cues.includes(cue);
}

// Branch on the work itself. Language, the owner's name and device location are not eligibility evidence.
export function supportIdeas(
  signals: SupportSignal[],
  locale: string,
  now: number,
): SupportIdea[] {
  const say = (ja: string, en: string) => (locale === 'ja' ? ja : en);
  const ideas: SupportIdea[] = [];
  const movies = signals.filter((s) => has(s, 'film'));
  const tokyo = movies.filter(
    (s) => has(s, 'tokyo') && has(s, 'public') && s.moment !== 'past',
  );
  const completed = movies.filter(
    (s) => has(s, 'finished') && !has(s, 'feature') && !has(s, 'over15'),
  );
  const shorts = completed.filter((s) => has(s, 'short'));
  const samples = shorts.length ? shorts : completed;
  const plans = movies.filter((s) => s.moment === 'plan' || has(s, 'ongoing'));
  const paid = signals.filter((s) => has(s, 'commission') || has(s, 'startup'));
  const education = signals.filter((s) => has(s, 'study'));
  const visibleCall = (id: string) => {
    const call = datedSupportCalls.get(id);
    if (
      call &&
      Date.parse(call.visibleFrom) <= now &&
      now < Date.parse(call.deadline)
    )
      return call;
  };

  const tokyoCall = visibleCall('arts-tokyo-2026-3');
  if (tokyo.length && tokyoCall) {
    ideas.push({
      id: 'arts-tokyo-2026-3',
      category: 'film',
      headline: say(
        '東京での上映に、最大30万円',
        'Up to ¥300,000 for a Tokyo screening',
      ),
      summary: say(
        '上映会の企画があるので、個人で申し込める助成を見つけました。都内在住で、一般に公開する活動が対象です。',
        'An emerging artist planning a public screening in Tokyo may be able to apply as an individual.',
      ),
      timing: supportDeadlineLabel(tokyoCall, locale === 'ja'),
      cost: say(
        '個人は活動後の報告・確定を経て入金。費用は先に立て替えます。',
        'Individuals pay first and receive funds after reporting and final approval.',
      ),
      next: say(
        '上映日と会場が決まれば、対象期間と照合できます。',
        'The venue and screening date will help confirm the project window.',
      ),
      official: say(...tokyoCall.official),
      url: tokyoCall.url,
      items: [
        say(
          '都内在住で、新進の芸術家等の活動実績要件に合うか確認',
          'Confirm Tokyo residency and the emerging-artist criteria',
        ),
        say(
          '2027年5月1日〜2028年4月30日の都内での一般公開を確認',
          'Confirm a public event in Tokyo from May 1, 2027 to April 30, 2028',
        ),
        say(
          '上映計画と対象経費の見積もりを揃える。撮影費だけで申請できるかは要確認',
          'Prepare a screening plan and eligible cost estimates. Verify standalone production costs',
        ),
        ...(now < Date.parse('2027-01-04T10:00:00+09:00')
          ? [
              say(
                '申請サイトは1月4日9時59分まで保守予定。再開後に提出',
                'Portal maintenance through Jan 4, 9:59 am JST. Confirm reopening before submission',
              ),
            ]
          : []),
      ],
      sources: tokyo,
      notify: true,
    });
  }
  const igniteCall = visibleCall('ignite-2027');
  if (samples.length && igniteCall) {
    ideas.push({
      id: 'ignite-2027',
      category: 'film',
      headline: !shorts.length
        ? say(
            '完成した映画が15分以内なら、次の作品の支援に',
            'Could your film qualify for an emerging director fellowship?',
          )
        : say(
            '完成した短編を、次の作品の資金に',
            'Your completed short could open a $5,000 fellowship',
          ),
      summary: !shorts.length
        ? say(
            '完成した作品の長さはまだ分かりません。1〜15分の短編と進行中の新作があれば、18〜25歳の監督向けの5,000ドルの制作支援を検討できます。',
            'The running time is unknown. Directors aged 18–25 can pair a completed 1–15 minute short with an active project for a $5,000 fellowship.',
          )
        : say(
            '18〜25歳の監督向けに、5,000ドルの制作支援があります。完成した短編と進行中の企画を一緒に提出できます。',
            'Pair your finished film with a new project for a Sundance fellowship.',
          ),
      timing: supportDeadlineLabel(igniteCall, locale === 'ja'),
      cost: say(
        '選考制の育成支援。応募料と振込日は公式窓口で確認。',
        'Competitive artist support. Confirm any fee and payment schedule directly.',
      ),
      next: say(
        '監督本人が締切日に18〜25歳なら、完成日と上映時間を確認してください。',
        'If you directed the short and will be 18–25 at the deadline, check its date and running time.',
      ),
      official: say(...igniteCall.official),
      url: igniteCall.url,
      items: [
        say(
          '応募者は監督本人。2027年2月11日時点で18〜25歳',
          'Director aged 18–25 on February 11, 2027',
        ),
        say(
          '過去12か月に完成した1〜15分の短編。クレジットも時間に含む',
          'A 1–15 minute short completed within the last 12 months, including credits',
        ),
        say(
          '進行中の次作の企画資料、必要な英語字幕と渡航条件を確認',
          'Prepare materials for an active project. Check subtitles and travel requirements',
        ),
      ],
      sources: [...new Set([samples[0], ...plans, ...samples])],
      notify: shorts.length > 0 && plans.length > 0,
    });
  }
  const documentaries = plans.filter((s) => has(s, 'doc') && !has(s, 'short'));
  const chickenEggCall = visibleCall('chicken-egg-2027');
  if (documentaries.length && chickenEggCall) {
    ideas.push({
      id: 'chicken-egg-2027',
      category: 'film',
      headline: say(
        '長編ドキュメンタリーの企画に、最大2万ドル',
        'Up to $20,000 for a feature documentary',
      ),
      summary: say(
        '女性・ジェンダーエクスパンシブの監督を対象に、調査費1万ドルまたは開発費2万ドルを支援します。',
        'Women and gender-expansive directors can seek $10,000 for research or $20,000 for development.',
      ),
      timing:
        say('1月5日から · ', 'Opens Jan 5 · ') +
        supportDeadlineLabel(chickenEggCall, locale === 'ja'),
      cost: say(
        '応募料35ドル。経済的事情がある場合は免除枠あり。',
        '$35 entry fee. Limited hardship waivers available.',
      ),
      next: say(
        '過去に監督した長編の完成・初上映条件を先に確認。',
        'Check the completion and premiere rules for your previous work.',
      ),
      official: say(...chickenEggCall.official),
      url: chickenEggCall.url,
      items: [
        say(
          '監督の応募条件と48分以上の独立系記録映画の監督実績を確認',
          'Check director criteria and a prior independent documentary credit of 48+ minutes',
        ),
        say(
          '新作も48分以上の独立系記録映画。研究・開発段階が対象',
          'The new project must be an independent feature documentary of 48+ minutes in research or development',
        ),
        say(
          '英語資料と、採択後12週間以内に必要な米国の財政スポンサー等を確認',
          'Check English materials and fiscal sponsorship within 12 weeks of selection',
        ),
      ],
      sources: documentaries,
      // The opening hour and the director's prior credits have not been established.
      notify: false,
    });
  }
  const tokyoBusiness = paid.filter((s) => has(s, 'tokyo'));
  const unlocated = paid.filter(
    (s) => !has(s, 'jp') && !has(s, 'tokyo') && !has(s, 'us'),
  );
  const elsewhere = paid.filter((s) => has(s, 'jp') && !has(s, 'tokyo'));
  if (elsewhere.length) {
    ideas.push({
      id: 'jp-founder-advice',
      category: 'business',
      headline: say(
        '今の仕事から、創業の相談へ',
        'Explore starting a business with your current work',
      ),
      summary: say(
        '今の受注や見積もりは事業計画を作る材料になります。開業前の相談先と、創業時に使える融資を確認できます。',
        'Your client work can help you outline a plan. Japan Finance Corporation offers guidance and financing for founders.',
      ),
      timing: say('発注や契約の前に確認', 'Check before ordering or signing'),
      cost: say(
        '融資には返済と利息が必要です。',
        'Loans require repayment and interest.',
      ),
      next: say(
        '今の売上と必要経費を整理し、借入が本当に必要か確認。',
        'Review sales and expenses before deciding whether to borrow.',
      ),
      official: say('日本政策金融公庫', 'Japan Finance Corporation'),
      url: 'https://www.jfc.go.jp/n/finance/search/01_sinkikaigyou_m.html',
      items: [
        say(
          '手元の請求書と見積もりを整理',
          'Review invoices and cost estimates',
        ),
        say('返済額と支払い時期を確認', 'Confirm repayment amount and dates'),
      ],
      sources: elsewhere,
      notify: false,
    });
  }
  if (tokyoBusiness.length || unlocated.length) {
    ideas.push({
      id: 'tokyo-founder-preparation',
      category: 'business',
      headline: say(
        '今の仕事を、創業の準備に',
        'Your client work can inform a business plan',
      ),
      summary: say(
        'たとえば東京で事業にする場合、会社を作る前の個人も対象になった助成があります。今の仕事の見積もりを事業計画に活かせます。',
        'Tokyo previously accepted individuals planning a business, before incorporation. The last round is closed.',
      ),
      timing: say(
        '前回は受付終了 · 次回未定',
        'Previous round closed · Next dates unconfirmed',
      ),
      cost: say(
        '前回は対象経費の3分の2以内、100万〜400万円の後払い。立替と自己負担が必要です。',
        'The last cycle reimbursed up to two thirds, ¥1M–¥4M. You would need upfront funds and your share of costs.',
      ),
      next: say(
        '指定の創業支援を利用する条件があります。まず相談の対象になるか確認できます。',
        'Check the approved advisory program before changing your business structure.',
      ),
      official: say(
        'TOKYO創業ステーション 創業助成事業',
        'TOKYO StartUp Station',
      ),
      url: 'https://startup-station.jp/m2/services/sogyokassei/',
      items: [
        say(
          '今の取引と今後の売上見込みを事業計画の材料にする',
          'Use your existing work and projected sales to outline a business',
        ),
        say(
          '指定の創業支援を確認。計画相談には約3か月かかる場合あり',
          'Check approved support programs. Planning consultations can take about three months',
        ),
        say(
          '次回要項で対象期間と発注前の条件を確認。申請だけを目的に法人化しない',
          'Check order dates and business form in the next call before spending or incorporating',
        ),
      ],
      sources: tokyoBusiness.length ? tokyoBusiness : unlocated,
      notify: false,
    });
  }
  const usBusiness = paid.filter((s) => has(s, 'us'));
  if (usBusiness.length || unlocated.length) {
    ideas.push({
      id: 'amber-grant',
      category: 'business',
      headline: say(
        '米国・カナダで、開業前から検討できる助成',
        'A $15,000 grant to explore before launch',
      ),
      summary: say(
        '米国・カナダの女性経営者向けの民間助成です。売上がまだない事業も検討できます。',
        'Women-owned businesses in the US or Canada can apply even before their first sale.',
      ),
      timing: say(
        '毎月末締切 · 当月分は公式で確認',
        'Monthly deadline · Verify the current round',
      ),
      cost: say(
        '応募料15ドル。支払いが難しい場合は応募前に免除を相談。',
        '$15 fee. Request a hardship waiver before applying.',
      ),
      next: say(
        '申請者の年齢と事業の所有条件を確認。',
        'Check age and ownership requirements.',
      ),
      official: 'WomensNet · Amber Grant',
      url: 'https://ambergrantsforwomen.com/grant-rules/',
      items: [
        say(
          '18歳以上の女性で、事業の50%以上を女性が所有',
          'Women applicants aged 18+, with at least 50% women ownership',
        ),
        say(
          '事業の拠点と資金の使い道を確認',
          'Verify the business location and proposed use of funds',
        ),
      ],
      sources: usBusiness.length ? usBusiness : unlocated,
      notify: false,
    });
  }
  const mit = education.filter((s) => has(s, 'mit'));
  if (mit.length) {
    ideas.push({
      id: 'mit-first-year-fee',
      category: 'study',
      headline: say(
        'MITの出願料、支払う前に免除を申請できます',
        'MIT offers an application fee waiver',
      ),
      summary: say(
        '学部の新入生向け出願では、費用が負担になる場合、留学生も出願フォーム内で免除を申請できます。',
        'International and US first-year applicants can request a waiver within the application if the fee would cause hardship.',
      ),
      timing: say(
        '学部の初年度出願時 · 支払い前',
        'First-year application · Before payment',
      ),
      cost: say(
        '出願料の免除です。大学院は別の手続きです。',
        'This is a fee waiver. Graduate applications use a separate process.',
      ),
      next: say(
        '学部出願フォームで免除の項目を確認。',
        'Locate the waiver section in the undergraduate application.',
      ),
      official: 'MIT Admissions · Application fee waiver',
      url: 'https://mitadmissions.org/help/faq/application-fee-fee-waiver/',
      items: [
        say(
          '学部新入生向けの出願か確認',
          'Confirm you are applying as a first-year undergraduate',
        ),
        say(
          '出願料を支払う前にフォームで免除を選択',
          'Request a waiver within the application before paying',
        ),
      ],
      sources: mit,
      notify: false,
    });
  } else if (education.length) {
    const us = education.some((s) => has(s, 'us'));
    ideas.push({
      id: us ? 'education-us' : 'education-jp',
      category: 'study',
      headline: us
        ? say(
            '米国で進学する前に、費用の支援を確認',
            'Explore US support before enrolling',
          )
        : say(
            '日本の進学費用に、給付奨学金と減免を',
            'Scholarships and tuition support in Japan',
          ),
      summary: us
        ? say(
            '連邦の支援制度の窓口を確認できます。出願料免除は学校ごとに別途確認します。',
            'Review federal assistance programs. Check fee waivers directly with the school.',
          )
        : say(
            '日本の対象校では、授業料・入学金の減免と返済不要の奨学金を組み合わせられる場合があります。',
            'Eligible institutions in Japan may offer fee reductions alongside a non-repayable grant.',
          ),
      timing: say('学校・募集回ごとに確認', 'Varies by school and cycle'),
      cost: say(
        '対象校や家計などの条件で支援額が変わります。',
        'Resource only. Waiver amounts vary.',
      ),
      next: say(
        '学校の奨学金窓口で申請時期を確認。',
        'Check application dates with your school.',
      ),
      official: us
        ? 'USA.gov · Benefit Finder'
        : say('日本学生支援機構 · 給付奨学金', 'JASSO · Grant scholarships'),
      url: us
        ? 'https://www.usa.gov/benefit-finder'
        : 'https://www.jasso.go.jp/shogakukin/about/kyufu/index.html',
      items: [
        say(
          '合格証が必要な時点と推薦状の期限を確認',
          'Check when proof of admission and recommendations are due',
        ),
        say(
          '学校の窓口で免除の手順を確認',
          'Confirm the waiver process with the school',
        ),
      ],
      sources: education,
      notify: false,
    });
  }
  // Financial hardship is never inferred from a job title, rent amount or a regular grocery list.
  const housing = signals.filter(
    (s) => has(s, 'housing') && (has(s, 'jp') || has(s, 'tokyo')),
  );
  if (housing.length) {
    ideas.push({
      id: 'jp-housing',
      category: 'housing',
      headline: say(
        '家賃の支払いに、住居確保給付金',
        'Help with rent in Japan',
      ),
      summary: say(
        '離職や収入の大幅な減少などで家賃に困った時、地域の上限まで家賃相当額を支援する制度があります。',
        'After a job loss or substantial income reduction, local support may cover rent up to a regional cap.',
      ),
      timing: say(
        '原則3か月 · 条件により最長9か月',
        'Usually 3 months, up to 9 subject to renewal',
      ),
      cost: say(
        '自治体から貸主などに支払われます。',
        'The municipality generally pays the landlord directly.',
      ),
      next: say(
        '地域の自立相談支援機関を確認。',
        'Locate the consultation office for your municipality.',
      ),
      official: say(
        '厚生労働省 · 住居確保給付金',
        'MHLW · Housing Security Benefit',
      ),
      url: 'https://corona-support.mhlw.go.jp/jukyokakuhokufukin/index.html',
      items: [
        say(
          '世帯の収入と資産の要件を窓口で確認',
          'Check household income and asset requirements locally',
        ),
        say(
          '求職活動や自営業の事業再建に関する条件を確認',
          'Check job search or business recovery requirements',
        ),
      ],
      sources: housing,
      notify: false,
    });
  }
  const food = signals.filter((s) => has(s, 'food') && has(s, 'us'));
  if (food.length) {
    ideas.push({
      id: 'us-snap',
      category: 'housing',
      headline: say(
        '米国での食費に、SNAPの支援',
        'Food assistance through SNAP',
      ),
      summary: say(
        '食料品の購入費を支える制度です。住んでいる州の窓口で申請できます。',
        'SNAP can help with groceries. Apply through the state where you live.',
      ),
      timing: say('州の窓口で確認', 'Check your state agency'),
      cost: say(
        '食品の購入に使える給付です。',
        'Benefits are for eligible food purchases.',
      ),
      next: say(
        '州の申請窓口で世帯要件を確認。',
        'Check household rules with the state SNAP office.',
      ),
      official: 'USA.gov · SNAP',
      url: 'https://www.usa.gov/food-stamps',
      items: [
        say(
          '世帯の収入と資産要件を確認',
          'Confirm household income and resource rules',
        ),
        say(
          '学生・非市民は追加条件を確認',
          'Check additional rules for students and noncitizens',
        ),
      ],
      sources: food,
      notify: false,
    });
  }
  return ideas.sort((a, b) => Number(b.notify) - Number(a.notify));
}
