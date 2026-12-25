import { EVE_PAIN_MAX_CHARS, evePainPlan } from '../../../lib/eve-pain-intake.ts';
import { engineeringEveHref } from '../../../lib/noah-engineering-eve.ts';
import { noahMakeEntryAnswer } from '../../../lib/noah-make-entry.ts';
import { startMiniLocalSpeech, type LocalSpeechConstructor } from '../../../lib/mini-local-speech.ts';
import { NOAH_IN_PLACE_PHASE_LABELS, noahInPlaceProgress } from '../../../lib/noah-in-place-state.ts';
import type { NoahPartCard } from '../../../lib/noah-part-cards.ts';
import { noahReadyDetailHref } from '../../../lib/noah-ready-view.ts';
import { eveMakeHref } from '../../../lib/eve-make-handoff.ts';
import { NOAH_IN_PLACE_MAKE_PARAM, noahInPlaceMakePut } from '../../../lib/noah-in-place-make.ts';
import { chrome } from './chrome.ts';
import type { PanelRequest, PanelState } from './contract.ts';

/** 組み立ての時の印（build.mjs）。Noah の側の設定が閉じている間に配る版は false。 */
declare const NOAH_IN_PLACE_ONE_TAP: boolean;

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const pain = element<HTMLTextAreaElement>('pain');
const voice = element<HTMLButtonElement>('speak');
const share = element<HTMLButtonElement>('share');
const stop = element<HTMLButtonElement>('stop');
const planOutput = element('plan-output');
const marker = { before: '◇', working: '◉', entered: '✓', refused: '!' } as const;
let currentWindow: number | undefined;
let lastArrival: string | undefined;
let recording: AbortController | undefined;
let cards: readonly NoahPartCard[] = [];
let asked = '';
let filled = '';

