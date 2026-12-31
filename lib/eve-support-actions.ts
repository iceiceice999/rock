import {
  activeSupportCall,
  supportDeadlineLabel,
  type SupportIdea,
} from './eve-support.ts';

type LocalizedText = readonly [ja: string, en: string];
type ProgramAction = {
  kicker: LocalizedText;
  value: LocalizedText;
  suffix: LocalizedText;
  caution: LocalizedText;
  question: LocalizedText;
  message: string;
};

type SupportAction = {
  kicker: string;
  value: string;
  suffix: string;
  caution: string;
  question: string;
  message: string;
  deadline?: { at: number; label: string; remaining: string; ics: string };
};

// Public program copy. Neither a local activity source nor the person's draft enters this catalog.
const programs = new Map<string, ProgramAction>([
  [
    'arts-tokyo-2026-3',
    {
      kicker: ['東京での上映に、最大', 'For a Tokyo screening, up to'],
      value: ['30', '300,000'],
      suffix: ['万円', 'JPY'],
      caution: [
        '都内在住の個人による公開活動。費用は立替で、報告後に助成額が確定・入金されます。',
        'Public project for Tokyo residents applying as individuals. Pay costs upfront; the award is finalized and paid after reporting.',
      ],
      question: [
        '制作・編集費も対象になる？',
        'Do production and editing costs count?',
      ],
      message:
        'スタートアップ助成について伺います。都内で一般公開する上映事業の場合、映像の制作・編集費を対象経費に含められますか。',
    },
  ],
  [
    'ignite-2027',
    {
      kicker: [
        '次の映画に、フェロー採択で',
        'Artist grant for selected fellows',
      ],
      value: ['5,000', '5,000'],
      suffix: ['ドル', 'USD'],
      caution: [
        '締切日に18〜25歳の監督が対象。完成短編と進行中の企画が必要。応募料と入金日は要確認。',
        'Directors must be 18–25 at the deadline and have a completed short and an active project. Confirm any entry fee and payment timing.',
      ],
      question: [
        '完成日はどの日付で判断する？',
        'What counts as the completion date?',
      ],
      message:
        'Could you confirm how Sundance determines the completion date of a short submitted to the Ignite x Adobe Fellowship?',
    },
  ],
  [
    'chicken-egg-2027',
    {
      kicker: [
        '長編ドキュメンタリー開発に、最大',
        'For feature documentary development, up to',
      ],
      value: ['2万', '20,000'],
      suffix: ['ドル', 'USD'],
      caution: [
        '対象は条件を満たす女性・ジェンダーエクスパンシブな監督。応募料35ドル、免除枠あり。採択後は米国の財政スポンサー等が必要です。',
        'For eligible women and gender-expansive directors. $35 fee with limited hardship waivers. U.S. fiscal sponsorship or qualifying nonprofit status is required after selection.',
      ],
      question: [
        '過去作の完成・初上映はいつまで？',
        'When must prior work be completed or premiered?',
      ],
      message:
        'Could you confirm when a previous feature documentary must be completed or premiered to meet the directing requirement for the Research & Development Grant?',
    },
  ],
  [
    'jp-founder-advice',
    {
      kicker: ['今の仕事を続けながら、創業', 'Starting a business'],
      value: ['相談', 'Advice'],
      suffix: ['', 'before launch'],
      caution: [
        '融資を使う場合は審査があり、利息と返済が必要です。',
        'Financing is subject to review and requires repayment with interest.',
      ],
      question: [
        '創業相談の窓口と準備書類は？',
        'Where can founders get advice, and what should they prepare?',
      ],
      message:
        '創業の相談について伺います。開業前に事業計画を相談するには、どの窓口に何を用意すればよいでしょうか。',
    },
  ],
  [
    'tokyo-founder-preparation',
    {
      kicker: ['今の仕事から、東京での創業', 'Starting a business in Tokyo'],
      value: ['準備', 'Plan'],
      suffix: ['', 'before launch'],
      caution: [
        '前回は受付終了。指定の創業支援の利用が条件で、助成は後払い。立替と自己負担が必要です。',
        'Last round closed. The grant required approved startup support, upfront funds and a share of project costs before reimbursement.',
      ],
      question: [
        '開業前に使える指定の創業相談は？',
        'Which approved consultations are open before launch?',
      ],
      message:
        '創業助成事業について伺います。開業前の個人が利用できる指定の創業相談と、その申込方法を教えていただけますか。',
    },
  ],
  [
    'amber-grant',
    {
      kicker: [
        '米国・カナダの事業に、採択で',
        'Business grant for selected recipients',
      ],
      value: ['15,000', '15,000'],
      suffix: ['ドル', 'USD'],
      caution: [
        '18歳以上の女性が申請し、事業の50%以上を女性が所有。応募料15ドルで、負担がある場合は応募前に免除を相談できます。',
        'Applicants must be women aged 18+ and at least 50% of the business must be women-owned. $15 fee; request a hardship waiver before applying.',
      ],
      question: [
        '開業前の事業の持分はどう書く？',
        'How should a pre-launch business describe ownership?',
      ],
      message:
        'Could you tell me how a pre-launch business should describe ownership in the Amber Grant application?',
    },
  ],
  [
    'mit-first-year-fee',
    {
      kicker: ['MIT 学部出願料の', 'MIT first-year application fee'],
      value: ['免除', 'Waiver'],
      suffix: ['の申請', 'request'],
      caution: [
        '学部新入生向け。出願料が負担となる場合にフォーム内で申請でき、大学院は別手続きです。',
        'First-year undergraduates can request a waiver in the application if the fee is a hardship. Graduate applications have a separate process.',
      ],
      question: [
        '出願フォームの免除申請はどこ？',
        'Where do first-year applicants request a waiver?',
      ],
      message:
        'Where in the first-year MIT application can an applicant request a fee waiver before paying?',
    },
  ],
  [
    'education-jp',
    {
      kicker: ['日本で進学する時の', 'For studying in Japan'],
      value: ['給付・減免', 'Aid'],
      suffix: ['の相談', 'and fee waivers'],
      caution: [
        '学校や家計などの要件で、授業料減免・給付奨学金の対象や額が変わります。',
        'School and household criteria affect eligibility and the amount of any reduction or grant.',
      ],
      question: [
        '使える制度と相談時期は？',
        'What aid is available, and when should applicants ask?',
      ],
      message:
        '進学費用の支援について伺います。利用できる給付型奨学金や授業料等の減免制度と、相談の時期を教えていただけますか。',
    },
  ],
  [
    'education-us',
    {
      kicker: ['米国で進学する時の', 'For studying in the United States'],
      value: ['費用支援', 'Aid'],
      suffix: ['の相談', 'and fee waivers'],
      caution: [
        '支援条件や費用は制度によって異なります。出願料免除は学校に確認してください。',
        'Aid requirements vary by program. Check application fee waivers with the school.',
      ],
      question: [
        '使える支援と申請方法は？',
        'What aid or fee waivers are available, and how can applicants request them?',
      ],
      message:
        'Could you tell me what financial aid or application fee waivers may be available and how to request them?',
    },
  ],
  [
    'jp-housing',
    {
      kicker: ['住まいを守るための', 'When rent becomes difficult to pay'],
      value: ['家賃支援', 'Rent aid'],
      suffix: ['の相談', 'in Japan'],
      caution: [
        '収入・資産などの要件と地域上限があり、自治体が原則として貸主に支払います。',
        'Income, assets and local caps apply. The municipality generally pays the landlord directly.',
      ],
      question: [
        '相談窓口と必要書類は？',
        'Which office handles housing support, and what documents are needed?',
      ],
      message:
        '住居確保給付金について、相談できる窓口と、初回相談に必要な書類を教えていただけますか。',
    },
  ],
  [
    'us-snap',
    {
      kicker: ['米国での食料品購入に', 'For help with eligible groceries'],
      value: ['SNAP', 'SNAP'],
      suffix: ['の相談', 'in the U.S.'],
      caution: [
        '申請は居住州の窓口へ。利用には世帯の条件があり、対象となる食品の購入に使えます。',
        'State offices handle applications. Household eligibility applies, and benefits cover eligible foods.',
      ],
      question: [
        '州での申請方法と必要書類は？',
        'How do SNAP applications work, and what documents are needed?',
      ],
      message:
        'Could you tell me how to apply for SNAP through your state office and which documents are needed for an initial application?',
    },
  ],
]);

