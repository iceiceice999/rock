/**
 * 画面の「時代」（作業票 280。docs/noah/pass-cabin-ark-20261213.md の 3 章）。
 * showa は昭和のパソコン（無料の画面）、2027 は今の Noah の画面そのまま。変えるのは見た目と並びだけで、機能は消さない。
 */
export type NoahEra = 'showa' | '2027';

/** 同じタブで選んだ値の保存先（sessionStorage）の鍵。app/noah/layout.tsx の最初の script も同じ鍵を使う（試験が同じ事を確かめる）。 */
export const NOAH_ERA_STORAGE_KEY = 'noah-era';

/** 知らない値は無視する（null）。 */
export function parseNoahEra(value: unknown): NoahEra | null {
  return value === 'showa' || value === '2027' ? value : null;
}

/**
 * 時代の決め方。
 * 1. 住所の ?era=（param）  2. 同じタブで前に選んだ値（saved）  3. 切り替えが開いていて（splitOpen）、有料でない人（paid が偽）は showa  4. それ以外は 2027。
 */
export function noahEra({ param, saved, splitOpen, paid }: { param?: string | null; saved?: string | null; splitOpen: boolean; paid: boolean }): NoahEra {
  return parseNoahEra(param) ?? parseNoahEra(saved) ?? (splitOpen && !paid ? 'showa' : '2027');
}

/**
 * 最初の HTML で <html data-noah-era> を付ける小さな script（ちらつきを避ける）。住所の ?era= と sessionStorage だけを見る。
 * 設定と有料の分（splitOpenUnpaid）は、サーバーが値として埋める。何も決まらない時は印を付けない。
 */
export function noahEraFirstPaintScript(splitOpenUnpaid: boolean): string {
  return `try{var e=new URLSearchParams(location.search).get('era');if(e!=='showa'&&e!=='2027'){e=null;try{e=sessionStorage.getItem(${JSON.stringify(NOAH_ERA_STORAGE_KEY)})}catch(x){}}if(e!=='showa'&&e!=='2027')e=${splitOpenUnpaid ? "'showa'" : 'null'};if(e)document.documentElement.dataset.noahEra=e}catch(e){}`;
}