function show(state: PanelState) {
  const { tool, page } = state;
  // 検索の頁で開いた時は、検索の言葉を入れておく。本人が書いた文は、上書きしない。
  if (state.search && state.search !== filled && (!pain.value.trim() || pain.value === filled)) pain.value = filled = state.search;
  share.hidden = !state.canShare;
  share.disabled = tool.state === 'working';
  stop.disabled = !state.canShare;
  element('share-note').hidden = state.canShare;
  element('tool-row').dataset.state = tool.state;
  element('tool-name').textContent = tool.name;
  element('tool-state').textContent = `${marker[tool.state]} ${NOAH_IN_PLACE_PHASE_LABELS[tool.state]}`;
  element('tool-line').textContent = tool.reason ?? tool.line;
  element('tool-progress').textContent = noahInPlaceProgress(tool);
  const progress = element<HTMLProgressElement>('progress');
  progress.hidden = tool.total === null || tool.total === 0;
  if (tool.total !== null && tool.total > 0) { progress.max = tool.total; progress.value = tool.done; }
  if (tool.state === 'entered' && lastArrival !== tool.id) {
    lastArrival = tool.id;
    const banner = element('banner');
    banner.hidden = false;
    window.setTimeout(() => { if (lastArrival === tool.id) banner.hidden = true; }, 1600);
  }
  if (tool.state !== 'entered') element('banner').hidden = true;
  element('readback').hidden = !page;
  element('readback-page').textContent = page ? [page.title, page.link].filter(Boolean).join(' · ') : '';
  element('readback-headings').replaceChildren(...(page?.headings ?? []).map(({ text }) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

async function request(type: PanelRequest['type']) {
  if (currentWindow === undefined) return;
  try { show(await chrome.runtime.sendMessage<PanelState>({ type, windowId: currentWindow })); }
  catch { element('share-note').textContent = 'このタブで、もう一度 Noah の拡張ボタンを押してください。'; }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || sender.tab || !message || typeof message !== 'object' || !('type' in message)) return;
  if (message.type === 'noah-panel-state' && 'windowId' in message && message.windowId === currentWindow && 'state' in message) {
    show(message.state as PanelState);
  }
});

async function startPanel() {
  currentWindow = (await chrome.windows.getCurrent()).id;
  await request('context');
  try {
    const response = await fetch(chrome.runtime.getURL('part-cards.json'));
    if (!response.ok) throw Error('cards');
    const data = await response.json() as { asOf: string; cards: NoahPartCard[] };
    cards = data.cards;
    element('cards-as-of').textContent = `道の一覧 ${data.asOf} 版`;
  } catch {
    element('cards-as-of').textContent = '道の一覧を読み込めませんでした。';
  }
}

function paragraph(text: string) {
  const node = document.createElement('p');
  node.textContent = text;
  return node;
}

function button(label: string, action: () => void) {
  const node = document.createElement('button');
  node.type = 'button'; node.textContent = label; node.onclick = action;
  return node;
}

function openNoah(path: string) {
  const url = new URL(path, 'https://avoado.si');
  if (url.origin === 'https://avoado.si') {
    void chrome.tabs.create({ url: url.href }).catch(() => {
      element('share-note').hidden = false;
      element('share-note').textContent = 'Noah の画面を開けませんでした。';
    });
  }
}

/** 押す所と、そのすぐ上の 1 文。押した時だけ、言葉を拡張の中の一時の保存先に置き、札の番号だけを URL に載せて Noah を開く。 */
function makeAction() {
  if (!NOAH_IN_PLACE_ONE_TAP) return button('作る', () => openNoah(engineeringEveHref('create', 'ja')));
  const words = asked;
  const row = document.createElement('div');
  row.className = 'make';
  const press = button('この Agent を作る', () => {
    press.disabled = true;
    const token = crypto.randomUUID();
    void noahInPlaceMakePut(chrome.storage.session, words, token, Date.now()).catch(() => false).then((kept) => {
      const href = engineeringEveHref('create', 'ja');
      // 置けなかった時は、札なしで開く。言葉は URL に載せず、開いた先で書いてもらう。
      openNoah(kept ? eveMakeHref(href).replace('#', `&${NOAH_IN_PLACE_MAKE_PARAM}=${token}#`) : href);
      press.disabled = false;
    });
  });
  press.className = 'primary';
  row.appendChild(paragraph('この言葉を Eve のクラウドへ送って作ります。'));
  row.appendChild(press);
  return row;
}

function drawPlan(answer: string | null = null) {
  if (!asked) return;
  const plan = evePainPlan(asked, cards, answer, { region: 'jp', language: 'ja' });
  const card = document.createElement('article');
  card.className = 'choice';
  const heading = document.createElement('h2');
  heading.textContent = '道';
  card.appendChild(heading);
  if (plan.question) {
    card.appendChild(paragraph(plan.question.text));
    for (const option of plan.question.options) card.appendChild(button(option.label, () => drawPlan(option.key)));
  } else if (plan.chosen) {
    const chosen = plan.chosen;
    card.appendChild(paragraph(`使う道具 ${chosen.name} · ${chosen.tool}`));
    if (plan.inputs.length) card.appendChild(paragraph(`入れる物 ${plan.inputs.join('、')}`));
    if (chosen.evidence) card.appendChild(paragraph(`確かめられる点 ${chosen.evidence}`));
    if (plan.verdictLine) card.appendChild(paragraph(plan.verdictLine));
    card.appendChild(button('頼む', () => openNoah(noahReadyDetailHref(chosen.server, { tool: chosen.tool }))));
  } else {
    card.appendChild(paragraph('合う道具が見つかりませんでした。Eve に相談できます。'));
  }
  // A question still has an existing path to choose. Only the terminal
  // no-match state is a make-on-miss boundary.
  if (!plan.chosen && !plan.question) {
    const makeAnswer = noahMakeEntryAnswer(asked);
    if (makeAnswer) {
      card.dataset.noahMakeAnswer = makeAnswer.kind;
      const line = makeAnswer.kind === 'wait'
        ? `${makeAnswer.reason} ${makeAnswer.timeEstimate}`
        : makeAnswer.kind === 'unavailable'
          ? `${makeAnswer.reason} 別の道: ${makeAnswer.alternative}`
          : makeAnswer.reason;
      card.appendChild(paragraph(`その場で作る判定: ${line}`));
      if (makeAnswer.kind !== 'unavailable') card.appendChild(makeAction());
    }
  } else {
    card.appendChild(makeAction());
  }
  planOutput.replaceChildren(card);
}

element<HTMLFormElement>('pain-form').addEventListener('submit', (event) => {
  event.preventDefault();
  asked = pain.value.trim().slice(0, EVE_PAIN_MAX_CHARS);
  if (asked) drawPlan();
  else pain.focus();
});
share.onclick = () => { share.disabled = true; void request('share'); };
stop.onclick = () => { endVoice(); void request('stop'); };

function endVoice() {
  if (!recording) return;
  recording.abort(); recording = undefined;
  voice.setAttribute('aria-pressed', 'false');
  element('voice-note').textContent = '';
}

function beginVoice() {
  if (recording) return;
  const browser = globalThis as unknown as { SpeechRecognition?: LocalSpeechConstructor; webkitSpeechRecognition?: LocalSpeechConstructor };
  const hold = new AbortController();
  recording = hold;
  voice.setAttribute('aria-pressed', 'true');
  element('voice-note').textContent = '押している間だけ聞きます。';
  const initial = pain.value;
  let confirmed = '';
  const writeText = (partial = '') => { pain.value = [initial, confirmed + partial].filter(Boolean).join(' ').slice(0, EVE_PAIN_MAX_CHARS); };
  void startMiniLocalSpeech(browser.SpeechRecognition ?? browser.webkitSpeechRecognition, hold.signal, (text) => {
    confirmed += text;
    writeText();
  }, (message) => {
    if (recording === hold) { endVoice(); element('voice-note').textContent = message; }
  }, writeText).catch(() => {
    if (recording === hold) { endVoice(); element('voice-note').textContent = '端末内の音声を使えません。文字で入力できます。'; }
  });
}

voice.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  voice.setPointerCapture(event.pointerId);
  beginVoice();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) voice.addEventListener(name, endVoice);
voice.addEventListener('keydown', (event) => {
  if (![' ', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) beginVoice();
});
voice.addEventListener('keyup', (event) => { if ([' ', 'Enter'].includes(event.key)) endVoice(); });
voice.addEventListener('blur', endVoice);
window.addEventListener('pagehide', endVoice);
window.addEventListener('blur', endVoice);
document.addEventListener('visibilitychange', () => { if (document.hidden) endVoice(); });

void startPanel().catch(() => { element('share-note').textContent = 'Noah のパネルを開き直してください。'; });
