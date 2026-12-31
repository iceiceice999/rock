import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarText, supportAction } from '../lib/eve-support-actions.ts';
import { supportIdeas } from '../lib/eve-support.ts';

const now = Date.parse('2027-01-10T12:00:00Z');
const privateMarker =
  'Private Author & Draft 017\r\nATTENDEE:mailto:secret@example.test';

function ideaFor(id, cues, when = now, ja = true) {
  const ideas = supportIdeas(
    [
      {
        id: 'private-id',
        source: 'device',
        label: privateMarker,
        moment: 'plan',
        cues,
      },
    ],
    ja ? 'ja' : 'en',
    when,
  );
  return ideas.find((idea) => idea.id === id);
}

const tokyoCues = ['film', 'tokyo', 'public'];
const igniteCues = ['film', 'short', 'finished', 'ongoing'];
const documentaryCues = ['film', 'doc', 'ongoing'];

void test('every supported program has a concise bilingual action and a draft in the program’s language', () => {
  const cases = [
    [
      'arts-tokyo-2026-3',
      tokyoCues,
      /^スタートアップ助成/,
      /立替/,
      /pay costs upfront/i,
    ],
    [
      'ignite-2027',
      igniteCues,
      /^Could you confirm/,
      /応募料と入金日/,
      /entry fee and payment timing/i,
    ],
    [
      'chicken-egg-2027',
      documentaryCues,
      /^Could you confirm/,
      /35ドル.*免除/,
      /\$35 fee.*waivers/i,
    ],
    [
      'jp-founder-advice',
      ['commission', 'jp'],
      /^創業の相談/,
      /利息と返済/,
      /repayment with interest/i,
    ],
    [
      'tokyo-founder-preparation',
      ['commission', 'tokyo'],
      /^創業助成事業/,
      /受付終了.*後払い/,
      /closed.*reimbursement/i,
    ],
    [
      'amber-grant',
      ['commission', 'us'],
      /^Could you tell me/,
      /50%.*15ドル.*免除/,
      /50%.*\$15 fee.*waiver/i,
    ],
    [
      'mit-first-year-fee',
      ['study', 'mit'],
      /^Where in the first-year MIT/,
      /学部新入生向け.*大学院/,
      /first-year.*graduate/i,
    ],
    [
      'education-jp',
      ['study', 'jp'],
      /^進学費用の支援/,
      /学校や家計/,
      /school and household/i,
    ],
    [
      'education-us',
      ['study', 'us'],
      /^Could you tell me/,
      /出願料免除は学校/,
      /fee waivers with the school/i,
    ],
    [
      'jp-housing',
      ['housing', 'jp'],
      /^住居確保給付金/,
      /収入・資産.*貸主/,
      /income, assets.*landlord/i,
    ],
    [
      'us-snap',
      ['food', 'us'],
      /^Could you tell me/,
      /居住州.*対象となる食品/,
      /state.*eligible foods/i,
    ],
  ];
  const graphemes = new Intl.Segmenter();
  for (const [id, cues, contactLanguage, jaCaution, enCaution] of cases) {
    const idea = ideaFor(id, cues);
    assert.ok(idea, id);
    const ja = supportAction(idea, true, now);
    const en = supportAction(idea, false, now);
    assert.ok(Array.from(graphemes.segment(ja.value)).length <= 6, id);
    assert.ok(Array.from(graphemes.segment(en.value)).length <= 10, id);
    assert.ok(ja.kicker && en.kicker && ja.question && en.question, id);
    assert.match(ja.caution, jaCaution);
    assert.match(en.caution, enCaution);
    assert.match(ja.message, contactLanguage);
    assert.equal(ja.message, en.message);
    assert.doesNotMatch(
      ja.message,
      /Private Author|secret@example|\[[^\]]+\]|[{}]/u,
    );
  }
  const screening = ideaFor('arts-tokyo-2026-3', tokyoCues);
  const action = supportAction(screening, true, now);
  assert.equal(action.question, '制作・編集費も対象になる？');
  assert.match(action.message, /制作・編集費を対象経費に含められますか/u);
  assert.equal(
    supportAction(screening, false, now).question,
    'Do production and editing costs count?',
  );
});

void test('calendars and matcher agree on the same exact closing instant for JP, Pacific and Eastern calls', () => {
  /** @type {[id: string, cues: string[], closing: string, utc: string, localJa: RegExp, localEn: RegExp][]} */
  const cases = [
    [
      'arts-tokyo-2026-3',
      tokyoCues,
      '2027-01-21T09:00:00Z',
      '20270121T090000Z',
      /2027年1月21日 18:00 JST/u,
      /Jan 21, 2027 6:00 PM JST/u,
    ],
    [
      'ignite-2027',
      igniteCues,
      '2027-02-11T19:00:00Z',
      '20270211T190000Z',
      /2027年2月11日 11:00 PST/u,
      /Feb 11, 2027 11:00 AM PST/u,
    ],
    [
      'chicken-egg-2027',
      documentaryCues,
      '2027-02-10T04:59:00Z',
      '20270210T045900Z',
      /2027年2月9日 23:59 EST/u,
      /Feb 9, 2027 11:59 PM EST/u,
    ],
  ];
  for (const [id, cues, closing, utc, localJa, localEn] of cases) {
    const at = Date.parse(closing);
    const idea = ideaFor(id, cues, at - 1);
    assert.ok(idea, id);
    const ja = supportAction(idea, true, at - 1).deadline;
    const en = supportAction(idea, false, at - 1).deadline;
    assert.equal(ja.at, at);
    assert.equal(en.at, at);
    assert.match(ja.label, localJa);
    assert.match(en.label, localEn);
    assert.ok(ja.ics.includes(`DTSTART:${utc}\r\n`));
    assert.ok(en.ics.includes(`DTSTART:${utc}\r\n`));
    assert.equal(ideaFor(id, cues, at), undefined);
    assert.equal(supportAction(idea, true, at).deadline, undefined);
    assert.equal(supportAction(idea, false, at + 1).deadline, undefined);
  }
});

