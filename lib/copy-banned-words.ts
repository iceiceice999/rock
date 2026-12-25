/**
 * 画面と広告に出さない言葉のうち、考え方（philosophy）の主題の分（W-philosophy-4）の入口。
 * 言葉と、引用・打ち消しの扱いは、ここには書かない。一覧は scripts/check-noah-wording.mjs の WORDING_RULES の 1 つだけ。
 * （`npm run repository:check` が .ts を読めない Node でも動くように、本体を .mjs に置く。）
 */
export { COPY_BANNED_RULES, findCopyBanned } from '../scripts/check-noah-wording.mjs';
