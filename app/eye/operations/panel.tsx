'use client';
import { useEffect, useRef } from 'react';
import { showOperatorDesk } from '@/lib/eye/operations';
import { EYE_KIT_CSS } from '@/lib/eye/kit-css';

export default function EyeOperations() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent =
      EYE_KIT_CSS +
      '#p-ops .btn{min-height:46px;padding:0 16px}#p-ops .op-actions{margin:24px 0}#p-ops .op-links{gap:0 18px;border-top:1px solid var(--line)}' +
      '#p-ops [hidden]{display:none}#p-ops section{margin-bottom:32px}#p-ops h3{font-size:16px;margin:0}#p-ops .op-row{border-top:1px solid var(--line);padding:16px 0;margin-top:12px}#p-ops .op-row>.btn{width:100%;max-width:340px}#p-ops .op-row>details{margin-top:12px}#p-ops .op-application{margin-top:24px;border-top:1px solid var(--line);padding-top:16px}';
    const panel = document.createElement('section');
    panel.id = 'p-ops';
    root.replaceChildren(style, panel);
    return showOperatorDesk(panel);
  }, []);
  return <div ref={host} />;
}
