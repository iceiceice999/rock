import { noahInPlaceCanSharePage, noahInPlaceTool, noahInPlaceUpdate, type NoahInPlaceTool } from '../../../lib/noah-in-place-state.ts';
import { noahInPlaceMakeDesk } from '../../../lib/noah-in-place-make.ts';
import { noahSearchQueryFromUrl } from '../../../lib/noah-need-signals.ts';
import { chrome } from './chrome.ts';
import type { OfficeUpdate, PageSnapshot, PanelRequest, PanelState } from './contract.ts';

type Capture = {
  tabId: number;
  href: string;
  documentId?: string;
  page?: PageSnapshot;
  search?: string;
  tool: NoahInPlaceTool;
  times: Partial<Record<NoahInPlaceTool['state'], number>>;
};

const targets = new Map<number, Capture>();
const toolFor = () => noahInPlaceTool({ id: crypto.randomUUID(), name: '画面を読む', origin: '端末内' });
const stateFor = (capture?: Capture): PanelState => ({
  canShare: Boolean(capture?.href), tool: capture?.tool ?? toolFor(), page: capture?.page, search: capture?.search,
});

function publish(windowId: number) {
  void chrome.runtime.sendMessage({ type: 'noah-panel-state', windowId, state: stateFor(targets.get(windowId)) }).catch(() => undefined);
}

function update(capture: Capture, state: NoahInPlaceTool['state'], line: string, count: number | null, reason: string | null = null) {
  capture.tool = noahInPlaceUpdate(capture.tool, { state, line, done: count ?? 0, total: count, reason });
  capture.times[state] = Date.now();
}

function remember(capture: Capture) {
  // Save one small audit record. Page text, URLs and voice never enter storage.
  void chrome.storage.local.set({ lastNoahScreenShare: {
    tool: capture.tool.name, times: capture.times,
    input: 'page-metadata', count: capture.tool.total ?? 0,
  } }).catch(() => undefined);
}

function closeOffice(capture: Capture) {
  if (!capture.documentId) return;
  void chrome.tabs.sendMessage(capture.tabId, { type: 'noah-office-close' }, { documentId: capture.documentId }).catch(() => undefined);
}

function invalidate(windowId: number, reason: string) {
  const capture = targets.get(windowId);
  if (!capture?.href) return;
  const wanted = capture.tool.state === 'working';
  closeOffice(capture);
  capture.href = '';
  capture.page = undefined;
  capture.search = undefined;
  if (capture.tool.state === 'entered' || capture.tool.state === 'refused') capture.tool = toolFor();
  update(capture, 'refused', '画面の読み取りを止めました。', null, reason);
  if (wanted) remember(capture);
  publish(windowId);
}

async function stillActive(capture: Capture) {
  if (!capture.href) return false;
  const tab = await chrome.tabs.get(capture.tabId).catch(() => null);
  return Boolean(tab?.active && tab.url === capture.href && noahInPlaceCanSharePage(tab.url));
}

