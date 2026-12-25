'use client';
import { useEffect, useRef } from 'react';
import { showOperations } from '@/lib/eye/operations';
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
      '#p-ops .btn{min-height:46px;padding:0 16px}#p-ops .op-actions{margin:24px 0}#p-ops .op-links{gap:0 18px;border-top:1px solid var(--line)}#p-ops .op-application{margin-top:24px;border-top:1px solid var(--line);padding-top:16px}';
    const panel = document.createElement('section');
    panel.id = 'p-ops';
    root.replaceChildren(style, panel);
    return showOperations(panel);
  }, []);
  return <div ref={host} />;
}
