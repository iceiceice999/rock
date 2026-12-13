/**
 * Tools for the person's own decisions (codex/tasks/277 E): decide one
 * item, see its small picture, show it in Finder.
 */
import { ID_PATTERN, REPORT_ID_PATTERN, TOOL_NAMES } from '../record.mjs';
import { decide, preview, reveal } from '../decide.mjs';
import { checkFolders, expandHome, outputSchema, price } from '../places.mjs';

const reportId = { type: 'string', pattern: REPORT_ID_PATTERN.source, description: '本人が見た判定の番号' };
const itemId = { type: 'string', pattern: ID_PATTERN.source };

async function readable(action) {
  try {
    return await action();
  } catch {
    return { status: 'unknown-report', writes: 'none', message: 'その判定は見つからないか、見た後に変わりました。もう一度見分けてください。' };
  }
}

export function addDecideTools(sky, { dir, folderOptions, options = {} }) {
  const platform = folderOptions.platform ?? process.platform;
  return sky
    .tool({
      name: TOOL_NAMES.decide,
      title: '本人が決める',
      description: '1 件を「残す」「手放す」「まだ決めない」に決めます。判定を新しい番号で保存し直します。残す・手放すは、次の見分けの手本としてこの PC に覚えます。守るの物は手放すにできません。ファイルは動かしません。',
      inputSchema: {
        type: 'object',
        properties: { reportId, itemId, decision: { type: 'string', enum: ['keep', 'let-go', 'later'] }, note: { type: 'string', description: '本人のメモ（80 字まで。例: ピアノはやめた）' } },
        required: ['reportId', 'itemId', 'decision'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 20,
      handler: (args) => readable(() => decide({ ...args, dir, ...(options.now ? { now: options.now } : {}) })),
    })
    .tool({
      name: TOOL_NAMES.preview,
      title: '小さい絵を見る',
      description: '判定にある 1 件の、1 ページ目の小さい絵（360 px）を、この PC の中で作って返します。60,000 バイトより大きい時は返しません。',
      inputSchema: { type: 'object', properties: { reportId, itemId }, required: ['reportId', 'itemId'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 30,
      handler: (args) => readable(() => preview({ ...args, dir, platform, ...(options.exec ? { exec: options.exec } : {}) })),
    })
    .tool({
      name: TOOL_NAMES.reveal,
      title: 'Finder で見る',
      description: '判定にある 1 件を、Finder で選んだ状態で開きます。folder と batch を渡すと、移したまとまりのフォルダを開きます。判定と移した記録にある場所だけを開きます。',
      inputSchema: {
        type: 'object',
        properties: { reportId, itemId, folder: { type: 'string' }, batch: { type: 'string' } },
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 15,
      handler: (args) => {
        if (args.folder) {
          const refused = checkFolders([args.folder], folderOptions);
          if (refused) return refused;
          return reveal({ folder: expandHome(args.folder, folderOptions.home), batch: args.batch, dir, platform, ...(options.exec ? { exec: options.exec } : {}) });
        }
        return readable(() => reveal({ reportId: args.reportId, itemId: args.itemId, dir, platform, ...(options.exec ? { exec: options.exec } : {}) }));
      },
    });
}
