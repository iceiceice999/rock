// モデルを選んだ理由の1行。例題で測った結果か、決めた順かを、必ず言葉で分ける（R-eve-engine-router-04）。
export type EngineBasis = 'measured' | 'preference';
export const ENGINE_BASIS_TEXT: Readonly<Record<EngineBasis, string>> = Object.freeze({
  measured: '例題で測った結果で選択',
  preference: '決めた順で選択（例題では測っていない）',
});
export const engineReason = (basis: EngineBasis, detail = '') =>
  ENGINE_BASIS_TEXT[basis] + (detail ? '。' + detail : '');
