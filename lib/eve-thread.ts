import type { EveOneTapView } from './eve-one-tap.ts';

/** Eve の糸の形。輪＝待っている・ひし形＝考えている・組んだ形＝組んでいる・たまご＝試験に通って、できた。 */
export type EveThreadShape = 'ring' | 'diamond' | 'woven' | 'egg';

/** 今の状態から、形を 1 つ決める。終わっていない工程を、できた形で見せない。止まった時は、ほどけて輪に戻る。 */
export function eveThreadShape(now: { tap?: Pick<EveOneTapView, 'done' | 'state'> | null; busy?: boolean; plan?: boolean }): EveThreadShape {
  if (now.tap) {
    const { done, state } = now.tap;
    if (['stopped', 'full', 'ended'].includes(state)) return 'ring';
    return done >= 4 ? 'egg' : done >= 2 ? 'woven' : 'diamond';
  }
  if (now.busy) return 'diamond';
  return now.plan ? 'woven' : 'ring';
}
