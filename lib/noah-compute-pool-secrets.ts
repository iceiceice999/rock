// R-noah-compute-pool-06: keys, signed-in sessions and passcodes never reach another person's
// device. The declared scope is checked first; this looks at the input itself, because a
// person can paste a key into a text they believe is public. It returns only yes or no, so no
// part of the value can appear in an error or a log.
//
// Ordinary public text talks about these things too ("Password: 8-16 characters",
// 「トークンはJSON形式」, "Session: Introduction"). So a label alone, a rule about length, or a
// plain word after a label is not a match. Every repeat is bounded: a long input made of
// repeated labels must not make the check slow.
//
// Known limits: this filter alone does not guarantee that no secret ever leaves. It does not see
// - a value in the next row of a CSV, under a header such as "password";
// - a label and its value with only a space between them ("暗証番号 0000");
// - a password of letters only after a Japanese label, or a short one after an English label;
// - a key of a kind that is not listed below and has no label.

// Letters that carry a digit, or a long unbroken run: a random value, not words with hyphens.
const RANDOM = '(?=[A-Za-z0-9_-]{0,200}[0-9]|[A-Za-z0-9]{20})[A-Za-z0-9_-]{12}';
const SEP = '["\']?\\s{0,4}[:=]\\s{0,4}["\'「]?';
// Not a web address, not a word used in forms, and not a length or a date.
const REAL = '(?!https?:|(?:required|optional|protected)\\b)(?![0-9~〜.-]{1,12}\\s{0,2}(?:文字|桁|個|字|回|日|分|年|月|円|種類|characters?|chars?|digits?|letters?|bytes?|bits?))';
const MIXED = '(?=[A-Za-z0-9._~%+/=-]{0,200}[0-9])(?=[A-Za-z0-9._~%+/=-]{0,200}[A-Za-z])';

const SHAPES = [
  /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?-----/u,
  new RegExp(`(?<![A-Za-z0-9])(?:sk-|sk_(?:live|test)_|rk_(?:live|test)_|whsec_|gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|hf_)${RANDOM}`, 'u'),
  /(?<![A-Za-z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![A-Za-z0-9])/u,
  /(?<![A-Za-z0-9])npm_[A-Za-z0-9]{30}/u,
  /(?<![A-Za-z0-9])ya29\.[A-Za-z0-9_-]{20}/u,
  // 文のどこにあっても見つける（^ から読むのは、錨の無い URL の式を作らないため）。
  /^[\s\S]*hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9]{1,40}\/[A-Za-z0-9]{1,40}\/[A-Za-z0-9]{8}/iu,
  // A name and password inside an address: scheme://user:password@host
  /[a-z0-9]:\/\/[^\s/:@]{0,128}:[^\s/@]{1,256}@[^\s]/iu,
  // "Basic Information" is a heading: a capital or digit must come after the first letter.
  /\b[Aa](?:uthorization|UTHORIZATION)["']?\s{0,4}[:=]\s{0,4}["']?[Bb](?:asic|ASIC)\s{1,4}(?=[A-Za-z0-9+/]{1,200}[0-9A-Z=])[A-Za-z0-9+/]{6}/u,
  /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{30}/u,
  /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,2000}\.[A-Za-z0-9_-]{8,8000}\.[A-Za-z0-9_-]/u,
  /\bBearer\s{1,4}(?=[A-Za-z0-9._~+/=-]{0,200}[0-9]|[A-Za-z0-9]{20})[A-Za-z0-9._~+/=-]{12}/iu,
  // A cookie header, or a named session value.
  /\b(?:set-)?cookie\s{0,4}[:=]\s{0,4}["']?[^\s=;,"']{1,128}=[^\s;,"']/iu,
  new RegExp(`\\b(?:session[ _-]?(?:id|token|key)|sessid|phpsessid|jsessionid|connect\\.sid|csrf[ _-]?token)${SEP}(?=[A-Za-z0-9._~%+/=-]{0,200}[0-9])[A-Za-z0-9._~%+/=-]{8}`, 'iu'),
  // Words that name a login value: a short value with a digit, or any longer value.
  new RegExp(`(?<![A-Za-z0-9])(?:password|passwd|passcode|passphrase|(?:api|secret|private)[ _-]?key|secret[ _-]?access[ _-]?key|(?:access|refresh|auth|api|device)[ _-]?token|client[ _-]?secret)${SEP}${REAL}(?:(?=[^\\s"',;]{0,200}[0-9])[^\\s"',;]{4}|[A-Za-z0-9._~+/=!@#$%^&*-]{8})`, 'iu'),
  // `pwd` is also the current folder: a path is not a password.
  new RegExp(`(?<![A-Za-z0-9])pwd${SEP}(?![/~$.\\\\]|[A-Za-z]:)${REAL}(?:(?=[^\\s"',;]{0,200}[0-9])[^\\s"',;]{4}|[A-Za-z0-9._~+=!@#$%^&*-]{8})`, 'iu'),
  // Words with everyday meanings too: only a value that mixes letters and digits.
  new RegExp(`(?<![A-Za-z0-9])(?:token|secret|authorization)${SEP}${REAL}${MIXED}[A-Za-z0-9._~%+/=-]{8}`, 'iu'),
  new RegExp(`(?<![A-Za-z0-9])(?:pin(?:[ _-]?(?:code|number))?|otp|one[ _-]?time[ _-]?(?:code|password)|verification[ _-]?code)${SEP}[0-9]{4,8}(?![0-9A-Za-z.])`, 'iu'),
  new RegExp(`(?:パスワード|パスコード|暗証番号|暗証コード|認証コード|確認コード|合言葉)["']?\\s{0,4}(?:は|[:=])\\s{0,4}[「"']?${REAL}(?=[!-~]{0,200}[0-9])[!-~]{4}`, 'iu'),
  new RegExp(`(?:秘密鍵|APIキー|トークン)["']?\\s{0,4}(?:は|[:=])\\s{0,4}[「"']?${REAL}${MIXED}[A-Za-z0-9._~%+/=-]{8}`, 'iu'),
];

const holds = (value: unknown): boolean => {
  if (typeof value === 'string') {
    // Full-width letters and signs are folded, so 「ｐａｓｓｗｏｒｄ：…」 is seen too. Characters
    // with no width are taken out: they could split a label without anybody seeing it.
    const text = value.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, '');
    return SHAPES.some((shape) => shape.test(text));
  }
  return !!value && typeof value === 'object' && Object.values(value).some(holds);
};

/** Does this lot input hold something shaped like a key, a session or a passcode? */
export const poolInputHoldsSecret = (input: unknown): boolean => holds(input);
