/**
 * Tools for things in the room, from a photo (codex/tasks/277 H). The photo
 * goes only to the model on this PC; the note stays on this PC.
 */
import { TOOL_NAMES } from '../record.mjs';
import { DEFAULT_MODEL, chooseSavedModel, memoryGB, modelCapabilities, modelClient, ollamaStatus } from '../model.mjs';
import { THING_ID_PATTERN, createThings } from '../things.mjs';
import { outputSchema, price } from '../places.mjs';
import { modelProblem } from './files.mjs';

const thingId = { type: 'string', pattern: THING_ID_PATTERN.source };

export function addThingTools(sky, { dir, folderOptions, options = {} }) {
  const things = createThings({ dir, platform: folderOptions.platform ?? process.platform, ...(options.thumbExec ? { exec: options.thumbExec } : {}) });
  const client = async () => (options.client !== undefined ? options.client : modelClient(DEFAULT_MODEL, options.ollama ?? {}));
  /** The one the choice of model.mjs takes among the installed ones that can see pictures, or null. */
  const seeing = async () => {
    const ollama = options.ollama ?? {};
    const installed = [];
    for (const tag of (await ollamaStatus(ollama)).installed) if ((await modelCapabilities(tag, ollama)).includes('vision')) installed.push(tag);
    return (await chooseSavedModel({ dir, totalGB: ollama.totalGB ?? memoryGB(), installed })).use;
  };
  const withClient = async (action) => {
    let model;
    try {
      model = await client();
    } catch (error) {
      return modelProblem(error);
    }
    const result = await action(model);
    if (result.status === 'needs-vision-model') return { ...result, recommend: await seeing() };
    return result;
  };
  return sky
    .tool({
      name: TOOL_NAMES.thingLook,
      title: '部屋の物を写真で見る',
      description: '部屋の物の写真を、この PC の中の判定の AI に見せ、何の物かを読んで、本人に 1 つだけ質問します。薬・書類・貴重品・他の人の物・危ない物は「守る」にします。写真は保存せず、240 px の小さい絵だけを残します。',
      inputSchema: {
        type: 'object',
        properties: { imageBase64: { type: 'string' }, mime: { type: 'string', enum: ['image/jpeg'] }, note: { type: 'string' } },
        required: ['imageBase64', 'mime'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 55,
      handler: (args) => withClient((model) => things.look({ imageBase64: args.imageBase64, note: args.note, client: model })),
    })
    .tool({
      name: TOOL_NAMES.thingAnswer,
      title: '部屋の物の質問に答える',
      description: '写真の物への質問に本人が答えた言葉から、手放す・迷う・残すに分け、「手放す物のメモ」に残します。',
      inputSchema: { type: 'object', properties: { thingId, answer: { type: 'string' } }, required: ['thingId', 'answer'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 55,
      handler: (args) => withClient((model) => things.answer({ thingId: args.thingId, answer: args.answer, client: model })),
    })
    .tool({
      name: TOOL_NAMES.thingDecide,
      title: '部屋の物を本人が決める',
      description: '迷う物を、本人が「残す」「手放す」「まだ決めない」に決めます。',
      inputSchema: { type: 'object', properties: { thingId, decision: { type: 'string', enum: ['keep', 'let-go', 'later'] } }, required: ['thingId', 'decision'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 10,
      handler: (args) => things.decide(args),
    })
    .tool({
      name: TOOL_NAMES.things,
      title: '手放す物のメモ',
      description: '部屋の物の見分けのメモを、新しい順に 100 件まで読みます。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 10,
      handler: () => things.list(),
    })
    .tool({
      name: TOOL_NAMES.thingDone,
      title: 'メモに済みの印',
      description: 'メモの物を、本人が手放したか、やめて残したかの印を付けます。',
      inputSchema: { type: 'object', properties: { thingId, done: { type: 'string', enum: ['let-go', 'kept'] } }, required: ['thingId', 'done'], additionalProperties: false },
      outputSchema,
      sideEffects: ['local_write'],
      permissions: ['read_write_profile'],
      price,
      timeoutSeconds: 10,
      handler: (args) => things.done(args),
    });
}