void test('upcoming, recurring, historical and unrecognized calls do not get an unverified calendar deadline', () => {
  const beforeOpening = Date.parse('2027-01-05T00:00:00-05:00');
  const verifiedDay = Date.parse('2027-01-06T00:00:00-05:00');
  const upcoming = ideaFor('chicken-egg-2027', documentaryCues, beforeOpening);
  assert.ok(upcoming);
  assert.equal(
    supportAction(upcoming, false, beforeOpening).deadline,
    undefined,
  );
  assert.ok(supportAction(upcoming, false, verifiedDay).deadline);
  const early = ideaFor(
    'ignite-2027',
    igniteCues,
    Date.parse('2026-11-12T00:00:00-08:00'),
  );
  assert.equal(
    supportAction(early, false, Date.parse('2026-11-12T00:00:00-08:00'))
      .deadline,
    undefined,
  );
  for (const [id, cues] of [
    ['tokyo-founder-preparation', ['commission', 'tokyo']],
    ['amber-grant', ['commission', 'us']],
    ['mit-first-year-fee', ['study', 'mit']],
    ['education-us', ['study', 'us']],
    ['jp-housing', ['housing', 'jp']],
  ]) {
    assert.equal(
      supportAction(ideaFor(id, cues), true, now).deadline,
      undefined,
      id,
    );
  }
  const unknown = {
    ...upcoming,
    id: 'unknown',
    official: privateMarker,
    url: 'https://secret.example.test',
  };
  const fallback = supportAction(unknown, true, now);
  assert.equal(fallback.deadline, undefined);
  assert.doesNotMatch(fallback.message, /private|secret/iu);
  assert.equal(supportAction(upcoming, false, Number.NaN).deadline, undefined);
});

void test('calendar has a stable UID, safe public-only content, UTF-8 folding and a timely optional reminder', () => {
  const tokyo = ideaFor('arts-tokyo-2026-3', tokyoCues);
  const tampered = {
    ...tokyo,
    official: privateMarker,
    headline: privateMarker,
    url: 'https://secret.example.test',
    next: privateMarker,
    items: [privateMarker],
  };
  const at = Date.parse('2027-01-21T09:00:00Z');
  const ja = supportAction(tampered, true, now);
  const en = supportAction(tampered, false, now + 1000);
  const ics = ja.deadline.ics;
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/u);
  assert.match(ics, /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/u);
  assert.match(ics, /DTSTAMP:20270110T120000Z\r\n/u);
  assert.match(ics, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-P1D\r\n/u);
  const unfolded = ics.replace(/\r\n /gu, '');
  assert.match(
    unfolded,
    /SUMMARY:アーツカウンシル東京 スタートアップ助成：応募締切/u,
  );
  assert.ok(
    ics.split('\r\n').every((line) => Buffer.byteLength(line, 'utf8') <= 75),
  );
  assert.equal(
    ics.match(/^UID:.+$/mu)[0],
    en.deadline.ics.match(/^UID:.+$/mu)[0],
  );
  assert.ok(unfolded.includes(`URL:${tokyo.url}`));
  assert.doesNotMatch(
    `${ics}${ja.message}`,
    /Private Author|ATTENDEE|secret|private-id/iu,
  );
  assert.equal(
    supportAction(tokyo, true, at - 24 * 60 * 60 * 1000).deadline.remaining,
    'あと1日',
  );
  const lastHours = supportAction(
    tokyo,
    false,
    at - 2 * 60 * 60 * 1000,
  ).deadline;
  assert.equal(lastHours.remaining, '2 hours left');
  assert.doesNotMatch(lastHours.ics, /VALARM/u);
  assert.equal(
    supportAction(tokyo, true, at - 12 * 60 * 1000).deadline.remaining,
    'あと12分',
  );
  assert.equal(
    supportAction(tokyo, false, at - 999).deadline.remaining,
    'Less than a minute left',
  );
});

void test('calendar text preserves literal slashes and encodes line breaks exactly once', () => {
  assert.equal(
    calendarText('A\\B,C;D\r\nE\rF\nG'),
    'A\\\\B\\,C\\;D\\nE\\nF\\nG',
  );
  assert.equal(calendarText('東京\\n上映\n\n会場'), '東京\\\\n上映\\n\\n会場');
});
