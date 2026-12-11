import { NOAH_IN_PLACE_PHASE_LABELS, noahInPlaceCanSharePage, noahInPlaceProgress } from '../../../lib/noah-in-place-state.ts';
import { chrome } from './chrome.ts';
import type { OfficeUpdate } from './contract.ts';

const installed = Symbol.for('noah.office.listener');
const scope = globalThis as unknown as Record<symbol, boolean | undefined>;
if (!scope[installed] && noahInPlaceCanSharePage(location.href)) {
  scope[installed] = true;
  let host: HTMLElement | undefined;
  function close() { host?.remove(); host = undefined; }
  addEventListener('pagehide', close);
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || !message || typeof message !== 'object' || !('type' in message)) return;
    if (message.type === 'noah-office-close') {
      close();
      respond(null);
      return;
    }
    if (message.type !== 'noah-office' || !noahInPlaceCanSharePage(location.href)) return;
    const { tool, boxes } = message as OfficeUpdate;
    close();
    host = document.createElement('div');
    host.dataset.noahOfficeCard = '';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host{all:initial} section{position:fixed;inset:auto 12px 12px auto;width:min(270px,calc(100vw - 24px));box-sizing:border-box;z-index:2147483647;background:#171411;color:white;border:2px solid #ffc53d;border-radius:12px;padding:12px;font:16px system-ui,sans-serif;box-shadow:0 5px 24px #0006} p{margin:6px 0} button{font:inherit;border:1px solid #aaa;color:inherit;background:transparent;border-radius:6px;min-height:44px;min-width:72px;margin:4px 8px 0 0;cursor:pointer} i{position:absolute;z-index:2147483646;pointer-events:none;outline:3px solid #ffc53d;border-radius:3px;max-width:100%;box-sizing:border-box}`;
    const card = document.createElement('section');
    card.setAttribute('aria-label', 'Noah の道具の状態');
    const heading = document.createElement('strong');
    heading.textContent = `${tool.name} · ${NOAH_IN_PLACE_PHASE_LABELS[tool.state]}`;
    const description = document.createElement('p');
    description.textContent = `${tool.reason ?? tool.line} ${noahInPlaceProgress(tool)}`;
    const stop = document.createElement('button');
    stop.type = 'button'; stop.textContent = '止める';
    stop.onclick = () => { void chrome.runtime.sendMessage({ type: 'noah-office-stop' }).catch(() => undefined); close(); };
    const dismiss = document.createElement('button');
    dismiss.type = 'button'; dismiss.textContent = '閉じる'; dismiss.onclick = close;
    for (const child of [heading, description, stop, dismiss]) card.appendChild(child);
    shadow.append(style, card);
    if (boxes[0]) {
      const { x, y, width, height } = boxes[0];
      if ([x, y, width, height].every(Number.isFinite) && width > 0 && height > 0) {
        const outline = document.createElement('i');
        outline.setAttribute('aria-hidden', 'true');
        Object.assign(outline.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
        shadow.append(outline);
      }
    }
    document.documentElement.appendChild(host);
    respond(null);
  });
}
