/**
 * Starts the Noah "letting go" agent (手放す物を見分ける) as a local tool on
 * this computer. The Sky Tool SDK writes an owner-only descriptor that the Sky
 * MCP Connector discovers, so Noah can connect from the agent's detail page.
 * The connector asks the person to approve every call (prepare -> confirm ->
 * execute). Reading tools change nothing; moving needs the report the person
 * saw; nothing is ever deleted.
 */
import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSkyToolApp } from '../sky-tool-sdk/src/index.mjs';
import { AGENT_VERSION, APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES } from './record.mjs';
import { loadProfile, lookOver, publicReport, saveProfile, stateDirectory } from './judge.mjs';
import { DEFAULT_LOCAL_MODEL, modelClient } from './model.mjs';
import { listMoves, moveToCandidates, restoreBatch } from './move.mjs';

export { APP_ID, APP_NAME, LOCAL_SERVER_ID, TOOL_NAMES };

const price = {
  model: 'free',
  note: '判定はこのコンピューターの中のモデルで行います。中身は外へ送りません（クラウドのモデルを本人が選んだ時だけ、抜き出した文を送ります）。',
};
const outputSchema = {
  type: 'object',
  required: ['status', 'writes'],
  properties: { status: { type: 'string' }, writes: { type: 'string' }, message: { type: 'string' } },
};
const folders = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 12,
  description: '見るフォルダ（絶対パス）。ホームの中か、外付けドライブ（/Volumes/...）だけ',
};

/** Only the person's own folders: inside home, or an external drive. Never home itself or the whole disk. */
export function allowedFolder(path, { home = homedir(), platform = process.platform } = {}) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  const full = resolve(path);
  if (full === resolve(home)) return false;
  if (full.startsWith(resolve(home) + sep)) return true;
  if (platform === 'darwin') return /^\/Volumes\/[^/]+(\/.*)?$/.test(full) && full.split('/').length >= 3;
  return /^\/(media|mnt)\/[^/]+\/[^/]+/.test(full);
}

function realOrSelf(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// Checked on the path as written and on where it really points ("/Volumes/Macintosh HD" points at "/").
function checkFolders(list, options) {
  const bad = (list ?? []).filter((path) => !allowedFolder(path, options) || !allowedFolder(realOrSelf(path), options));
  if (bad.length) return { status: 'folder-not-allowed', writes: 'none', message: `見られるのは、ホームの中のフォルダか外付けドライブだけです（${bad.length} 件）。` };
  return null;
}

/** Builds the SDK app. `options` reaches the agent (tests pass a state folder and fakes). */
export function createLettingGoApp({ options = {}, localToolDirectory, logger } = {}) {
  const dir = options.dir ?? stateDirectory();
  const folderOptions = options.folderOptions ?? {};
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
  sky
    .tool({
      name: TOOL_NAMES.profile,
      title: '「今のわたし」を読む・書く',
      description: '判定の土台になる「今のわたし」のカード（今している事・まだ生きている計画・終わった事など）を読みます。card を渡した時だけ書き換えます。このコンピューターの中にだけ置きます。',
      inputSchema: {
        type: 'object',
        properties: { card: { type: 'object' } },
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 10,
      handler: async (args) => {
        if (args.card) return { status: 'saved', writes: 'profile', message: '「今のわたし」を保存しました。', profile: await saveProfile(args.card, { dir }) };
        return { status: 'read', writes: 'none', message: '「今のわたし」を読みました。', profile: await loadProfile({ dir }) };
      },
    })
    .tool({
      name: TOOL_NAMES.scan,
      title: 'いらない物を見分ける',
      description: '選んだフォルダのファイルを読み、手放す・迷う・残す・守るに分けて、理由を 1 文ずつ返します。ファイルは動かしません。雲の上だけにあるファイルは開きません。',
      inputSchema: {
        type: 'object',
        properties: {
          folders,
          model: { type: 'string', description: `判定に使うモデル。既定は ${DEFAULT_LOCAL_MODEL}（このコンピューターの中）。"none" で決まった処理だけ` },
          allowCloud: { type: 'boolean', description: 'クラウドのモデルへ、ファイルから抜き出した文を送ってよいか' },
          maxFiles: { type: 'integer', minimum: 1, maximum: 20000 },
        },
        required: ['folders'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 3600,
      handler: async (args) => {
        const refused = checkFolders(args.folders, folderOptions);
        if (refused) return refused;
        let client;
        try {
          client = options.client !== undefined ? options.client : modelClient(args.model ?? DEFAULT_LOCAL_MODEL, { allowCloud: args.allowCloud === true });
        } catch (error) {
          return { status: 'model-not-allowed', writes: 'none', message: String(error?.message ?? error) };
        }
        const report = await lookOver({
          roots: args.folders,
          client,
          dir,
          limits: { maxFiles: args.maxFiles ?? 5000, maxDepth: 12, hashMaxBytes: 2 * 1024 ** 3 },
          ...(options.deps ? { deps: options.deps } : {}),
          ...(options.now ? { now: options.now } : {}),
        });
        const message = report.modelStopped
          ? 'モデルが動いていないため、途中から決まった処理だけで分けました。'
          : `${report.items.length} 件を見ました。ファイルは動かしていません。`;
        return { status: 'judged', writes: 'none', message, report: publicReport(report) };
      },
    })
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
      timeoutSeconds: 300,
      handler: (args) => moveToCandidates({ reportId: args.reportId, itemIds: args.itemIds, confirmation: args.confirmation, dir }),
    })
    .tool({
      name: TOOL_NAMES.moves,
      title: '移した物の一覧',
      description: '見たフォルダの「_手放す候補」にある、移した日ごとのまとまりを読みます。何も書き換えません。',
      inputSchema: { type: 'object', properties: { folders }, required: ['folders'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 30,
      handler: (args) => checkFolders(args.folders, folderOptions) ?? listMoves({ roots: args.folders }),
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
      timeoutSeconds: 300,
      handler: (args) => checkFolders([args.folder], folderOptions) ?? restoreBatch({ root: args.folder, batch: args.batch, itemIds: args.itemIds }),
    });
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
