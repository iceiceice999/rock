/**
 * 外の権利元のキャラクターの許諾（R-noah-character-06・13）。純関数だけ。
 * 自社（avokado）ではない物は、許諾の記録の番号と、使ってよい期限が無ければ、載せられない。
 * 期限が切れたら、新しく引けない。もう持っている人の扱いは許諾の契約で決まるので、載せる前に docs/services/noah-characters.md に書く。
 */
export const NOAH_OWN_HOLDER = 'avokado';
export type NoahCharacterLicense = {
  /** 許諾の記録の番号。 */
  record: string;
  /** この日（UTC）の終わりまで使ってよい。YYYY-MM-DD。 */
  until: string;
};
type Held = { holder: string; license?: NoahCharacterLicense };

/** 期限の日の終わり（UTC）。記録が無い・形が違う・無い日付の時は null。 */
function licensedUntil(license: NoahCharacterLicense | undefined) {
  if (!license || typeof license.record !== 'string' || !license.record.trim() || typeof license.until !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(license.until)) return null;
  const start = Date.parse(`${license.until}T00:00:00Z`);
  return Number.isFinite(start) && new Date(start).toISOString().slice(0, 10) === license.until ? start + 86_400_000 : null;
}

/** 載せてよい（自社の物か、許諾の番号と期限がある物）。 */
export const noahCharacterListed = (character: Held) => character.holder === NOAH_OWN_HOLDER || licensedUntil(character.license) !== null;

/**
 * 置いてはいけない絵の道（R-noah-character-13）。空なら合格。
 * files は、キャラクターの絵の置き場所にある全部のファイル（data の image と同じ形の道）。
 * 落とす物: どのキャラクターの物か分からないファイルと、許諾の記録の無い外のキャラクターの絵（ファイルがまだ無くても、データが指していれば落とす）。
 * 絵の中身は見ない。自社の名前で載せた「似せた絵」は、人が見て確かめる。
 */
export function noahUnlicensedArt(files: readonly string[], characters: readonly (Held & { image: string })[]) {
  const refused = new Set(characters.filter((character) => !noahCharacterListed(character)).map((character) => character.image));
  const known = new Set(characters.map((character) => character.image));
  return [...new Set([...refused, ...files.filter((file) => !known.has(file))])];
}

/** at の時に、新しく引いてよい。 */
export function noahCharacterDrawable(character: Held, at: number) {
  if (character.holder === NOAH_OWN_HOLDER) return true;
  const until = licensedUntil(character.license);
  return until !== null && at < until;
}