const day = 24 * 60 * 60 * 1000;

function remainingTime(milliseconds: number, ja: boolean) {
  for (const [unit, japanese, duration] of [
    ['day', '日', day],
    ['hour', '時間', day / 24],
    ['minute', '分', day / (24 * 60)],
  ] as const) {
    const count = Math.floor(milliseconds / duration);
    if (count > 0) {
      return ja
        ? `あと${count}${japanese}`
        : `${count} ${unit}${count === 1 ? '' : 's'} left`;
    }
  }
  return ja ? 'まもなく締切' : 'Less than a minute left';
}

function calendarTimestamp(milliseconds: number) {
  return new Date(milliseconds).toISOString().replace(/[-:]|\.\d{3}/gu, '');
}

// RFC 5545 TEXT: encode each input character once, treating CRLF as one newline.
export function calendarText(text: string) {
  let result = '';
  let previousCR = false;
  for (const character of text) {
    if (character === '\r' || character === '\n') {
      if (character !== '\n' || !previousCR) result += '\\n';
    } else {
      if (character === '\\' || character === ',' || character === ';')
        result += '\\';
      result += character;
    }
    previousCR = character === '\r';
  }
  return result;
}

function foldCalendarLine(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let folded = '';
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += character;
    bytes += length;
  }
  return folded;
}

