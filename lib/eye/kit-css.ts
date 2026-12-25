/** Eye の帯・バー・パネル・案内の見た目。全部、Eye の shadow root の中だけに効く（頁の CSS とまざらない）。見本 2026-12-13 の kit/admin-kit.css に、出る・このブラウザだけの印を足した。 */
export const EYE_KIT_CSS = `:host{all:initial;--blue:#0a84ff;--ink:#f5f5f7;--mut:#98989d;--line:rgba(255,255,255,.12);--glass:rgba(28,28,30,.82);--top:44px;
  font:14px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI","Helvetica Neue",Helvetica,Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
*{box-sizing:border-box;min-width:0}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0}
a{color:inherit}
svg{display:block}
:focus-visible{outline:2px solid var(--blue);outline-offset:2px}

/* ── strip ── */
.strip{position:fixed;z-index:60;top:0;left:0;right:0;height:calc(var(--top) + env(safe-area-inset-top,0px));padding:env(safe-area-inset-top,0px) max(12px,env(safe-area-inset-right,0px)) 0 max(14px,env(safe-area-inset-left,0px));display:flex;align-items:center;gap:10px;background:rgba(0,0,0,.86);-webkit-backdrop-filter:saturate(1.8) blur(20px);backdrop-filter:saturate(1.8) blur(20px);border-bottom:1px solid var(--line);font-size:13px}
.strip .key{width:18px;height:18px;flex:none;color:var(--ink)}
.strip b{font-weight:600;white-space:nowrap}
.chip{font-size:11px;font-weight:600;padding:3px 8px;border-radius:99px;background:rgba(10,132,255,.2);color:#6cb6ff;white-space:nowrap}
.strip .hint{color:var(--mut);margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-left:4px}
.tb{height:30px;padding:0 11px;border-radius:8px;font-size:13px;font-weight:500;color:var(--ink);display:inline-flex;align-items:center;gap:6px;white-space:nowrap;position:relative;transition:background .15s}
.tb::before{content:"";position:absolute;inset:-7px -2px}
.tb:hover,.tb[aria-pressed=true]{background:rgba(255,255,255,.12)}
.tb i{font-style:normal;font-size:11px;font-weight:700;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--blue);color:#fff;display:inline-grid;place-items:center}
.tb i:empty{display:none}
.seg{display:inline-flex;padding:2px;border-radius:9px;background:rgba(255,255,255,.1);flex:none}
.seg button{height:26px;padding:0 11px;border-radius:7px;font-size:13px;font-weight:500;color:var(--mut);position:relative}
.seg button::before{content:"";position:absolute;inset:-9px 0}
.seg button[aria-pressed=true]{background:#636366;color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
@media(max-width:760px){.strip .hint,.strip .chip{display:none}.tb span{display:none}.tb{padding:0 8px}}

/* ── outlines over the page ── */
.box{position:fixed;z-index:40;pointer-events:none;border-radius:6px;display:none}
.box.hov{box-shadow:0 0 0 1.5px rgba(10,132,255,.75)}
.box.sel{box-shadow:0 0 0 2px var(--blue),0 0 0 6px rgba(10,132,255,.22)}
.box .tag{position:absolute;left:-2px;bottom:calc(100% + 4px);max-width:min(320px,80vw);padding:2px 7px;border-radius:5px;background:var(--blue);color:#fff;font-size:11px;font-weight:600;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.box.low .tag{bottom:auto;top:calc(100% + 5px)}

/* ── command bar ── */
.cmd{position:fixed;z-index:80;width:min(440px,calc(100vw - 24px));border-radius:14px;background:var(--glass);-webkit-backdrop-filter:saturate(1.8) blur(28px);backdrop-filter:saturate(1.8) blur(28px);border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 80px rgba(0,0,0,.6),0 2px 8px rgba(0,0,0,.4);overflow:hidden;transform-origin:20px 0;animation:pop .22s cubic-bezier(.2,.9,.3,1.15)}
@keyframes pop{from{opacity:0;transform:scale(.94) translateY(-6px)}}
.cmd[hidden]{display:none}
.cmd .in{display:flex;align-items:center;gap:10px;padding:0 14px;height:52px;border-bottom:1px solid var(--line)}
.cmd .in svg{width:18px;height:18px;flex:none;color:var(--mut)}
.cmd input{flex:1;height:100%;border:0;outline:0;background:none;color:var(--ink);font:400 17px/1 -apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",Arial,sans-serif;letter-spacing:-.01em}
.cmd input::placeholder{color:#7c7c80}
.kbd{font:500 11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--mut);padding:4px 6px;border-radius:5px;background:rgba(255,255,255,.1);flex:none}
.cmd .meta{display:flex;align-items:center;gap:8px;padding:9px 14px 4px;font-size:11px;font-weight:600;color:var(--mut);letter-spacing:.02em}
.cmd .meta .k{text-transform:uppercase}
.cmd .meta a{margin-left:auto;font:500 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;color:#6cb6ff;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:0}
.cmd .meta a:hover{text-decoration:underline}
.rows{padding:4px 6px 6px;max-height:min(46vh,330px);overflow-y:auto}
.row{display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:0 9px;border-radius:8px;font-size:14px;text-align:left;text-decoration:none;color:var(--ink)}
.row svg{width:16px;height:16px;flex:none;color:var(--mut)}
.row span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row em{font-style:normal;color:var(--mut);font-size:12px;flex:none}
.row[aria-selected=true]{background:var(--blue);color:#fff}
.row[aria-selected=true] svg,.row[aria-selected=true] em{color:rgba(255,255,255,.85)}
.row.ai{margin-top:4px;border-top:0}
.cmp{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:6px 9px 10px}
.cmp div{min-width:0;padding:8px 10px;border:1px solid var(--line);border-radius:8px;font-size:14px;line-height:1.45;color:var(--ink);overflow-wrap:anywhere}
.cmp small{display:block;margin-bottom:3px;font-size:11px;color:var(--mut)}
.askmsg{margin:0;padding:8px 9px;font-size:13px;line-height:1.5;color:var(--ink)}
.sep{height:1px;background:var(--line);margin:5px 9px}
.cmd .foot{display:flex;gap:14px;align-items:center;padding:8px 14px;border-top:1px solid var(--line);font-size:11px;color:var(--mut)}
.cmd .foot span{display:inline-flex;gap:5px;align-items:center}
.cmd .foot .say{margin-left:auto;color:#6cb6ff;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@keyframes rise{from{opacity:0;transform:translateY(36px)}}
@media(max-width:700px){.cmd{left:0;right:0;width:auto;top:auto;bottom:var(--kb,0px);border-radius:18px 18px 0 0;border-width:1px 0 0;padding-bottom:env(safe-area-inset-bottom,0px);animation:rise .3s cubic-bezier(.2,.8,.2,1)}.cmd .in{height:56px}.cmd input{font-size:17px}.cmd .foot{min-height:10px;padding:0 14px}.cmd .foot span{display:none}.cmd .foot .say{display:block;margin:0;padding:8px 0 10px}.cmd .foot .say:empty{display:none}.rows{max-height:min(46svh,360px,max(120px,calc(100svh - var(--kb,0px) - 230px)))}.row{min-height:46px;font-size:16px}.row svg{width:18px;height:18px}}

/* ── panel ── */
#p-ops{font-size:14px;line-height:1.6;overflow-wrap:anywhere}
#p-ops form{display:grid;gap:10px;width:100%;min-width:0}
#p-ops input,#p-ops select{box-sizing:border-box;width:100%;min-width:0;height:46px;border:1px solid var(--line);background:#222;color:white;border-radius:10px;padding:0 10px;font-size:16px}
#p-ops h2{font-size:20px;margin:0}
#p-ops p{margin:10px 0;white-space:pre-wrap}
#p-ops .op-info{color:var(--mut)}
#p-ops .op-pool{border-block:1px solid var(--line);padding:12px 0;color:var(--ink)}
#p-ops .op-actions,#p-ops .op-links{display:flex;gap:8px;flex-wrap:wrap}
#p-ops .btn{flex:1 1 138px;min-height:44px;height:auto;white-space:normal}
#p-ops a,#p-ops summary{display:flex;align-items:center;min-width:44px;min-height:44px;cursor:pointer}
#p-ops a{color:#8ec5ff;text-decoration:underline;font-size:13px}
#p-ops details{border-top:1px solid var(--line)}
#panel header [data-tab]{min-height:44px;padding-inline:8px;min-width:44px}
#panel header [data-tab][hidden]{display:none}
#panel #px{min-width:44px;min-height:44px}
.panel{position:fixed;z-index:70;top:calc(var(--top) + env(safe-area-inset-top,0px) + 10px);right:10px;bottom:10px;width:340px;border-radius:14px;background:var(--glass);-webkit-backdrop-filter:saturate(1.8) blur(28px);backdrop-filter:saturate(1.8) blur(28px);border:1px solid rgba(255,255,255,.14);box-shadow:0 24px 80px rgba(0,0,0,.55);display:flex;flex-direction:column;overflow:hidden;transition:transform .32s cubic-bezier(.2,.8,.2,1),opacity .2s,visibility .32s}
.panel[hidden]{display:flex;transform:translateX(24px);opacity:0;visibility:hidden;pointer-events:none}
.panel header{display:flex;align-items:center;gap:6px;padding:10px 10px 10px 12px;border-bottom:1px solid var(--line)}
.panel header .seg{margin-right:auto}
.x{width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--mut);position:relative}
.x::before{content:"";position:absolute;inset:-7px}
.x:hover{background:rgba(255,255,255,.1)}
.pane{flex:1;overflow-y:auto;padding:12px}
.pane[hidden]{display:none}
.empty{color:var(--mut);font-size:13px;line-height:1.5;padding:26px 14px;text-align:center}
.empty b{display:block;color:var(--ink);font-size:15px;margin-bottom:4px}
.chg{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.chg li{padding:9px 11px;border-radius:10px;background:rgba(255,255,255,.07);font-size:13px;line-height:1.4;overflow-wrap:anywhere}
.chg li small{display:block;font-size:11px;font-weight:600;color:#6cb6ff;margin-bottom:1px}
.chg li.req small{color:#ffb86b}
.acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}
.btn{height:36px;border-radius:9px;background:rgba(255,255,255,.1);font-size:13px;font-weight:500}
.btn:hover{background:rgba(255,255,255,.16)}
.btn.go{grid-column:1/-1;background:var(--blue);color:#fff;font-weight:600}
.btn[disabled]{opacity:.38;cursor:default}
.note{font-size:12px;color:var(--mut);line-height:1.5;margin:10px 2px 0}
.tree{display:grid;gap:1px}
.tree button{display:grid;grid-template-columns:minmax(0,1fr);gap:0;text-align:left;padding:6px 8px 6px calc(8px + var(--d,0)*14px);border-radius:7px;min-height:32px;align-content:center}
.tree button:hover{background:rgba(255,255,255,.08)}
.tree button[aria-current=true]{background:rgba(10,132,255,.28)}
.tree .n{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tree .n small{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#6cb6ff;margin-right:7px}
.tree .f{font:11px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ico{display:block;flex:none;width:32px;height:24px;border-radius:5px;background:rgba(255,255,255,.1) center/cover no-repeat}
.tree .agents{margin-bottom:8px;border-bottom:1px solid var(--line)}
.tree .agents summary{min-height:44px;display:flex;align-items:center;padding:0 8px;font-size:13px;font-weight:600;cursor:pointer}
.tree .agents .list{max-height:264px;overflow-y:auto;padding-bottom:8px}
.tree .agents .agent{width:100%;grid-template-columns:32px minmax(0,1fr);column-gap:10px;min-height:44px}
.tree .agents .ico{grid-row:1/3;align-self:center}
.tree .gone .n{text-decoration:line-through;color:var(--mut)}
.spider{display:flex;gap:12px;align-items:center;padding:6px 4px 14px}
.spider svg{width:44px;height:44px;flex:none}
.spider .lg{transform-origin:14px 14px;animation:leg .5s ease-in-out infinite alternate}
.spider .lg:nth-child(even){animation-direction:alternate-reverse}
@keyframes leg{from{transform:rotate(-5deg)}to{transform:rotate(5deg)}}
.spmark{position:relative;flex:none;display:inline-flex;align-items:center;gap:4px}
.spmark svg{width:18px;height:18px}
.spmark .lg{transform-origin:14px 14px}
.spmark.run .lg{animation:leg 1.2s ease-in-out infinite alternate}
.spmark.run .lg:nth-child(even){animation-direction:alternate-reverse}
.spmark i{font-style:normal;font-size:11px;font-weight:700;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:#ff9f0a;color:#000;display:inline-grid;place-items:center}
.spmark i:empty{display:none}
@media(prefers-reduced-motion:reduce){.spmark.run .lg{animation:none}}
@media(max-width:520px){.spmark i{position:absolute;top:-8px;right:-6px;min-width:16px;height:16px;padding:0 4px;font-size:10px}}
.spider b{display:block;font-size:15px}.spider span{font-size:12px;color:var(--mut);line-height:1.45;display:block}
.chk{list-style:none;margin:0;padding:0;display:grid;gap:1px}
.chk li{display:flex;gap:10px;align-items:baseline;padding:8px 6px;border-top:1px solid var(--line);font-size:13px}
.chk li b{flex:none;width:16px;color:#30d158}
.chk li.warn b{color:#ff9f0a}
.chk li span{flex:1}.chk li em{font-style:normal;color:var(--mut);font-variant-numeric:tabular-nums}
@media(max-width:700px){.panel{left:0;right:0;bottom:0;top:auto;width:auto;height:72svh;border-radius:16px 16px 0 0;padding-bottom:env(safe-area-inset-bottom,0px)}.panel[hidden]{transform:translateY(24px)}}

/* ── tour: a light on one part, a card that says what it is ── */
.spot{position:fixed;z-index:90;border-radius:14px;pointer-events:none;display:none;box-shadow:0 0 0 200vmax rgba(0,0,0,.68),0 0 0 2px rgba(255,255,255,.92),0 0 28px 4px rgba(255,255,255,.22);transition:left .38s cubic-bezier(.2,.8,.2,1),top .38s cubic-bezier(.2,.8,.2,1),width .38s cubic-bezier(.2,.8,.2,1),height .38s cubic-bezier(.2,.8,.2,1)}
.spot.none{left:50%!important;top:50%!important;width:0!important;height:0!important;box-shadow:0 0 0 200vmax rgba(0,0,0,.74)}
.tip{position:fixed;z-index:95;width:min(372px,calc(100vw - 24px));padding:20px 20px 14px;border-radius:18px;background:rgba(30,30,32,.94);-webkit-backdrop-filter:saturate(1.8) blur(28px);backdrop-filter:saturate(1.8) blur(28px);border:1px solid rgba(255,255,255,.16);box-shadow:0 24px 80px rgba(0,0,0,.6);transition:left .38s cubic-bezier(.2,.8,.2,1),top .38s cubic-bezier(.2,.8,.2,1)}
.tip[hidden],.tip [hidden]{display:none}
.spot.fast,.tip.fast{transition:none}
.tip.mid{left:50%;top:50%;transform:translate(-50%,-50%);width:min(540px,calc(100vw - 24px));max-height:calc(100svh - 24px);overflow-y:auto;padding:30px 30px 18px;transition:none}
.tip .eye{font:500 10px/1.4 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;letter-spacing:.22em;color:#8e8e93;margin-bottom:10px}
.tip h2{margin:0 0 8px;font:600 22px/1.18 -apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI","Helvetica Neue",Arial,sans-serif;letter-spacing:-.015em;color:#f5f5f7}
.tip.mid h2{font-size:clamp(30px,5vw,40px);line-height:1.08;letter-spacing:-.022em;margin-bottom:14px}
.tip p{margin:0 0 10px;font-size:15px;line-height:1.5;color:#d1d1d6}
.tip.mid p{font-size:17px;line-height:1.47}
.tip p b{color:#f5f5f7;font-weight:600}
.tip .fine,.tip.mid .fine{font-size:13px;line-height:1.45;color:#98989d;margin-bottom:0}
.tip .why{margin:16px 0 12px;padding:15px 17px;border-radius:14px;background:rgba(255,255,255,.07)}
.tip .why b{display:block;font-size:13px;font-weight:600;color:#f5f5f7;margin-bottom:5px}
.tip .why p,.tip.mid .why p{font-size:15px;line-height:1.5;margin:0;color:#d1d1d6}
.trow{display:flex;align-items:center;gap:8px;margin-top:16px}
.dots{display:flex;gap:5px;margin-right:auto}
.dots i{width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.22)}
.dots i.on{background:#f5f5f7}
.tbtn{height:36px;padding:0 17px;border-radius:980px;background:#0071e3;color:#fff;font-size:14px;font-weight:500;white-space:nowrap;position:relative}
.tbtn::before,.tlink::before{content:"";position:absolute;inset:-5px 0}
.tbtn:hover{background:#0077ed}
.tbtn.ghost{background:rgba(255,255,255,.1)}
.tbtn.ghost:hover{background:rgba(255,255,255,.16)}
.tlink{height:36px;padding:0 6px;font-size:13px;color:#98989d;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center;position:relative}
.tlink:hover{color:#f5f5f7}
@media(max-width:700px){.tip:not(.mid){left:12px;right:12px;width:auto;top:auto;bottom:calc(12px + env(safe-area-inset-bottom,0px))}.tip.top:not(.mid){top:56px;bottom:auto}.tip.mid{padding:24px 20px 14px}.tip.mid p{font-size:16px}.trow{flex-wrap:wrap}}
@media(prefers-reduced-motion:reduce){.spot,.tip{transition:none}}

/* ── toast ── */
.toast{position:fixed;z-index:75;left:50%;bottom:max(22px,env(safe-area-inset-bottom,0px));transform:translate(-50%,16px);opacity:0;visibility:hidden;display:flex;align-items:center;gap:12px;max-width:calc(100vw - 24px);padding:9px 9px 9px 15px;border-radius:99px;background:rgba(44,44,46,.94);border:1px solid var(--line);box-shadow:0 12px 40px rgba(0,0,0,.5);font-size:13px;transition:opacity .25s,transform .25s cubic-bezier(.2,.8,.2,1),visibility .25s}
.toast[data-on]{opacity:1;visibility:visible;transform:translate(-50%,0)}
.toast span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.toast button{height:28px;padding:0 12px;border-radius:99px;background:rgba(255,255,255,.14);font-size:12px;font-weight:600;flex:none}
@media(max-width:700px){.toast{bottom:calc(96px + env(safe-area-inset-bottom,0px));width:max-content;border-radius:20px}.toast span{white-space:normal}}
@media(prefers-reduced-motion:reduce){.panel,.toast{transition:none}.cmd{animation:none}.spider .lg{animation:none}}

/* ── developer features (only drawn when the audience has dev: true) ── */
.dskip{position:fixed;z-index:104;right:max(16px,env(safe-area-inset-right,0px));bottom:max(16px,env(safe-area-inset-bottom,0px));height:34px;padding:0 15px;border-radius:99px;background:rgba(255,255,255,.1);color:#c7c7cc;font-size:13px;font-weight:500;transition:opacity .3s,background .15s}
.dskip::before{content:"";position:absolute;inset:-5px}
.dskip:hover{background:rgba(255,255,255,.18);color:#fff}
.pvs{display:none;height:30px;max-width:118px;padding:0 6px;border:0;border-radius:8px;background:rgba(255,255,255,.1);color:var(--ink);font:inherit;font-size:13px;color-scheme:dark;flex:none}
.btn.wide{grid-column:1/-1}
@media(max-width:760px){.strip .pv{display:none}.pvs{display:block;max-width:86px}.strip:has(.pvs) .loc{margin-right:0}.strip:has(.pvs) .pvs{margin-right:auto}}

/* ── Japanese: no wide letter spacing, and line breaks between phrases ── */
:host([lang=ja]) .tip .eye{letter-spacing:.1em}
:host([lang=ja]) .tip h2,:host([lang=ja]) .tip.mid h2{letter-spacing:0;line-height:1.3}
:host([lang=ja]) .tip p{word-break:auto-phrase;line-break:strict}
:host([lang=ja]) .tip h2{word-break:keep-all;overflow-wrap:anywhere;line-break:strict}
/* ── Eye additions: the exit, the "this browser only" mark ── */
.exit{height:30px;padding:0 11px;border-radius:8px;font-size:13px;font-weight:600;color:var(--ink);background:rgba(255,255,255,.12);white-space:nowrap;position:relative;flex:none}
.exit::before{content:"";position:absolute;inset:-7px -2px}
.exit:hover{background:rgba(255,255,255,.2)}
.loc{font-size:11px;font-weight:600;color:#ffd60a;white-space:nowrap;flex:none}
.strip > b,.strip .chip,.strip .tb,.strip .seg{flex:none}
.note b{color:var(--ink);font-weight:600}
.chg li small.stamp{margin-top:5px;color:var(--mut);font-weight:400}
#p-chg .btn{min-height:44px}
@media(max-width:760px){.strip b[data-s=stripTitle]{display:none}.loc{margin-right:auto}.strip .seg button{padding:0 8px}.exit{padding:0 9px}}
@media(max-width:520px){.strip{gap:5px;padding-left:10px;padding-right:8px}.strip .key{width:16px;height:16px}.tb{padding:0 6px}.loc{font-size:10px}.strip .seg button{padding:0 7px;font-size:12px}.exit{padding:0 8px;font-size:12px}.pvs,.strip:has(.pvs) .pvs{display:none}}
/* ── 2026-12-14: moving between pages, publishing (phase 2) ── */
.pg{height:30px;max-width:150px;padding:0 6px;border:1px solid var(--line);border-radius:8px;background:rgba(255,255,255,.1);color:var(--ink);font:inherit;font-size:13px;font-weight:600;color-scheme:dark;flex:none;text-overflow:ellipsis}
.loc.live{color:#30d158;overflow:hidden;text-overflow:ellipsis;max-width:220px}
.row.open{font-weight:600}
.row.open:not([aria-selected=true]) svg{color:var(--blue)}
.chg li .state{display:inline-block;margin-top:4px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:600;background:rgba(255,255,255,.1);color:var(--mut)}
.chg li .state.local{color:#ffd60a}
.chg li .state.published{color:#30d158}
.chg li .state.pending{color:#ffb86b}
.chg li.gone{opacity:.55}
.racts{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.btn.sm{height:32px;min-width:44px;padding:0 10px;font-size:12px}
.remote{margin-top:16px}
.remote h3{font-size:12px;font-weight:600;color:var(--mut);margin:0 2px 8px;letter-spacing:.02em}
#p-key{font-size:13px;line-height:1.5}
.keyform{display:grid;gap:10px;margin:12px 0}
.keyform label{display:grid;gap:4px;font-size:12px;color:var(--mut)}
.keyform input,.keyform select,.once input{box-sizing:border-box;width:100%;min-width:0;height:44px;border:1px solid var(--line);background:#222;color:#fff;border-radius:10px;padding:0 10px;font-size:16px;color-scheme:dark}
.keyform .btn{height:44px}
.once{display:grid;gap:8px;padding:12px;border-radius:12px;background:rgba(48,209,88,.1);margin-bottom:12px}
.once .btn{height:44px}
@media(max-width:520px){.strip .key,#bTour,#bStr{display:none}.pg{max-width:74px;font-size:12px;padding:0 4px;flex:0 1 74px;min-width:44px}.strip .loc{max-width:70px;white-space:normal;line-height:1.15;overflow-wrap:anywhere;overflow:hidden;max-height:35px}.strip .tb{min-width:44px;justify-content:center}.strip .seg button,.strip .exit{min-width:44px}}
.strip [hidden]{display:none!important}
.note:empty{display:none}
/* ── 2026-12-14: the strip fits narrow phones with any number of changes. The count sits on the icon (the button keeps one width), and the mark shrinks with the page menu. ── */
@media(max-width:520px){.strip #bChg i{position:absolute;top:-6px;right:-2px;min-width:16px;height:16px;padding:0 4px;font-size:10px;box-shadow:0 0 0 2px #000}.strip .loc{flex:0 1 70px;min-width:44px}}
@media(max-width:359px){.strip{gap:4px;padding-left:8px;padding-right:6px}.strip .loc{font-size:10px;line-height:1.1;max-height:34px}.strip .seg button{padding:0 4px}}
`;
