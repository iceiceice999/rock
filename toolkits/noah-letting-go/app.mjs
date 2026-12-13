/**
 * Starts the Noah "letting go" agent (手放す物を見分ける) as a local tool on
 * this computer. The Sky Tool SDK writes an owner-only descriptor that the Sky
 * MCP Connector discovers, so Noah can connect from the agent's detail page.
 * The connector asks the person to approve every call (prepare -> confirm ->
 * execute). Reading tools change nothing; moving needs the report the person
 * saw; nothing is ever deleted.
 */
import { pathToFileURL } from 'node:url';
import { createSkyToolApp } from '../sky-tool-sdk/src/index.mjs';
import { AGENT_VERSION, APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES } from './record.mjs';
import { stateDirectory } from './judge.mjs';
import { createJobs } from './jobs.mjs';
import { allowedFolder, checkFolders, expandHome, foldersSchema, outputSchema, price, usualPlaces } from './places.mjs';
import { addFileTools } from './tools/files.mjs';
import { listMoves, moveToCandidates, restoreBatch } from './move.mjs';

export { APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES, allowedFolder, expandHome, usualPlaces };

/** Builds the SDK app. `options` reaches the agent (tests pass a state folder and fakes). */
export function createLettingGoApp({ options = {}, localToolDirectory, logger } = {}) {
  const dir = options.dir ?? stateDirectory();
  const folderOptions = options.folderOptions ?? {};
  const jobs = createJobs({ dir });
  const sky = createSkyToolApp({
    developer: { id: 'avokado', name: 'avokado', supportUrl: 'https://avoado.si/noah' },
    app: {
      id: APP_ID,
      name: APP_NAME,
      version: AGENT_VERSION,
      sourceUrl: 'https://github.com/iceiceice999/rock/tree/main/toolkits/noah-letting-go',
      license: 'RockstarOS code',
    },
    registration: false,
    ...(localToolDirectory ? { localToolDirectory } : {}),
    ...(logger ? { logger } : {}),
  });
  addFileTools(sky, { dir, folderOptions, options, jobs });
  sky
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
      handler: (args) => moveToCandidates({ reportId: args.reportId, itemIds: args.itemIds, confirmation: args.confirmation, dir }),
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
      handler: (args) => checkFolders(args.folders, folderOptions) ?? listMoves({ roots: args.folders.map((path) => expandHome(path, folderOptions.home)) }),
    })
    .tool({
      name: TOOL_NAMES.restore,
      title: '元に戻す',
      description: '「_手放す候補」へ移したまとまりを、元の場所へ戻します。元の場所に別の物がある時は戻しません。',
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
      handler: (args) => checkFolders([args.folder], folderOptions) ?? restoreBatch({ root: expandHome(args.folder, folderOptions.home), batch: args.batch, itemIds: args.itemIds }),
    });
  sky.jobs = jobs;
  return sky;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = await createLettingGoApp().start();
  console.error(`${APP_NAME}を起動しました。Noah の詳細で「このPCを接続」を押してください（${runtime.localId}）。`);
  const close = () => {
    void runtime.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
