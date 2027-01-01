/** Extract verbatim lines only. Each worker sees only the approved input. */
export function extractVoiceLines(task: 'dates' | 'actions', text: string) {
  const pattern = task === 'dates'
    ? /(?:[0-9０-９一二三四五六七八九十]+(?:年|月|日|時|分|週間)|今日|明日|来週|今週|来月|[月火水木金土日]曜|午前|午後|[0-9]{1,2}[:/][0-9]{1,2}|締切|期限)/u
    : /(?:する|やる|[しせ]て|作[るっ]|直[すし]|送[るっ]|頼[むん]|準備|確認|担当|連絡|予約|提出|調査|作成|検討|必要|お願い|todo|task)/iu;
  const lines = [...new Set(text.split(/[。！？\n]+/u).map(line => line.trim()).filter(line => pattern.test(line)))];
  return lines.length ? lines.map(line => '・' + line).join('\n') : '該当する文が見つかりませんでした。';
}
