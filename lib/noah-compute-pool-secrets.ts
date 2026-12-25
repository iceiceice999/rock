import { containsSecret } from './decision/digest.ts';

// R-noah-compute-pool-06: keys, signed-in sessions and passcodes never reach another person's
// device. The declared scope is checked first; this looks at the input itself, because a
// person can paste a key into a text they believe is public. It returns only yes or no, so no
// part of the value can appear in an error or a log.

const FIXED = [
  /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/u,
  /(?<![A-Za-z0-9])(?:sk-|sk_(?:live|test)_|rk_(?:live|test)_|whsec_|gh[pousr]_|github_pat_|glpat-|xox[abprs]-|hf_)[A-Za-z0-9_-]{12,}/u,
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9])/u,
  /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{30,}/u,
  /(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/u,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/iu,
  // A cookie header, or a named session value.
  /\b(?:set-)?cookie\s*[:=]\s*["']?[^\s=;,"']+=[^\s;,"']+/iu,
  /\b(?:session(?:[ _-]?id)?|sessid|phpsessid|jsessionid|connect\.sid|csrf[ _-]?token)\s*[:=]\s*["']?[A-Za-z0-9._~%+/=-]{8,}/iu,
];
// A label followed by its value. A label alone ("パスワードの決め方") is ordinary public text.
const LABELLED = [
  /\b(?:password|passwd|passcode|passphrase|pin(?:[ _-]?code)?|otp|api[ _-]?key|(?:access|refresh|auth|device)[ _-]?token|token|client[ _-]?secret|secret(?:[ _-]?key)?)\s*["']?\s*[:=]\s*["']?(?=[^\s"',;]*[0-9])[^\s"',;]{4,}/iu,
  /(?:パスワード|パスコード|暗証番号|暗証コード|認証コード|確認コード|秘密鍵|合言葉|APIキー|アクセストークン|トークン)\s*(?:は|[:=])\s*[「"']?[A-Za-z0-9!-/:-@[-`{-~]{4,}/u,
];

const texts = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) texts(item, out);
  else if (value && typeof value === 'object')
    for (const item of Object.values(value)) texts(item, out);
  return out;
};

/** Does this lot input hold something shaped like a key, a session or a passcode? */
export function poolInputHoldsSecret(input: unknown): boolean {
  return texts(input).some((raw) => {
    // Full-width letters and signs are folded, so 「ｐａｓｓｗｏｒｄ：…」 is seen too.
    const text = raw.normalize('NFKC');
    return (
      containsSecret(text) ||
      FIXED.some((pattern) => pattern.test(text)) ||
      LABELLED.some((pattern) => pattern.test(text))
    );
  });
}
