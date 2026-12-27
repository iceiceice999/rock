// 糸が形を変え、担当の仕事が終わった時だけ、たまごからキャラクターが出る（2026-12-13 と 2026-12-28 の本人の依頼）。
// 終わっていない工程を、終わったように見せない。動きを減らす設定の時は、形だけを替える。
import NoahCharacterTile from '../components/noah-character';
import { noahPinTopic } from '../lib/noah-pins';
import { noahSpeciesCharacterOf } from '../lib/noah-species';

export type Stage = 'wait' | 'design' | 'build' | 'born' | 'failed';
const shapes = {
  ring: 'M60 18c26 0 42 18 42 42s-18 42-42 42-42-18-42-42 16-42 42-42',
  diamond: 'M60 12 104 60 60 108 16 60Z M60 34 84 60 60 86 36 60Z',
  weave:
    'M20 38c16-22 32 22 48 0s22-8 32 0 M20 60c16-22 32 22 48 0s22-8 32 0 M20 82c16-22 32 22 48 0s22-8 32 0 M38 22c-14 14 14 28 0 42s-8 22 0 34 M62 22c-14 14 14 28 0 42s-8 22 0 34 M86 22c-14 14 14 28 0 42s-8 22 0 34',
  egg: 'M60 12c22 0 38 32 38 56s-16 40-38 40-38-16-38-40 16-56 38-56',
};
const shapeOf = { wait: 'ring', design: 'diamond', build: 'weave', born: 'egg', failed: 'ring' } as const;

export function EveThread({ stage, name = '', summary = '', money = false }: { stage: Stage; name?: string; summary?: string; money?: boolean }) {
  const born = stage === 'born';
  return (
    <div className="thread" data-stage={stage} aria-hidden={!born}>
      <svg viewBox="0 0 120 120" key={shapeOf[stage]}>
        <path d={shapes[shapeOf[stage]]} pathLength={100} />
        {born && <path className="crack" d="M24 66l12-9 10 10 12-11 12 11 11-10 14 9" pathLength={100} />}
      </svg>
      {born && (
        <span className="hatch">
          <NoahCharacterTile
            character={noahSpeciesCharacterOf(name, money ? 'money' : noahPinTopic(name, summary))}
            motion="hop"
            size="page"
            label={name + 'のキャラクター'}
          />
        </span>
      )}
    </div>
  );
}
