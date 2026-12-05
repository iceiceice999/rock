// This is a checked copy of the canonical legal prose. Keep the source Markdown
// in docs/noah/terms-compute-sharing.md; the focused test compares this string
// with the section below the document separator.
export const COMPUTE_SHARING_TERMS_MARKDOWN = `## 計算共有の規約

版: 2026-12-05

### 1. 計算共有とは

計算共有は、あなたの端末（スマホ・パソコン）の、使っていない時間の計算する力を、Noah の「みんなの計算」に貸す仕組みです。貸した計算は、ほかの利用者の仕事と、運営の会社の仕事に使います。

### 2. 同意と、動く端末

1. 「同意して参加する」を押すと、この規約に同意した事になります。
2. 計算共有が動くのは、あなたがオンにした端末だけです。オンにする方法は 2 つです。参加アプリを入れて、スイッチ「計算共有」をオンにする。Noah の「みんなの計算」の画面で「同意して参加する」を押す。Noah のサイトを見ているだけの端末では、動きません。
3. スイッチは、いつでもオフにできます。オフにした端末は、新しい仕事を受けません。

### 3. 動く条件

1. スマホは、あなたがしばらくさわっていない時に動きます。電池で動く時は、電池の残りが決めた量より多い時だけ動きます。
2. パソコンは、電源につないでいる時に動きます。**スイッチがオンで、電源につないでいる間は、蓋を閉じても眠りません。** 電源を抜くと、今までどおり眠ります。
3. 従量制の回線（モバイル通信など）では、動きません。
4. 端末が熱い時、電池が少ない時、低電力モードの時は、止まります。
5. iPhone は、計算共有が動いている間、画面がロックされません。

### 4. 電気と通信

計算に使う電気と通信は、端末の持ち主の負担です。

### 5. もらえる物

1. あなたの端末の結果が検収（2 台の結果の一致など）に通った分だけ、計算枠がたまります。
2. 検収に通らなかった分、途中で止まった分には、計算枠はたまりません。待っていた時間にも、たまりません。
3. 計算枠は、Noah の中で計算を頼む時に使えます。お金で買う事、お金に換える事はできません。
4. 計算共有でためた計算枠の期限は、たまった日から 180 日です。
5. 偽の結果を返した端末は、決めた時間、仕事を受けられなくなります。

### 6. 端末でする事・しない事

1. 動かすのは、Noah が決めた版のプログラムだけです。
2. プログラムは、渡された入力だけを計算します。あなたのファイル、写真、画面、連絡先、位置、ほかのアプリの中身を読みません。
3. Noah は、参加のために、端末の種類、電源・熱・回線の状態、仕事を受けた時刻、結果の合否を記録します。

### 7. 渡される入力

あなたの端末に渡される入力は、依頼した人が送る事に同意した、公開してよい内容です。あなたは、その内容を読めます。その内容を、ほかの目的に使わないでください。

### 8. お知らせ

1. 参加アプリは、充電中に「計算共有を始めませんか」という通知を出す事があります。
2. この通知は、アプリの設定でいつでも止められます。

### 9. 置き方の注意

計算している端末は、温かくなります。平らな所に置いてください。布団・枕・かばんの中に入れないでください。

### 10. やめ方

1. スイッチをオフにすると、その端末は止まります。
2. 「端末の一覧」で「提供を停止」を押すと、その端末の登録が消えます。
3. アプリを消すと、パソコンの「眠らない設定」は、元に戻ります。
4. やめても、それまでにたまった計算枠は、期限まで使えます。

### 11. 規約を変える時

この規約を変える時は、変える前に、Noah の画面とアプリで知らせます。変えた後に計算共有を続けると、新しい規約に同意した事になります。
`;

/** @typedef {{kind: 'heading', level: number, text: string} |
  {kind: 'ordered', items: {number: number, text: string}[]} |
  {kind: 'paragraph', text: string}} TermsBlock */

/** @returns {TermsBlock[]} */
export function parseComputeSharingTerms(markdown = COMPUTE_SHARING_TERMS_MARKDOWN) {
  const lines = markdown.trimEnd().split('\n');
  /** @type {TermsBlock[]} */
  const blocks = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }
    const heading = /^(#{2,3}) (.+)$/.exec(line);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
      index += 1;
      continue;
    }
    const ordered = /^(\d+)\. (.+)$/.exec(line);
    if (ordered) {
      const items = [];
      while (index < lines.length) {
        const item = /^(\d+)\. (.+)$/.exec(lines[index]);
        if (!item) break;
        items.push({ number: Number(item[1]), text: item[2] });
        index += 1;
      }
      blocks.push({ kind: 'ordered', items });
      continue;
    }
    const paragraphs = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^(#{2,3}) |^\d+\. /.test(lines[index])) {
      paragraphs.push(lines[index]);
      index += 1;
    }
    blocks.push({ kind: 'paragraph', text: paragraphs.join('\n') });
  }
  return blocks;
}
