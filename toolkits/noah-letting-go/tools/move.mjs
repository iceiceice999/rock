/**
 * Tools that move: to the candidate folder after the person approved, the
 * list of moved batches, and back. Nothing is ever deleted.
 */
import { realpath } from 'node:fs/promises';
import { readMoves } from '../journal.mjs';
import { TOOL_NAMES } from '../record.mjs';
import { listMoves, moveToCandidates, restoreAll, restoreBatch } from '../move.mjs';
import { checkFolders, expandHome, foldersSchema, outputSchema, price } from '../places.mjs';

// 「全部戻す」 names every folder in the list of moved files, which can be more than one look takes (候補の数字).
const restoreFoldersSchema = { ...foldersSchema, maxItems: 500 };

/** The given folders and every folder in the record of moves on this Mac, each once. */
async function movedRoots(folders, { dir, folderOptions }) {
  const recorded = [...new Set((await readMoves({ dir })).map((row) => row.root))].filter((root) => typeof root === 'string' && !checkFolders([root], folderOptions));
  const roots = new Map();
  for (const root of new Set([...folders.map((path) => expandHome(path, folderOptions.home)), ...recorded])) {
    const real = await realpath(root).catch(() => root);
    if (!roots.has(real)) roots.set(real, root);
  }
  return [...roots.values()];
}

export function addMoveTools(sky, { dir, folderOptions, options = {} }) {
  const google = options.owners ? { owners: options.owners } : {};
  return sky
    .tool({
      name: TOOL_NAMES.move,
      title: '手放す候補へ移す',
      description: '本人が選んだ「手放す」のファイルを、見たフォルダの中の「_手放す候補」へ移します。消しません。上書きしません。別のディスクへは移しません。Google ドライブの物は、本人が書く許可を出した時だけ、Google に親フォルダを変えてもらって移します。書く許可は、候補フォルダへ移すためだけに使います。移した記録から元に戻せます。',
      inputSchema: {
        type: 'object',
        properties: {
          reportId: { type: 'string', description: '本人が見た判定の番号' },
          itemIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5000 },
          confirmation: { type: 'string', description: '51 件以上を一度に移す時だけ「move <件数> files」' },
        },
        required: ['reportId', 'itemIds'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['move_files'],
      price,
      timeoutSeconds: 55,
      handler: (args) => moveToCandidates({ reportId: args.reportId, itemIds: args.itemIds, confirmation: args.confirmation, dir, ...google }),
    })
    .tool({
      name: TOOL_NAMES.moves,
      title: '移した物の一覧',
      description: '「_手放す候補」にある、移した日ごとのまとまりを読みます。この Mac の移した記録にあるフォルダの全部と、folders で渡したフォルダを見ます。何も書き換えません。',
      inputSchema: { type: 'object', properties: { folders: foldersSchema }, additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 30,
      handler: async (args) => checkFolders(args.folders, folderOptions) ?? listMoves({ roots: await movedRoots(args.folders ?? [], { dir, folderOptions }), dir, ...google }),
    })
    .tool({
      name: TOOL_NAMES.restore,
      title: '元に戻す',
      description: '「_手放す候補」へ移したまとまりを、元の場所へ戻します。itemIds を渡すと、その物だけを戻します。元の場所に別の物がある時は、上書きせずに知らせます。Google ドライブの物を戻す時も、書く許可が要ります。',
      inputSchema: {
        type: 'object',
        properties: { folder: { type: 'string' }, batch: { type: 'string' }, itemIds: { type: 'array', items: { type: 'string' } } },
        required: ['folder', 'batch'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['move_files'],
      price,
      timeoutSeconds: 55,
      handler: (args) => checkFolders([args.folder], folderOptions) ?? restoreBatch({ root: expandHome(args.folder, folderOptions.home), batch: args.batch, itemIds: args.itemIds, dir, ...google }),
    })
    .tool({
      name: TOOL_NAMES.restoreAll,
      title: '全部戻す',
      description: '見たフォルダの「_手放す候補」にある物を、全部、元の場所へ戻します。元の場所に別の物がある時は、上書きせずに知らせます。Google ドライブの物を戻す時も、書く許可が要ります。',
      inputSchema: { type: 'object', properties: { folders: restoreFoldersSchema }, required: ['folders'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['move_files'],
      price,
      timeoutSeconds: 55,
      handler: (args) => checkFolders(args.folders, folderOptions) ?? restoreAll({ roots: args.folders.map((path) => expandHome(path, folderOptions.home)), dir, ...google }),
    });
}
