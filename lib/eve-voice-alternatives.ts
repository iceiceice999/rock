// 聞き違えやすい語を同列に並べる。どれを採るかはこの辞書では決めない。
const words: Record<string, string[][]> = {
  ja: [
    ['会', '合', '遭'], ['買', '飼'], ['書', '描'], ['取', '撮', '採'], ['乗', '載'],
    ['開議', '会議', '懐疑'], ['確認', '各人'], ['校正', '構成', '公正'], ['仕様', '使用'],
    ['制作', '製作'], ['資料', '試料'], ['承認', '証人'], ['対象', '対照', '対称'],
    ['回答', '解答'], ['以外', '意外'], ['機会', '機械'], ['機能', '昨日'],
    ['公園', '講演', '公演'], ['保証', '保障', '補償'], ['期間', '機関'], ['移動', '異動'],
    ['開放', '解放'], ['検討', '健闘'], ['変換', '返還'], ['依頼', '以来'],
  ],
  en: [
    ['there', 'their', "they're"], ['flower', 'flour'], ['sea', 'see'], ['write', 'right'],
    ['hear', 'here'], ['meet', 'meat'], ['your', "you're"], ['weather', 'whether'],
    ['wear', 'where'], ['brake', 'break'], ['piece', 'peace'], ['allowed', 'aloud'],
  ],
  zh: [['会议', '回忆'], ['反映', '反应'], ['必须', '必需'], ['权利', '权力'], ['登录', '登陆'], ['检查', '检察']],
  ko: [['결재', '결제'], ['개발', '계발'], ['반드시', '반듯이'], ['이따가', '있다가']],
  es: [['hecho', 'echo'], ['vaya', 'valla', 'baya'], ['tubo', 'tuvo'], ['ola', 'hola'], ['casa', 'caza'], ['vez', 'ves']],
  ar: [['حظر', 'حضر'], ['ظل', 'ضل'], ['صوت', 'سوط'], ['السفر', 'الصفر']],
};

// 活用する語は語幹だけを候補にし、後ろの送り仮名を残す。
const endings: Record<string, RegExp> = {
  会: /^[わいうえおっ]/u, 買: /^[わいうえおっ]/u, 書: /^(?:[かきくけこ]|い[たて])/u,
  取: /^[らりるれろっ]/u, 乗: /^[らりるれろっ]/u,
};
const protectedText = /(?:https?:\/\/|www\.|[\p{L}\p{N}_.%+-]{1,64}@|(?:[\w-]{1,63}\.)+[a-z]{2,}\b|[@#])[^\s「」、。！？]*|`[^`]*`/iu;

function dictionary(language: string, groups: string[][]) {
  const variants = new Map<string, string[]>();
  const inflections = new Map<string, RegExp>();
  for (const group of groups) {
    for (const word of group) {
      variants.set(word, group.filter(other => other !== word));
      if (language === 'ja' && endings[group[0]]) inflections.set(word, endings[group[0]]);
    }
  }
  if (language === 'ja') {
    variants.set('かいはつ', ['開発']);
    variants.set('かいぎ', ['会議']);
    variants.set('こうせい', ['校正', '構成', '公正']);
  }
  const keys = Array.from(variants.keys()).sort((a, b) => b.length - a.length).join('|').replaceAll("'", "['’]");
  const pattern = new RegExp(protectedText.source + '|(' + keys + ')', 'giu');
  return { variants, inflections, pattern };
}
const dictionaries = new Map(Object.entries(words).map(([language, groups]) => [language, dictionary(language, groups)]));

/** 各候補が変えるのは原文中の一か所。別の候補と組み合わせない。 */
export function voiceAlternatives(raw: string, language: string): string[] {
  const locale = language.trim().toLowerCase().split(/[-_]/u, 1)[0];
  const dict = dictionaries.get(locale);
  if (!dict || !raw || raw.length > 3000) return [];
  const suggestions = new Set<string>();
  const spaced = locale === 'en' || locale === 'es' || locale === 'ar';
  for (const match of raw.matchAll(dict.pattern)) {
    const word = match[1];
    if (!word) continue;
    const key = word.toLowerCase().replace('’', "'");
    const before = raw.slice(0, match.index), after = raw.slice(match.index + word.length);
    if (spaced) {
      if (/[\p{L}\p{N}\p{M}_'’-]$/u.test(before) || /^[\p{L}\p{N}\p{M}_'’-]/u.test(after)) continue;
    } else if (/(?:[\p{N}a-z_]|株式会社)$/iu.test(before) || /^(?:[\p{N}a-z_]|さん|様|氏|株式会社)/iu.test(after)) continue;
    const ending = dict.inflections.get(key);
    if (ending && !ending.test(after)) continue;
    const upper = word === word.toUpperCase();
    const title = !upper && word !== word.toLowerCase();
    if (title && (!/^\p{Lu}\p{Ll}+$/u.test(word.replace(/['’]/gu, '')) || /[^.!?¿¡\s]\s*$/u.test(before))) continue;
    for (const other of dict.variants.get(key) ?? []) {
      const replacement = upper ? other.toUpperCase() : title ? other[0].toUpperCase() + other.slice(1) : other;
      if (replacement !== word) suggestions.add(before + replacement + after);
      if (suggestions.size === 6) return Array.from(suggestions);
    }
  }
  return Array.from(suggestions);
}
