import NoahEveFigure from './noah-eve-figure';
import type { Target } from '../lib/eve-game-project';
import css from './eve-game.module.css';

export function PlatformMark({ target }: { target: Target }) {
  return <svg className={css.mark} data-brand={target} viewBox="0 0 48 48" aria-hidden="true" fill="currentColor">
    {target === 'steam' && <>
      <circle cx="24" cy="24" r="22" />
      <g fill="#171719"><path d="m2 24 13 5a7 7 0 0 1 4 0l6-10a9 9 0 1 1 9 8l-10 7a7 7 0 0 1-14 1L2 32Z"/>
      <circle cx="33" cy="17.5" r="6.5" stroke="currentColor" strokeWidth="2"/><circle cx="17" cy="35" r="5.5" stroke="currentColor" strokeWidth="1.6"/>
      <path d="m2 27 16 6" stroke="currentColor" strokeWidth="5" strokeLinecap="round"/></g>
    </>}
    {target === 'roblox' && <path transform="rotate(14 24 24)" fillRule="evenodd" d="M6 6h36v36H6ZM18 18v12h12V18Z"/>}
    {target === 'youtube' && <><rect x="1" y="9" width="46" height="30" rx="8" fill="#ff2340"/><path fill="white" d="m20 17 12 7-12 7Z"/></>}
    {target === 'ios' && <path d="M35 25c0-6 5-9 6-9-3-4-7-5-10-5-4 0-7 3-9 3s-5-3-9-2C6 13 3 20 5 28c1 6 7 16 11 16 3 0 5-2 8-2 4 0 6 2 9 2 4 0 8-7 10-12-2 0-8-3-8-7ZM33 1c-6 0-11 5-11 11 6 0 11-5 11-11Z" />}
    {target === 'android' && <g fill="#57da93"><path d="M2 35a22 22 0 0 1 44 0Z"/><path d="m8 6 7 12M40 6l-7 12" stroke="#57da93" strokeWidth="2.6" strokeLinecap="round"/><circle cx="14" cy="26" r="2.4" fill="#171719"/><circle cx="34" cy="26" r="2.4" fill="#171719"/></g>}
    {target === 'switch' && <g fill="#ff4754"><path d="M21 5h-5a11 11 0 0 0-11 11v16a11 11 0 0 0 11 11h5Z" fill="none" stroke="#ff4754" strokeWidth="3.5"/><circle cx="13.5" cy="17" r="4"/><path fillRule="evenodd" d="M27 3h5a13 13 0 0 1 13 13v16a13 13 0 0 1-13 13h-5ZM36 23a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z"/></g>}
  </svg>;
}

export function EveScene() {
  return <div className={css.scene} aria-hidden="true">
    <svg viewBox="0 0 280 66" fill="none" shapeRendering="crispEdges">
      <defs>
        <linearGradient id="eve-game-dusk" x2="0" y2="1">
          <stop stopColor="#ffc469"/><stop offset="1" stopColor="#f47b20"/>
        </linearGradient>
        <path id="eve-game-star" d="M0-3h1v2h2v1H1v2H0V0h-2v-1h2Z"/>
        <path id="eve-game-cloud" d="M0 0h5v-3h6v-3h9v3h6v3h6v2H0Z"/>
      </defs>
      <g fill="#f47b20"><use href="#eve-game-star" x="88" y="17"/><use href="#eve-game-star" x="196" y="32"/><use href="#eve-game-star" x="37" y="42"/><use href="#eve-game-star" x="163" y="10"/></g>
      <g fill="#ffdbba"><use href="#eve-game-star" x="111" y="29"/><use href="#eve-game-star" x="234" y="20"/><use href="#eve-game-star" x="53" y="23"/></g>
      <path d="M186 6h10v2h4v3h3v4h2v9h-2v4h-4v2h-14v-2h-4v-4h-2v-9h2v-4h2V8h3Z" fill="url(#eve-game-dusk)"/>
      <g fill="#39323a"><use href="#eve-game-cloud" x="60" y="38"/><use href="#eve-game-cloud" x="193" y="27"/></g>
      <path fill="#30272c" d="M6 57h15v-4h10v-2h14v-4h8v-5h9v4h10v4h8v-4h7v-4h6v-4h6v4h5v3h6v4h9v5h28v-9h16v-5h9v-6h7v4h7v6h8v4h15v-4h6v-4h7v-5h6v4h7v5h9v6h7v3h12v4h13v1H6Z"/>
      <path fill="#644031" d="M25 58h23v-4h21v-4h10v4h19v-3h8v-4h6v-3h6v5h6v4h32v-5h18v-4h7v3h9v4h12v3h13v-3h13v4h13v3Z"/>
      <path fill="#b36638" d="M55 58h36v-2h17v-2h17v-2h33v2h23v2h12v2h35v1H55Z"/>
      <path fill="#ffae58" d="M103 53h74v3h-74Z"/>
      <path fill="#f47b20" d="M103 55h74v2h-6v3h-5v2h-52v-2h-5v-3h-6Z"/>
      <path fill="#73371f" d="M110 57h7v2h4v-2h7v3h8v2h-22v-2h-4Zm38 5v-3h5v-2h6v2h6v3Z"/>
    </svg>
    <div className={css.hero}><NoahEveFigure /></div>
  </div>;
}
