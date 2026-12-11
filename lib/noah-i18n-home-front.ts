/**
 * 一覧の先頭（docs/noah/spec-251-first-result.md の 1 章）の文。en / zh-CN / ko / es / ar の順。
 * 鍵は、画面に出す日本語の文そのもの。
 */
export const NOAH_HOME_FRONT_MESSAGES: Record<string, readonly [string, string, string, string, string]> = {
  '登録なし・その場で答えます': [
    'No sign-up · answers right away',
    '无需注册 · 当场回答',
    '가입 없이 · 바로 답해요',
    'Sin registro · responde al momento',
    'دون تسجيل · يجيب فورًا',
  ],
  // カードの札。「紹介」だけだと、lib/noah-i18n-work-share.ts の同じ鍵（人を紹介する、の意味）の訳が使われてしまうので、別の文にする。
  '紹介のみ': ['Listing only', '仅介绍', '소개만', 'Solo referencia', 'للتعريف فقط'],
  'Noah の中では、まだ頼めません。配布元で使えます。': [
    'You can’t use this inside Noah yet. You can use it where it is distributed.',
    '暂时还不能在 Noah 中使用。可以在发布方那里使用。',
    '아직 Noah 안에서는 쓸 수 없어요. 배포처에서 쓸 수 있어요.',
    'Todavía no se puede usar dentro de Noah. Puedes usarlo donde se distribuye.',
    'لا يمكن استخدامه داخل Noah بعد. يمكنك استخدامه من مصدر توزيعه.',
  ],
};
