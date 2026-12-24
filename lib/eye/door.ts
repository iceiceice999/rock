/* oxlint-disable */
// @ts-nocheck -- 見本（2026-12-13 の kit/keyhole-door.js）を、そのまま移した数値の描画。型を足すと式が読みにくくなるので、この file だけ型を見ない。
/**
 * 扉の演出（Eye の入口）。小さな光の扉、鍵穴、大きすぎる鍵。押すと鍵が鍵穴に入り、見る人が鍵穴を通り抜ける。
 * WebGL1 の点の shader 1 つと、2 段の光のにじみ。WebGL が無い時・動きを減らす設定の時は、同じ形を線で描いた静止画（drawStill）。
 * 描く物は全部、渡された root（Eye の shadow root）の中。外の通信はしない（字は端末の書体）。
 * makeKeyholeDoor(root, opt) -> { enter(), frame(t, enterAt), dispose() }
 */
export type KeyholeDoor = { enter(): void; frame(t: number, enterAt: number | null): unknown; dispose(): void; info(): unknown; count: number; still(): boolean };
export type KeyholeDoorOptions = { caption?: [string, string]; autoEnterMs?: number; still?: boolean; onReveal?: () => void; onDone?: () => void; [key: string]: unknown };
export function makeKeyholeDoor(root: ShadowRoot | HTMLElement, opt: KeyholeDoorOptions): KeyholeDoor {
  opt = opt || {};
  const doc = document, NS = 'http://www.w3.org/2000/svg', CAPTURE = !!opt.capture;
  const caption = opt.caption || ['MASTER KEY', 'CLICK TO ENTER'];
  const DPR = opt.dpr || Math.min(window.devicePixelRatio || 1, 1.75);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sat = x => clamp(x, 0, 1);
  const smooth = (a, b, x) => { const k = sat((x - a) / (b - a)); return k * k * (3 - 2 * k); };

  /* ── timeline (seconds). t: since the first frame. te: since enter. ── */
  const T = { capOn: 2.0, earliestEnter: 1.7, lockAt: 0.86, holeOpen: [0.86, 1.1], pushFrom: 0.95, pushTo: 2.6, driftTo: 1.9, flashAt: 2.42, fade: [2.35, 2.75], end: 2.78 };
  if (opt.zoomTo) T.pushTo = 2.3;               // the email version stops the push at a set size

  /* ── geometry. Door units: 1 = door height. Origin of door shapes = door centre. ── */
  const KX = 0.205, KY = 0.03;                  // the keyhole's circle centre, from the door centre
  const RK = 0.028;                             // keyhole circle radius, in door heights
  const W0 = 0.5, Y0 = Math.sqrt(1 - W0 * W0), W1 = 0.95, Y1 = 2.7;   // keyhole shape in circle radii: stem from (±W0,Y0) to (±W1,Y1)
  const keyholePoly = (n) => {                  // outline in circle radii, origin = circle centre
    const pts = [], a0 = Math.atan2(Y0, W0), a1 = Math.atan2(Y0, -W0) - Math.PI * 2;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([Math.cos(a), Math.sin(a)]); }
    pts.push([-W1, Y1], [W1, Y1], [W0, Y0]); return pts;
  };
  const inKeyhole = (x, y) => x * x + y * y < 1 || (y >= Y0 && y <= Y1 && Math.abs(x) <= W0 + (W1 - W0) * (y - Y0) / (Y1 - Y0));
  const arc = (cx, cy, r, a0, a1, n) => { const p = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } return p; };
  const archPath = (xh, cy, bot, closed) => { const p = [[-xh, bot], [-xh, cy], ...arc(0, cy, xh, Math.PI, Math.PI * 2, 48).slice(1, -1), [xh, cy], [xh, bot]]; if (closed) p.push([-xh, bot]); return p; };
  const rrect = (x0, y0, x1, y1, r) => [...arc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, 6), ...arc(x1 - r, y0 + r, r, Math.PI * 1.5, Math.PI * 2, 6), ...arc(x1 - r, y1 - r, r, 0, Math.PI * .5, 6), ...arc(x0 + r, y1 - r, r, Math.PI * .5, Math.PI, 6), [x0, y0 + r]];
  const DOOR = [
    archPath(0.30, -0.20, 0.5),                 // frame, outer line
    archPath(0.265, -0.20, 0.5),                // frame, inner line
    archPath(0.14, -0.20, -0.035, true),        // upper panel (arched)
    [[-0.14, 0.075], [0.14, 0.075], [0.14, 0.42], [-0.14, 0.42], [-0.14, 0.075]],  // lower panel
    rrect(KX - 0.042, KY - 0.075, KX + 0.042, KY + 0.135, 0.012),                  // the plate around the keyhole
  ];
  const FLOOR = [[-1.05, 0.5], [1.05, 0.5]];

  /* ── the key's silhouette (same as the existing key), sampled into points ── */
  const KW = 640, KH = 260, TIP = [583 - KW / 2, 0];
  const keyOn = (() => { const kc = doc.createElement('canvas'); kc.width = KW; kc.height = KH; const g = kc.getContext('2d'); g.fillStyle = '#fff';
    g.beginPath(); g.arc(122, 130, 106, 0, Math.PI * 2); g.fill(); g.fillRect(214, 113, 352, 34); g.fillRect(236, 100, 16, 60); g.fillRect(262, 104, 8, 52); g.fillRect(468, 147, 98, 70);
    g.beginPath(); g.arc(566, 130, 17, -Math.PI / 2, Math.PI / 2); g.fill(); g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(122, 130, 52, 0, Math.PI * 2); g.fill(); g.fillRect(494, 186, 14, 40); g.fillRect(524, 168, 14, 60); g.fillRect(552, 196, 20, 30);
    const px = g.getImageData(0, 0, KW, KH).data, on = []; for (let y = 0; y < KH; y += 2) for (let x = 0; x < KW; x += 2) if (px[(y * KW + x) * 4 + 3] > 128) on.push(x, y); return on; })();
  const KEY_SVG = 'M122 24a106 106 0 1 0 0 212 106 106 0 0 0 0-212zm0 54a52 52 0 1 1 0 104 52 52 0 0 1 0-104z M214 113h352a17 17 0 0 1 0 34v70h-14v-21h-14v32h-14v-60h-16v60h-14v-40h-14v9h-12v-50H270v9h-8v-9h-10v13h-16v-13h-22z';

  /* ── layout (CSS px), recomputed on resize ── */
  let W = 1, H = 1, Dh = 1, DC = [0, 0], K0 = [0, 0], KC = [0, 0], Ks = 1, KA = 0, rkPx = 1, Zmax = 100;
  function layout() {
    W = innerWidth; H = innerHeight;
    if (opt.size) { W = opt.size[0]; H = opt.size[1]; }
    Dh = Math.min(H * (opt.doorH || 0.29), W * 1.25);
    DC = [W / 2, H * (opt.doorY || 0.64)];
    K0 = [DC[0] + KX * Dh, DC[1] + KY * Dh];
    const keyW = opt.keyW || Math.min(420, W * 0.76, H * 0.62);
    Ks = keyW / KW; KC = [W / 2, H * (opt.keyY || 0.30)];
    KA = Math.atan2(K0[1] - KC[1], K0[0] - KC[0]);
    rkPx = RK * Dh;
    const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(c => Math.hypot(c[0] - W / 2, c[1] - H / 2)));
    Zmax = opt.zoomTo ? opt.zoomTo / ((Y1 + 1) * rkPx) : 1.45 * far / rkPx;
  }

  /* the view at time te: zoom Z about the keyhole, the keyhole's centre on screen F, the hole's size h (0..1) */
  function view(te) {
    if (te == null || te < 0) return { Z: 1, F: K0, h: 0 };
    if (still) { const g = smooth(0, 0.4, te); return { Z: Math.exp(Math.log(Zmax) * Math.pow(g, 1.4)), F: [K0[0] + (W / 2 - K0[0]) * g, K0[1] + (H / 2 - K0[1]) * g], h: sat(te / 0.08) }; }
    const g = Math.pow(sat((te - T.pushFrom) / (T.pushTo - T.pushFrom)), opt.zoomTo ? 1 : 1.8);
    const gz = opt.zoomTo ? smooth(0, 1, g) : g;
    const dr = smooth(T.pushFrom, T.driftTo, te), cy = opt.zoomTo ? H / 2 - (Y1 - 1) / 2 * opt.zoomTo / (Y1 + 1) : H / 2;   // the email version centres the whole keyhole
    return { Z: Math.exp(Math.log(Zmax) * gz), F: [K0[0] + (W / 2 - K0[0]) * dr, K0[1] + (cy - K0[1]) * dr], h: smooth(T.holeOpen[0], T.holeOpen[1], te) };
  }
  const keyholeD = (F, s) => { const p = keyholePoly(2); const P = ([x, y]) => (F[0] + x * s).toFixed(2) + ' ' + (F[1] + y * s).toFixed(2);
    return 'M' + P([W0, Y0]) + 'A' + s.toFixed(2) + ' ' + s.toFixed(2) + ' 0 1 0 ' + P([-W0, Y0]) + 'L' + P([-W1, Y1]) + 'L' + P([W1, Y1]) + 'Z'; };
  function coverage(v) {
    const s = rkPx * v.Z * v.h; if (s <= 0) return 0; let n = 0, k = 0;
    for (let j = 0; j <= 12; j++) for (let i = 0; i <= 20; i++) { k++; if (inKeyhole((i / 20 * W - v.F[0]) / s, (j / 12 * H - v.F[1]) / s)) n++; }
    return n / k;
  }

  /* ── elements ── */
  const style = doc.createElement('style');
  style.textContent = `
.khd-black{position:fixed;inset:0;z-index:100;width:100%;height:100%;display:block;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent}
.khd-gl{position:fixed;inset:0;z-index:101;width:100%;height:100%;display:block;pointer-events:none}
.khd-fx{position:fixed;inset:0;z-index:102;pointer-events:none}
.khd-fx>div{position:absolute;inset:0}
.khd-veil{background:radial-gradient(130% 100% at 50% 50%,transparent 55%,rgba(0,0,0,.7) 100%)}
.khd-scan{background:repeating-linear-gradient(180deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px);mix-blend-mode:screen}
.khd-cap{position:fixed;z-index:103;left:0;right:0;text-align:center;pointer-events:none;font:500 11px/1.4 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;letter-spacing:.32em;text-indent:.32em;color:#f4f4f4;opacity:0;transition:opacity .5s;white-space:nowrap}
.khd-cap i{display:inline-block;width:22px;height:1px;background:#8a8a8a;vertical-align:middle;margin:0 14px 0 10px}
.khd-cap b{font-weight:500;color:#8a8a8a}
.khd-cap span{animation:khd-blink 1.5s steps(1) infinite}
.khd-cap.on{opacity:1}
.khd-cap.go{opacity:0;transition-duration:.25s}
@keyframes khd-blink{50%{opacity:.4}}
@media(max-width:520px){.khd-cap{font-size:10px;letter-spacing:.26em;text-indent:.26em}.khd-cap i{width:14px;margin:0 9px 0 6px}}
${CAPTURE ? '.khd-cap span{animation:none}.khd-cap{transition:none}' : ''}`;
  const svg = doc.createElementNS(NS, 'svg'); svg.setAttribute('class', 'khd-black'); svg.setAttribute('role', 'button'); svg.setAttribute('tabindex', '0');
  svg.setAttribute('aria-label', (caption[0] + ' — ' + caption[1]).toLowerCase().replace(/^./, c => c.toUpperCase()));
  const mk = (tag, attrs, parent) => { const e = doc.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); (parent || svg).appendChild(e); return e; };
  const black = mk('path', { fill: '#000', 'fill-rule': 'evenodd' });
  const leak = mk('path', { fill: '#fff', opacity: 0 });
  const rims = [[12, .07], [5, .2], [1.6, .85]].map(([w, o]) => mk('path', { fill: 'none', stroke: '#fff', 'stroke-width': w, 'stroke-linejoin': 'round', 'data-w': w, 'data-o': o, opacity: 0 }));
  const stillG = mk('g', { fill: 'none', stroke: '#f4f4f4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const canvas = doc.createElement('canvas'); canvas.className = 'khd-gl';
  const fx = doc.createElement('div'); fx.className = 'khd-fx'; fx.innerHTML = '<div class="khd-veil"></div><div class="khd-scan"></div>';
  const veil = fx.children[0], scan = fx.children[1];
  const cap = doc.createElement('div'); cap.className = 'khd-cap';
  const b = doc.createElement('b'), i = doc.createElement('i'), sp = doc.createElement('span'); b.textContent = caption[0]; sp.textContent = caption[1]; cap.appendChild(b); cap.appendChild(i); cap.appendChild(sp);
  const parts = [style, svg, canvas, fx, cap]; parts.forEach(e => root.appendChild(e));

  /* ── WebGL ── */
  let gl = null, still = !!opt.still, R = null;
  if (!still) { try { R = setupGL(); } catch (e) { R = null; } if (!R) { still = true; canvas.remove(); } }
  else canvas.remove();

  function setupGL() {
    gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: CAPTURE });
    if (!gl) return null;
    /* grains: aP (where), aR (phase, size), aK (kind, extra). kinds: 0 door lines, 1 keyhole, 2 key, 3 floor, 4 ring, 5 streak */
    const cs = opt.count || 1, n = { door: Math.round(2900 * cs), hole: Math.round(950 * cs), key: Math.round(3580 * cs), floor: Math.round(320 * cs), ring: Math.round(420 * cs), streak: Math.round(110 * cs) };
    const N = n.door + n.hole + n.key + n.floor + n.ring + n.streak * 6;
    let seed = 20261213; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const aP = new Float32Array(N * 2), aR = new Float32Array(N * 2), aK = new Float32Array(N * 2); let c = 0;
    const put = (x, y, kind, extra) => { aP[c * 2] = x; aP[c * 2 + 1] = y; aR[c * 2] = rnd() * Math.PI * 2; aR[c * 2 + 1] = 0.3 + rnd() * 0.85; aK[c * 2] = kind; aK[c * 2 + 1] = extra || 0; c++; };
    const along = (lines, count, kind, jit, ox, oy, sc) => {        // spread grains evenly along polylines
      const segs = []; lines.forEach(l => { for (let k = 1; k < l.length; k++) segs.push([l[k - 1], l[k]]); });
      const len = segs.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1])), tot = len.reduce((a, b) => a + b, 0);
      for (let k = 0; k < count; k++) { let r = ((k + rnd()) / count) * tot, s = 0; while (s < segs.length - 1 && r > len[s]) { r -= len[s]; s++; }
        const [a, bb] = segs[s], u = r / (len[s] || 1), nx = -(bb[1] - a[1]) / (len[s] || 1), ny = (bb[0] - a[0]) / (len[s] || 1), o = (rnd() - .5) * jit;
        put(((a[0] + (bb[0] - a[0]) * u + nx * o) * sc + ox), ((a[1] + (bb[1] - a[1]) * u + ny * o) * sc + oy), kind); }
    };
    /* door shapes are stored relative to the keyhole centre, in door heights */
    along(DOOR, n.door, 0, 0.006, -KX, -KY, 1);
    along([keyholePoly(64)], n.hole, 1, 0.09, 0, 0, RK);
    for (let k = 0; k < n.key; k++) { const j = Math.floor(rnd() * (keyOn.length / 2)) * 2; put(keyOn[j] - KW / 2 + rnd() * 2, keyOn[j + 1] - KH / 2 + rnd() * 2, 2); }
    along([FLOOR], n.floor, 3, 0.004, -KX, -KY, 1);
    for (let k = 0; k < n.ring; k++) put(rnd() * Math.PI * 2, k % 2, 4);
    for (let k = 0; k < n.streak; k++) { const a = rnd() * Math.PI * 2, r = 0.05 + Math.pow(rnd(), 0.7) * 0.75, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8; for (let j = 0; j < 6; j++) put(x, y, 5, j); for (let j = 1; j < 6; j++) { aR[(c - j) * 2] = aR[(c - 6) * 2]; aR[(c - j) * 2 + 1] = aR[(c - 6) * 2 + 1]; } }

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = (vs, fs, attrs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; const k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < k; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, nm); } return { p, u }; };

    const P = prog(`
    attribute vec2 aP; attribute vec2 aR; attribute vec2 aK;
    uniform float uT, uTe, uDh, uZ, uKs, uKA, uPx, uFade, uRk, uCalm;
    uniform vec2 uRes, uK0, uF, uKC, uTip;
    uniform float uZs[6];
    varying float b; varying float vS;
    mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
    void main(){
      float kind = aK.x, t = uT, te = uTe;
      float r1 = fract(aR.x * 3.71), r2 = fract(aR.x * 7.13);
      float tw = 1. - .3 * uCalm + .3 * uCalm * sin(t * (1.6 + r2 * 3.4) + aR.x * 13.);
      vec2 jit = vec2(sin(t * 7. + aR.x * 40.), cos(t * 6. + aR.x * 33.)) * uCalm;
      vec2 dir = normalize(vec2(cos(aR.x), sin(aR.x * 1.7)) + .001);
      float sz = uPx * (.5 + aR.y * .6), zs = 1., bb = 0.;
      vec2 p;
      if (kind < 1.5 || (kind > 2.5 && kind < 3.5)) {
        /* the door, the keyhole, the floor: dust gathers onto the lines */
        bool hole = kind > .5 && kind < 1.5, flr = kind > 2.5;
        vec2 rest = uK0 + aP * uDh;
        float d = hole ? .32 + r1 * .36 : flr ? .15 + r1 * .5 : r1 * .42;
        float k0 = smoothstep(d, d + .68, t); k0 = 1. - pow(1. - k0, 3.);
        vec2 far = rest + dir * (150. + r1 * 330.) * (uDh / 260.);
        vec2 q = mix(far, rest, k0);
        float base = hole ? .95 : flr ? .2 * (1. - smoothstep(.12, 1., abs(aP.x + ${KX.toFixed(3)}))) : .34;
        bb = base * k0 * tw + (hole ? .9 : .5) * exp(-pow((t - d - .68) * 7., 2.)) * k0;
        /* the lock gives: the keyhole flashes, the door's lines pulse once */
        bb += (hole ? 2.2 : flr ? .25 : .75) * exp(-pow((te - .9) * 7.5, 2.));
        p = uF + (q - uK0) * uZ + jit * (hole ? .3 : .45);   /* the glitter stays a fraction of a pixel at any zoom */
        zs = pow(uZ, hole ? .42 : .6);
        bb /= pow(uZ, hole ? .22 : .75);
        if (!hole) bb *= 1. - smoothstep(5., 22., uZ);
        if (hole) sz *= 1.15;
      } else if (kind < 2.5) {
        /* the key: gathers, then swings, dives into the keyhole and is gone */
        float d = .7 + r1 * .45;
        float k0 = smoothstep(d, d + .85, t); k0 = 1. - pow(1. - k0, 3.);
        vec2 kp = mix(aP + dir * (300. + r1 * 380.), aP, k0) + jit * .8;
        float th = 0., pr = 0., s = 1., dep = 0., gone = 1.;
        vec2 tipP = uKC + uTip * uKs;
        if (te > 0.) {
          /* swing: the tip turns to point at the keyhole */
          float sw = clamp(te / .36, 0., 1.);
          th = uKA * (1. + 2.2 * pow(sw - 1., 3.) + 1.2 * pow(sw - 1., 2.));
          vec2 T1 = uKC + rot(th) * (uTip * uKs);
          /* travel: the tip goes to the keyhole, the key shrinks as it moves away from the viewer */
          pr = smoothstep(.14, .52, te);
          tipP = mix(T1, uK0, pr);
          s = mix(1., .4, pr);
          /* in: the key slides along its length into the hole, faster and faster, and keeps shrinking */
          float e = pow(clamp((te - .5) / .36, 0., 1.), 1.7);
          dep = e * 600.; s *= mix(1., .3, e);
          gone = 1. - smoothstep(-16., 0., kp.x - uTip.x + dep);
        }
        vec2 rel = (kp - uTip + vec2(dep, 0.)) * uKs * s;
        p = tipP + rot(th) * rel;
        bb = (.26 * k0 * tw + .45 * exp(-pow((t - d - .85) * 8., 2.)) + .22 * pr) * gone;
        bb *= 1. - smoothstep(.86, .92, te);
        sz *= mix(1., .75, pr);
      } else if (kind < 4.5) {
        /* the turn inside the lock: a bright arc runs once round the keyhole, and a ring opens outward */
        float a = aP.x, rr;
        if (aP.y < .5) {
          rr = 2.3 + (r1 - .5) * .25;
          float ph = -1.5708 + 6.2832 * smoothstep(.84, 1.12, te);
          float da = mod(ph - a, 6.2832);
          bb = 2.4 * exp(-da * 1.1) * smoothstep(.82, .87, te) * (1. - smoothstep(1.1, 1.24, te));
        } else {
          float g = smoothstep(.87, 1.4, te);
          rr = 1.4 + g * 9. + (r1 - .5) * .4;
          bb = 1.3 * (1. - g) * step(.87, te);
        }
        p = uF + vec2(cos(a), sin(a)) * rr * uRk * uZ;
        zs = pow(uZ, .5);
      } else {
        /* dust in the air between the viewer and the door: it streaks outward past the viewer at the end */
        int j = int(aK.y + .5);
        float ze = pow(uZs[j], 1.3);
        p = uF + aP * uDh * ze;
        float w = smoothstep(1.85, 2.2, te) * (1. - smoothstep(2.48, 2.72, te));
        bb = (.6 - aK.y * .09) * w * (.5 + .5 * r1);
        zs = 1. + min(ze * .02, 3.);
      }
      b = bb * uFade;
      vS = min(sz * zs, 40.);
      gl_PointSize = vS;
      gl_Position = vec4((p / uRes * 2. - 1.) * vec2(1., -1.), 0., 1.);
    }`, `precision mediump float; varying float b; varying float vS;
    void main(){ float r = length(gl_PointCoord - .5) * 2.; float m = mix(1., 1. - smoothstep(.35, 1., r), smoothstep(2.5, 6., vS)); float a = b * m; gl_FragColor = vec4(vec3(a), a); }`, ['aP', 'aR', 'aK']);
    const QV = `attribute vec2 aP; varying vec2 v; void main(){ v = aP * .5 + .5; gl_Position = vec4(aP, 0., 1.); }`;
    const BR = prog(QV, `precision mediump float; varying vec2 v; uniform sampler2D s; void main(){ vec3 c = texture2D(s, v).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.5, .9, l), 1.); }`, ['aP']);
    const BL = prog(QV, `precision mediump float; varying vec2 v; uniform sampler2D s; uniform vec2 d;
    void main(){ vec3 c = texture2D(s, v).rgb * .227027; c += (texture2D(s, v + d).rgb + texture2D(s, v - d).rgb) * .1945946; c += (texture2D(s, v + d * 2.).rgb + texture2D(s, v - d * 2.).rgb) * .1216216;
      c += (texture2D(s, v + d * 3.).rgb + texture2D(s, v - d * 3.).rgb) * .054054; c += (texture2D(s, v + d * 4.).rgb + texture2D(s, v - d * 4.).rgb) * .016216; gl_FragColor = vec4(c, 1.); }`, ['aP']);
    const CP = prog(QV, `precision mediump float; varying vec2 v; uniform sampler2D s0, s1, s2; uniform float k;
    void main(){ vec3 c = texture2D(s0, v).rgb + k * (texture2D(s1, v).rgb * .9 + texture2D(s2, v).rgb * 1.5); c = min(c, vec3(1.)); gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`, ['aP']);

    const buf = data => { const bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return bf; };
    const bP = buf(aP), bR = buf(aR), bK = buf(aK), bQuad = buf(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
    const target = () => { const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return { t: tx, f: gl.createFramebuffer(), w: 1, h: 1 }; };
    const fit = (r, w, h) => { r.w = Math.max(1, w | 0); r.h = Math.max(1, h | 0); gl.bindTexture(gl.TEXTURE_2D, r.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, r.w, r.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.t, 0); };
    const R0 = target(), A1 = target(), B1 = target(), A2 = target(), B2 = target();
    const quad = (pr, to, tex) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height); gl.useProgram(pr.p); gl.bindBuffer(gl.ARRAY_BUFFER, bQuad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); tex.forEach((tx, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tx.t); }); };
    const blur = (from, mid, r) => { quad(BL, mid, [from]); gl.uniform1i(BL.u.s, 0); gl.uniform2f(BL.u.d, r / from.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); quad(BL, from, [mid]); gl.uniform1i(BL.u.s, 0); gl.uniform2f(BL.u.d, 0, r / from.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    const zs = new Float32Array(6);
    return {
      N,
      resize() { canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); fit(R0, canvas.width, canvas.height); fit(A1, canvas.width / 2, canvas.height / 2); fit(B1, A1.w, A1.h); fit(A2, canvas.width / 6, canvas.height / 6); fit(B2, A2.w, A2.h); },
      draw(t, te, v) {
        gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, R0.f); gl.viewport(0, 0, R0.w, R0.h); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(P.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        [[bP, 2], [bR, 2], [bK, 2]].forEach(([bf, k], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, bf); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 0, 0); });
        const u = P.u, tE = te == null ? -100 : te;
        for (let j = 0; j < 6; j++) zs[j] = view(te == null ? null : te - j * 0.018).Z;
        gl.uniform1f(u.uT, t); gl.uniform1f(u.uTe, tE); gl.uniform1f(u.uDh, Dh); gl.uniform1f(u.uZ, v.Z); gl.uniform1f(u.uKs, Ks); gl.uniform1f(u.uKA, KA);
        gl.uniform1f(u.uPx, (opt.px || 1.6) * DPR); gl.uniform1f(u.uFade, 1 - smooth(T.fade[0], T.fade[1], opt.zoomTo ? -1 : tE)); gl.uniform1f(u.uRk, rkPx); gl.uniform1f(u.uCalm, opt.glitter == null ? 1 : opt.glitter);
        gl.uniform2f(u.uRes, W, H); gl.uniform2f(u.uK0, K0[0], K0[1]); gl.uniform2f(u.uF, v.F[0], v.F[1]); gl.uniform2f(u.uKC, KC[0], KC[1]); gl.uniform2f(u.uTip, TIP[0], TIP[1]);
        gl.uniform1fv(u.uZs, zs);
        gl.drawArrays(gl.POINTS, 0, N); gl.disable(gl.BLEND);
        quad(BR, A1, [R0]); gl.uniform1i(BR.u.s, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        blur(A1, B1, 1.6);
        quad(BL, A2, [A1]); gl.uniform1i(BL.u.s, 0); gl.uniform2f(BL.u.d, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        blur(A2, B2, 1.5); blur(A2, B2, 2.4);
        quad(CP, null, [R0, A1, A2]); gl.uniform1i(CP.u.s0, 0); gl.uniform1i(CP.u.s1, 1); gl.uniform1i(CP.u.s2, 2); gl.uniform1f(CP.u.k, opt.glow == null ? 1 : opt.glow); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      },
      lose() { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); },
    };
  }

  /* the still drawing (reduced motion, or no WebGL): the same door, keyhole and key as glowing lines */
  function drawStill() {
    stillG.innerHTML = ''; if (!still) return;
    const pd = l => 'M' + l.map(([x, y]) => (DC[0] + x * Dh).toFixed(1) + ' ' + (DC[1] + y * Dh).toFixed(1)).join('L');
    const d = DOOR.map(pd).join('');
    [[6, .12], [1.4, .8]].forEach(([w, o]) => mk('path', { d, 'stroke-width': w, opacity: o }, stillG));
    mk('path', { d: pd(FLOOR), 'stroke-width': 1, opacity: .25 }, stillG);
    const kd = keyholeD(K0, rkPx); [[7, .2], [1.8, 1]].forEach(([w, o]) => mk('path', { d: kd, 'stroke-width': w, opacity: o }, stillG));
    mk('path', { d: KEY_SVG, fill: '#f4f4f4', stroke: 'none', 'fill-rule': 'evenodd', opacity: .9, transform: `translate(${KC[0] - KW / 2 * Ks} ${KC[1] - KH / 2 * Ks}) scale(${Ks})`, style: 'filter:drop-shadow(0 0 10px rgba(255,255,255,.35))' }, stillG);
  }

  function resize() {
    layout(); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (R) R.resize(); drawStill();
    cap.style.top = Math.round(DC[1] + Dh * 0.5 + Math.max(22, Dh * 0.1)) + 'px';
    last = null;
  }

  /* ── one frame: everything is a function of (t, enterAt) ── */
  let last = null, revealed = false, finished = false, entered = null;
  function frame(t, enterAt) {
    const te = enterAt == null ? null : t - enterAt, v = view(te);
    const s = rkPx * v.Z * v.h;
    black.setAttribute('d', `M0 0H${W}V${H}H0Z` + (s > 0.05 ? keyholeD(v.F, s) : ''));
    const rimA = s > 0.05 ? sat(v.h * 1.4) * (1 - (still ? smooth(0.25, 0.42, te) : smooth(T.fade[0] - 0.15, T.fade[1] - 0.1, opt.zoomTo ? -1 : te))) : 0;
    const kd = s > 0.05 ? keyholeD(v.F, s) : 'M0 0';
    rims.forEach(r => { r.setAttribute('d', kd); r.setAttribute('opacity', (+r.dataset.o * rimA * (opt.rim == null ? 1 : opt.rim)).toFixed(3)); r.setAttribute('stroke-width', (+r.dataset.w * Math.min(1 + v.Z * 0.03, 3.5)).toFixed(2)); });
    /* light through the keyhole: bright when the lock gives, then a brief brightening as the page fills the view (inside the hole only) */
    const fl = te == null || still || opt.zoomTo ? 0 : 0.16 * Math.exp(-Math.pow((te - T.flashAt) * 6, 2));
    leak.setAttribute('d', kd); leak.setAttribute('opacity', te == null || still ? 0 : Math.max(0.55 * (opt.leak == null ? 1 : opt.leak) * v.h * (1 - smooth(1.0, 1.7, te)), fl).toFixed(3));
    if (R) R.draw(t, te, v);
    if (still) stillG.setAttribute('opacity', te == null ? 1 : (1 - smooth(0, 0.22, te)).toFixed(3));
    const ov = te == null ? 1 : 1 - (still ? smooth(0, 0.35, te) : smooth(1.35, 2.3, te));
    veil.style.opacity = ov; scan.style.opacity = ov;
    cap.classList.toggle('on', t >= (still ? 0 : T.capOn)); cap.classList.toggle('go', te != null);
    const cov = te == null ? 0 : coverage(v);
    if (!revealed && cov >= 0.6) { revealed = true; if (opt.onReveal) opt.onReveal(); }
    const endAt = still ? 0.45 : T.end;
    if (!finished && te != null && te >= endAt && !opt.zoomTo) { finished = true; if (!revealed) { revealed = true; if (opt.onReveal) opt.onReveal(); } if (!CAPTURE) dispose(); if (opt.onDone) opt.onDone(); }
    last = { t, te, Z: v.Z, F: v.F, h: v.h, cov, K0: K0.slice(), rk: rkPx };
    return last;
  }

  /* ── live loop, input, auto-enter ── */
  let raf = 0, t0 = 0, disposed = false, autoT = 0;
  const now = () => (performance.now() - t0) / 1000;
  function enter() { if (entered != null || disposed) return; entered = still ? Math.max(now(), 0) : Math.max(now(), T.earliestEnter); }
  const onKey = e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); enter(); } };
  const onResize = () => { if (!disposed) resize(); };
  function dispose() {
    if (disposed) return; disposed = true; cancelAnimationFrame(raf); clearTimeout(autoT);
    removeEventListener('keydown', onKey); removeEventListener('resize', onResize);
    if (R) R.lose(); parts.forEach(e => e.remove());
  }
  svg.addEventListener('click', enter);
  addEventListener('resize', onResize);
  resize();
  if (!CAPTURE) {
    addEventListener('keydown', onKey);
    try { svg.focus({ preventScroll: true }); } catch (e) {}
    let first = true;
    const loop = () => { if (disposed) return; if (first) { first = false; t0 = performance.now(); } const t = now(); frame(t, entered); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    if (opt.autoEnterMs !== 0) autoT = setTimeout(enter, opt.autoEnterMs || 9000);
  } else frame(0, null);
  return { enter, frame, dispose, info: () => last, count: R ? R.N : 0, still: () => still };
}