async function share(windowId: number): Promise<PanelState> {
  const target = targets.get(windowId);
  if (!target?.href || target.tool.state === 'working') return stateFor(target);
  const capture: Capture = { tabId: target.tabId, href: target.href, tool: toolFor(), times: { before: Date.now() }, search: target.search };
  closeOffice(target);
  targets.set(windowId, capture);
  update(capture, 'working', '題名と見出しを読んでいます。', null);
  publish(windowId);

  try {
    if (!await stillActive(capture)) throw Error('tab');
    const [reading] = await chrome.scripting.executeScript<PageSnapshot & { href: string }>({
      target: { tabId: capture.tabId }, files: ['page-reader.js'],
    });
    const page = reading?.result;
    if (!page || page.href !== capture.href || !reading.documentId || !await stillActive(capture)) throw Error('tab');
    if (targets.get(windowId) !== capture) return stateFor(targets.get(windowId));
    await chrome.scripting.executeScript({
      target: { tabId: capture.tabId, documentIds: [reading.documentId] }, files: ['office-card.js'],
    });
    if (targets.get(windowId) !== capture || !capture.href || !await stillActive(capture)) throw Error('tab');
    capture.documentId = reading.documentId;
    capture.page = { title: page.title, link: page.link, headings: page.headings };
    const count = 1 + Number(Boolean(page.title)) + page.headings.length;
    const entered = noahInPlaceUpdate(capture.tool, { state: 'entered', line: '題名・リンク・見出しを確認しました。', done: count, total: count, reason: null });
    const office: OfficeUpdate = { type: 'noah-office', tool: entered, boxes: page.headings.map((heading) => heading.box) };
    await chrome.tabs.sendMessage(capture.tabId, office, { documentId: capture.documentId });
    if (targets.get(windowId) !== capture || !capture.href) return stateFor(targets.get(windowId));
    capture.tool = entered;
    capture.times.entered = Date.now();
    remember(capture);
    publish(windowId);
  } catch (error) {
    if (targets.get(windowId) === capture) {
      invalidate(windowId, error instanceof Error && error.message === 'tab' ? 'タブが変わりました。' : '画面を渡す権限を確認できません。');
    }
  }
  return stateFor(targets.get(windowId));
}

function configureAction() {
  // Chromium's automatic panel toggle does not grant activeTab or dispatch onClicked.
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !chrome.sidePanel.open }).catch(() => undefined);
}
chrome.runtime.onInstalled.addListener(configureAction);
chrome.runtime.onStartup.addListener(configureAction);

chrome.action.onClicked.addListener((tab) => {
  const previous = targets.get(tab.windowId);
  if (previous) closeOffice(previous);
  const href = tab.url && noahInPlaceCanSharePage(tab.url) ? tab.url : '';
  if (tab.id !== undefined) targets.set(tab.windowId, { tabId: tab.id, href, tool: toolFor(), times: {},
    // 読むのは、本人がこのボタンを押した時の頁の URL だけ。言葉は保存しない。
    search: href ? noahSearchQueryFromUrl(href) ?? undefined : undefined });
  else targets.delete(tab.windowId);
  publish(tab.windowId);
  void chrome.sidePanel.open?.({ windowId: tab.windowId }).catch(() => undefined);
});

chrome.tabs.onUpdated.addListener((id, changes) => {
  if (changes.url === undefined && changes.status !== 'loading') return;
  for (const [windowId, capture] of targets) if (capture.tabId === id) invalidate(windowId, 'タブが変わりました。');
});
chrome.tabs.onRemoved.addListener((id) => {
  for (const [windowId, capture] of targets) if (capture.tabId === id) invalidate(windowId, 'タブを閉じました。');
});
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  const capture = targets.get(windowId);
  if (capture && capture.tabId !== tabId) invalidate(windowId, 'タブが変わりました。');
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message !== 'object' || !('type' in message)) return;
  if (message.type === 'noah-office-stop') {
    const windowId = sender.tab?.windowId;
    if (windowId !== undefined && targets.get(windowId)?.tabId === sender.tab?.id) invalidate(windowId, '本人が停止しました。');
    respond(null);
    return;
  }
  if (sender.url !== chrome.runtime.getURL('side-panel.html') || !('windowId' in message) || !Number.isSafeInteger(message.windowId)) return;
  const { type, windowId } = message as PanelRequest;
  if (type === 'share') {
    void share(windowId).then(respond);
    return true;
  }
  if (type === 'stop') invalidate(windowId, '本人が停止しました。');
  if (type === 'stop' || type === 'context') respond(stateFor(targets.get(windowId)));
});

// Noah の画面（https://avoado.si だけ）が、札の番号で言葉を 1 回だけ受け取る。ほかの求めには答えない。
const makeDesk = noahInPlaceMakeDesk(chrome.storage.session);
chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  void makeDesk(message, sender).then(respond);
  return true;
});