function deadlineCalendar(
  id: string,
  title: string,
  url: string,
  at: number,
  now: number,
  ja: boolean,
) {
  const summary = ja ? `${title}：応募締切` : `${title}: Application deadline`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Eve//Support Studio//EN',
    'BEGIN:VEVENT',
    `UID:${id}@avoado.si`,
    `DTSTAMP:${calendarTimestamp(now)}`,
    `DTSTART:${calendarTimestamp(at)}`,
    `SUMMARY:${calendarText(summary)}`,
    `URL:${url}`,
  ];
  if (at - now > day) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P1D',
      `DESCRIPTION:${calendarText(summary)}`,
      'END:VALARM',
    );
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldCalendarLine).join('\r\n') + '\r\n';
}

export function supportAction(
  idea: SupportIdea,
  ja: boolean,
  now: number,
): SupportAction {
  const language = ja ? 0 : 1;
  const program = programs.get(idea.id);
  if (!program) {
    return {
      kicker: ja ? 'この支援の' : 'For this opportunity',
      value: ja ? '確認' : 'Check',
      suffix: '',
      caution: ja
        ? '対象や費用は公式窓口で確認してください。'
        : 'Check eligibility and costs with the official program.',
      question: ja
        ? '対象条件と相談手順は？'
        : 'What are the requirements and first steps?',
      message: ja
        ? 'こちらの制度の対象条件と、相談を始める手続きを教えていただけますか。'
        : 'Could you share the eligibility requirements and how to ask for an initial consultation?',
    };
  }
  const action: SupportAction = {
    kicker: program.kicker[language],
    value: program.value[language],
    suffix: program.suffix[language],
    caution: program.caution[language],
    question: program.question[language],
    message: program.message,
  };
  const call = activeSupportCall(idea.id, now);
  if (call) {
    const at = Date.parse(call.deadline);
    action.deadline = {
      at,
      label: supportDeadlineLabel(call, ja),
      remaining: remainingTime(at - now, ja),
      ics: deadlineCalendar(
        idea.id,
        call.official[language],
        call.url,
        at,
        now,
        ja,
      ),
    };
  }
  return action;
}
