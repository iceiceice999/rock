// インスタ用の縦の見本（案）。リンクのカードは出ないので、画像そのものを投稿する形。
// 使い方: node --experimental-strip-types insta.mjs <Agent>
// 4:5（1080×1350。フィード）と 9:16（1080×1920。ストーリーズ。上 14% と下 35% には字を置かない）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { box, col, row, txt, el, fit, lines, width, character, faceTile, pathOf, render, OUT } from './lib.mjs';
import { agent } from './data.mjs';
import { facts, oneLine } from './types.mjs';

const F = 'Noah JP';
const chevron = (size, color) => el('svg', { width: size * 0.6, height: size, viewBox: '0 0 12 20', style: { display: 'flex' } },
  el('path', { d: 'M2 2 L10 10 L2 18', fill: 'none', stroke: color, 'stroke-width': 3.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

function vertical(a, { W, H, top, bottom, story }) {
  const ch = character(a.id, a.topic), c = ch.pop, PAD = 72;
  const head = fit(a.pain, { boxWidth: W - PAD * 2, maxLines: 3, sizes: [96, 88, 80, 72] });
  const f = facts(a).filter((x) => x.key !== 'checked').slice(0, 3);
  const path = pathOf(a.steps);
  const name = oneLine(a.name, W - PAD * 2 - 240, [56, 48, 42, 36]);
  return col({ width: W, height: H, fontFamily: F, background: `linear-gradient(160deg, ${c.bg1}, ${c.bg2})`, position: 'relative' },
    col({ position: 'absolute', left: PAD, right: PAD, top, bottom },
      row({ justifyContent: 'space-between' },
        txt({ fontSize: 44, fontWeight: 900, color: c.mark, letterSpacing: 1 }, 'Nöah'),
        a.topic === 'other' ? null : txt({ fontSize: 30, fontWeight: 700, color: c.mark, border: `3px solid ${c.mark}`, borderRadius: 999, padding: '4px 22px 7px' }, a.topicLabel)),
      box({ marginTop: story ? 56 : 44 }, lines(head, { fontWeight: 900, color: c.mark, lineHeight: 1.24, letterSpacing: -1 })),
      row({ marginTop: 36, gap: 18, alignItems: 'flex-start' },
        box({ width: 58, height: 58, borderRadius: 29, background: c.blue, alignItems: 'center', justifyContent: 'center', marginTop: 4 }, chevron(28, c.onBlue)),
        box({ width: W - PAD * 2 - 80 }, lines(fit(a.does, { boxWidth: W - PAD * 2 - 80, maxLines: 2, sizes: [46, 42, 38] }), { fontWeight: 700, color: c.mark, lineHeight: 1.36 }))),
      // Agent の札
      row({ marginTop: 48, gap: 30, background: c.card, borderRadius: 36, padding: '28px 32px' },
        faceTile(ch, 180, { radius: 40 }),
        col({ gap: 6 },
          txt({ fontSize: name.size, fontWeight: 900, color: c.mark }, name.text),
          txt({ fontSize: 30, color: c.sub }, a.host),
          row({ marginTop: 8, gap: 10 }, ...f.map((x) => txt({ fontSize: 28, fontWeight: 700, color: c.mark, background: c.dark ? c.g3 : c.bg2, borderRadius: 12, padding: '6px 16px 9px' }, x.text ?? `${x.label} ${x.value}`))))),
      // 成果までの工程
      col({ marginTop: 40, gap: 12 },
        txt({ fontSize: 28, fontWeight: 700, color: c.mark }, '成果まで'),
        row({ gap: 8 },
          ...path.map((s, i) => row({ height: 68, flexGrow: s.kind === 'auto' ? 1.8 : 1, flexBasis: 0, justifyContent: 'center', background: s.kind === 'auto' ? c.blue : c.card,
            borderRadius: i === 0 ? '34px 12px 12px 34px' : 12 }, txt({ fontSize: 27, fontWeight: 700, color: s.kind === 'auto' ? c.onBlue : c.mark }, s.label))),
          row({ height: 68, flexGrow: 1.5, flexBasis: 0, justifyContent: 'center', background: c.blueM, borderRadius: '12px 34px 34px 12px' }, txt({ fontSize: 27, fontWeight: 700, color: c.onM }, '成果が届く')))),
      // 行き先（インスタの投稿のリンクは、多くの人では押せない）
      story
        ? col({ marginTop: 44, alignItems: 'center', gap: 10 },
            txt({ fontSize: 34, fontWeight: 900, color: c.mark }, '下のリンクを押して、つなぐ'),
            el('svg', { width: 40, height: 44, viewBox: '0 0 40 44', style: { display: 'flex' } }, el('path', { d: 'M20 2v34M6 24l14 14 14-14', fill: 'none', stroke: c.mark, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))
        : row({ marginTop: 44, justifyContent: 'space-between' },
            txt({ fontSize: 32, fontWeight: 700, color: c.mark }, 'プロフィールのリンクから、つなぐ'),
            txt({ fontSize: 30, color: c.sub, letterSpacing: 1 }, 'avoado.si/noah'))),
  );
}

mkdirSync(OUT, { recursive: true });
const a = agent(process.argv[2] ?? 'fitcard');
for (const [name, spec] of Object.entries({
  'insta-45': { W: 1080, H: 1350, top: 70, bottom: 60, story: false },
  'insta-916': { W: 1080, H: 1920, top: Math.round(1920 * 0.14) + 10, bottom: Math.round(1920 * 0.35), story: true },
})) {
  const { png } = await render(vertical(a, spec), { width: spec.W, height: spec.H });
  writeFileSync(`${OUT}/${name}-${a.key}.png`, png);
  console.log(`${OUT}/${name}-${a.key}.png`, png.length);
}
