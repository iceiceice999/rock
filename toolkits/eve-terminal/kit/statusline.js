// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A status line for coding agents: a spinner, the model, how much of your plan is used and when it resets, and how full the context is.
// Works where the agent runs a command for its status line and hands it JSON: Claude Code, Grok Build, and the Antigravity CLI.
// Set it up: cli-kit statusline --setup          shows the few lines to add to each agent's settings
// Try it:    cli-kit statusline --demo           one line from sample numbers
// In code:   const { statusline } = require('./statusline.js'); const line = statusline(data, { width: 80 })
//
// The agent sends what it knows, and the line shows only that: no plan numbers means no meter, and the cost shows in its place.
// The spinner moves one step each time the agent asks for the line again. In Claude Code, "refreshInterval": 1 keeps it moving.
// Pick another spinner by name: cli-kit statusline streaming
(function () {
  const num = v => (typeof v === 'number' && isFinite(v) ? v : null), pct = v => (num(v) === null ? null : Math.max(0, Math.min(100, v)));
  const until = s => { s = Math.max(0, Math.floor(s)); return 'resets in ' + (s >= 86400 ? Math.floor(s / 86400) + ' d ' + Math.floor(s % 86400 / 3600) + ' h' : s >= 3600 ? Math.floor(s / 3600) + ' h ' + Math.floor(s % 3600 / 60) + ' m' : s >= 60 ? Math.floor(s / 60) + ' m' : s + ' s'); };
  const money = cost => { const cents = Math.floor(Math.max(0, cost) * 100 + .5); return '$' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0'); };

  // what the agent sent, whichever agent it was: { model, plan, resets, context, cost, width }
  // plan and context are percents used, resets is seconds from now, cost is dollars; anything it did not send is null
  function read(data, now = Date.now() / 1000) {
    const d = data && typeof data === 'object' ? data : {}, model = d.model && typeof d.model === 'object' ? d.model.display_name || d.model.id : typeof d.model === 'string' ? d.model : null;
    let plan = null, resets = null;
    // Claude Code: rate_limits.five_hour and .seven_day, each { used_percentage, resets_at }. The fuller one is the one that matters.
    for (const w of Object.values(d.rate_limits && typeof d.rate_limits === 'object' ? d.rate_limits : {})) { const used = pct(w && w.used_percentage); if (used !== null && (plan === null || used > plan)) { plan = used; resets = num(w.resets_at) === null ? null : w.resets_at - now; } }
    // Antigravity CLI: quota, a few buckets of { remaining_fraction, reset_in_seconds }. The emptiest one is the one that matters.
    for (const b of Object.values(d.quota && typeof d.quota === 'object' ? d.quota : {})) { const left = num(b && b.remaining_fraction); if (left === null) continue; const used = pct((1 - left) * 100); if (plan === null || used > plan) { plan = used; resets = num(b.reset_in_seconds); } }
    const cw = d.context_window && typeof d.context_window === 'object' ? d.context_window : {}, cost = d.cost && typeof d.cost === 'object' ? d.cost : {};
    return { model: model ? String(model) : null, plan, resets, context: pct(cw.used_percentage), cost: num(cost.total_cost_usd) !== null ? cost.total_cost_usd : num(cost.total_usd), width: num(d.terminal_width) };
  }

  // the line as [text, tone] pieces: 0 is plain, 1 is dim, and green, yellow, and red are colors
  function pieces(data, { now = Date.now() / 1000, spinner = 'thinking', width } = {}) {
    const r = read(data, now), frames = (require('./spinners.json')[spinner] || require('./spinners.json').thinking).frames, dot = [' · ', 1];
    const max = Math.max(20, Math.floor(num(width) !== null ? width : r.width !== null ? r.width : 80)), parts = [];
    parts.push({ keep: 9, p: [[frames[Math.floor(now) % frames.length], 0], [' ' + (r.model || 'agent'), 0]] });
    if (r.plan !== null) {
      const used = Math.floor(r.plan + 1e-9), tone = used > 80 ? 'red' : used > 50 ? 'yellow' : 'green', full = Math.max(0, Math.min(10, Math.floor(r.plan / 10 + .5)));
      parts.push({ keep: 3, p: [dot, ['█'.repeat(full), tone], ['░'.repeat(10 - full), 1]] });
      parts.push({ keep: 8, p: [[' ' + used + '%', tone]], glue: true });
      if (r.resets !== null && r.resets > 0) parts.push({ keep: 1, p: [dot, [until(r.resets), 1]] });
    } else if (r.cost !== null) parts.push({ keep: 8, p: [dot, [money(r.cost), 0]] });
    if (r.context !== null) parts.push({ keep: 2, p: [dot, ['context ' + Math.floor(r.context + 1e-9) + '%', 1]] });
    // too wide for the window: the least needed part goes first
    const size = () => parts.reduce((a, x) => a + x.p.reduce((b, q) => b + [...q[0]].length, 0), 0);
    while (size() > max && parts.length > 1) { const low = Math.min(...parts.slice(1).map(x => x.keep)); parts.splice(parts.findIndex((x, i) => i && x.keep === low), 1); }
    // a percent with no bar in front of it still needs its dot
    const out = []; parts.forEach((x, i) => { if (x.glue && parts[i - 1].keep !== 3) out.push(dot, [x.p[0][0].trim(), x.p[0][1]]); else out.push(...x.p); });
    return out;
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'], yellow: ['\x1b[33m', '\x1b[39m'], red: ['\x1b[31m', '\x1b[39m'] };
  // the line as text, ready to print
  function statusline(data, options = {}) { return pieces(data, options).map(([s, tone]) => (options.color === false || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''); }

  const DEMO = { model: { display_name: 'Fable 5.2' }, context_window: { used_percentage: 31 }, cost: { total_cost_usd: 0.42 }, rate_limits: { five_hour: { used_percentage: 41, resets_at: 8043 }, seven_day: { used_percentage: 22, resets_at: 400000 } } };
  const SETUP = `Claude Code: add to ~/.claude/settings.json

  "statusLine": { "type": "command", "command": "cli-kit statusline", "refreshInterval": 1 }

Grok Build: add to ~/.grok/config.toml, then start Grok again

  [ui.status_line]
  type = "command"
  command = "cli-kit statusline"
  refresh_interval = 1

Antigravity CLI: add to ~/.gemini/antigravity-cli/settings.json

  "statusLine": { "type": "command", "command": "cli-kit statusline" }

Codex takes a status line only through its experimental provider, OpenCode through a plugin, and T3 Code not at all, so they are not here yet.`;

  // Claude Code tells only its status line how much of the session limit is used, so the last word is kept here for cli-kit xray: a percent and a time, nothing else
  const limitsFile = () => { throw Error('Unavailable in Eve'); };
  function keep(d) { throw Error('Unavailable in Eve'); }

  function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  if (typeof module !== 'undefined') {
    module.exports = { statusline, statuslinePieces: pieces, statuslineRead: read, limitsFile, main };

  }
})();
