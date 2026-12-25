/**
 * Tools that move: to the candidate folder after the person approved, the
 * list of moved batches, and back. Nothing is ever deleted.
 */
import { TOOL_NAMES } from '../record.mjs';
import { listMoves, moveToCandidates, restoreAll, restoreBatch } from '../move.mjs';
import { checkFolders, expandHome, foldersSchema, outputSchema, price } from '../places.mjs';

export function addMoveTools(sky, { dir, folderOptions, options = {} }) {
  return sky
    .tool({
      name: TOOL_NAMES.move,
      title: '手放す候補へ移す',
      description: '本人が選んだ「手放す」のファイルを、見たフォルダの中の「_手放す候補」へ移します。消しません。上書きしません。別のディスクへは移しません。移した記録から元に戻せます。',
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
      handler: (args) => moveToCandidates({ reportId: args.reportId, itemIds: args.itemIds, confirmation: args.confirmation, dir, ...(options.owners ? { owners: options.owners } : {}) }),
    })
    .tool({
      name: TOOL_NAMES.moves,
      title: '移した物の一覧',
      description: '見たフォルダの「_手放す候補」にある、移した日ごとのまとまりを読みます。何も書き換えません。',
      inputSchema: { type: 'object', properties: { folders: foldersSchema }, required: ['folders'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 30,
      handler: (args) => checkFolders(args.folders, folderOptions) ?? listMoves({ roots: args.folders.map((path) => expandHome(path, folderOptions.home)), dir }),
    })
    .tool({
      name: TOOL_NAMES.restore,
      title: '元に戻す',
      description: '「_手放す候補」へ移したまとまりを、元の場所へ戻します。itemIds を渡すと、その物だけを戻します。元の場所に別の物がある時は、上書きせずに知らせます。',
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
      handler: (args) => checkFolders([args.folder], folderOptions) ?? restoreBatch({ root: expandHome(args.folder, folderOptions.home), batch: args.batch, itemIds: args.itemIds, dir }),
    })
    .tool({
      name: TOOL_NAMES.restoreAll,
      title: '全部戻す',
      description: '見たフォルダの「_手放す候補」にある物を、全部、元の場所へ戻します。元の場所に別の物がある時は、上書きせずに知らせます。',
      inputSchema: { type: 'object', properties: { folders: foldersSchema }, required: ['folders'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['move_files'],
      price,
      timeoutSeconds: 55,
      handler: (args) => checkFolders(args.folders, folderOptions) ?? restoreAll({ roots: args.folders.map((path) => expandHome(path, folderOptions.home)), dir }),
    });
}
