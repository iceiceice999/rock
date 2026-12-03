/**
 * Starts the Noah print-queue recovery agent as a local tool on this PC.
 *
 * The Sky Tool SDK writes an owner-only descriptor that the Sky MCP Connector
 * discovers, so Noah can connect from the agent's detail page. The connector
 * asks the person to approve every call (prepare -> confirm -> execute); the
 * tools below add the diagnosis number and, before deleting jobs, the exact
 * confirmation phrase. Everything runs against this machine's CUPS only.
 */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createSkyToolApp } from '../sky-tool-sdk/src/index.mjs';
import {
  AGENT_VERSION,
  cancelJobs,
  diagnoseQueue,
  listQueues,
  repairQueue,
  testPrint,
} from './recovery.mjs';

export const APP_ID = 'si.avoado.noah.print-queue';
/** The connector lists SDK tools as `sdk-` + the first 24 hex of sha256(app id). */
export const LOCAL_SERVER_ID = `sdk-${createHash('sha256').update(APP_ID).digest('hex').slice(0, 24)}`;
export const APP_NAME = 'Noah 印刷キューの復旧';

const price = {
  model: 'free',
  note: 'このPCのCUPSだけを使います。外部への送信と料金はありません。試し印刷は紙とインクを1枚分使います。',
};
const queue = { type: 'string', description: '印刷キューの名前' };
const diagnosisId = { type: 'string', description: '本人が見た診断の番号' };
const outputSchema = {
  type: 'object',
  required: ['status', 'writes'],
  properties: { status: { type: 'string' }, writes: { type: 'string' }, message: { type: 'string' } },
};

export const TOOL_NAMES = Object.freeze({
  list: 'print_queue_list',
  diagnose: 'print_queue_diagnose',
  repair: 'print_queue_repair',
  testPrint: 'print_queue_test_print',
  cancel: 'print_queue_cancel_jobs',
});

/** Builds the SDK app. `options` reaches the agent (tests pass a fake CUPS). */
export function createPrintQueueApp({ options = {}, localToolDirectory, logger } = {}) {
  const sky = createSkyToolApp({
    developer: { id: 'avokado', name: 'avokado', supportUrl: 'https://avoado.si/noah' },
    app: {
      id: APP_ID,
      name: APP_NAME,
      version: AGENT_VERSION,
      sourceUrl: 'https://github.com/iceiceice999/rock/tree/main/toolkits/noah-print-queue',
      license: 'RockstarOS code',
    },
    registration: false,
    ...(localToolDirectory ? { localToolDirectory } : {}),
    ...(logger ? { logger } : {}),
  });
  sky
    .tool({
      name: TOOL_NAMES.list,
      title: '印刷キューの一覧',
      description: 'このPCの印刷キューと、止まっているかを読みます。何も書き換えません。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_device_state'],
      price,
      timeoutSeconds: 30,
      handler: () => listQueues(options),
    })
    .tool({
      name: TOOL_NAMES.diagnose,
      title: '印刷キューを診断',
      description: 'キューの状態、止まった理由、残っている印刷の仕事を読みます。何も書き換えません。',
      inputSchema: { type: 'object', properties: { queue }, required: ['queue'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_device_state'],
      price,
      timeoutSeconds: 30,
      handler: (args) => diagnoseQueue(args.queue, options),
    })
    .tool({
      name: TOOL_NAMES.repair,
      title: 'キューと受付を再開',
      description: '止まったキューを再開し、閉じた受付を開きます。仕事は消しません。再開すると残っている仕事が印刷されます。',
      inputSchema: {
        type: 'object',
        properties: { queue, diagnosisId, resume: { type: 'boolean' }, accept: { type: 'boolean' } },
        required: ['queue', 'diagnosisId'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['change_device_state'],
      price,
      timeoutSeconds: 40,
      handler: (args) =>
        repairQueue(args.queue, { ...options, diagnosisId: args.diagnosisId, resume: args.resume === true, accept: args.accept === true }),
    })
    .tool({
      name: TOOL_NAMES.testPrint,
      title: '試し印刷',
      description: '英数字だけの試しのページを1枚印刷し、CUPSが送り終えるまで待ちます。紙が出たかは本人が確かめます。',
      inputSchema: { type: 'object', properties: { queue }, required: ['queue'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['print_test_page'],
      price,
      timeoutSeconds: 55,
      handler: (args) => testPrint(args.queue, { waitMs: 40_000, ...options }),
    })
    .tool({
      name: TOOL_NAMES.cancel,
      title: '印刷の仕事を消す（戻せません）',
      description: '診断に出た印刷の仕事を消します。戻せないため、キュー名と仕事の番号を書いた確認の文が要ります。',
      inputSchema: {
        type: 'object',
        properties: {
          queue,
          diagnosisId,
          jobIds: { type: 'array', items: { type: 'integer' } },
          confirmation: { type: 'string', description: '「cancel <キュー名> <番号,番号>」' },
        },
        required: ['queue', 'diagnosisId', 'jobIds', 'confirmation'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['delete_print_jobs'],
      price,
      timeoutSeconds: 40,
      handler: (args) =>
        cancelJobs(args.queue, { ...options, jobIds: args.jobIds, confirmation: args.confirmation, diagnosisId: args.diagnosisId }),
    });
  return sky;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = await createPrintQueueApp().start();
  console.error(`${APP_NAME}を起動しました。Noah の詳細で「このPCを接続」を押してください（${runtime.localId}）。`);
  const close = () => {
    void runtime.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
}
