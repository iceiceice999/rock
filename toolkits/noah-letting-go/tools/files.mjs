/**
 * Tools that read: the usual places, the 「今のわたし」 card, and a look over
 * folders (start, read its progress piece by piece, stop, read a saved report).
 * None of them changes a file.
 */
import { REPORT_ID_PATTERN, TOOL_NAMES, modelSizeGB, notLocalMessage } from '../record.mjs';
import { loadProfile, loadReport, reportPage, saveProfile } from '../judge.mjs';
import { DEFAULT_MODEL, modelClient } from '../model.mjs';
import { driveNotice, driveOwners } from '../drive.mjs';
import { checkFolders, expandHome, foldersSchema, outputSchema, price, usualPlaces } from '../places.mjs';
import { doctorText, runDoctor } from '../doctor.mjs';
import { BUSY_MESSAGE, takeLock } from '../lock.mjs';
import { DEFAULT_LIMITS } from '../scan.mjs';

/**
 * The person-facing words when no model can be used (277 D-3, G-4, J-1, K-1).
 * `recommend` is a ladder tag (with its size) or the tag the person chose
 * (size unknown, so no size is said).
 */
export function modelProblem(error) {
  if (error?.code === 'MODEL_NOT_LOCAL') return { status: 'model-not-local', writes: 'none', tag: error.tag ?? null, message: notLocalMessage(error.tag ?? '') };
  const recommend = error?.recommend ?? null;
  const sizeGB = error?.sizeGB ?? modelSizeGB(recommend);
  const fit = !recommend ? '' : Number.isFinite(sizeGB) ? `この PC には ${recommend}（約 ${sizeGB} GB）が合います。` : `選んだ AI は ${recommend} です。`;
  if (error?.code === 'OLLAMA_NOT_RUNNING')
    return { status: 'ollama-not-running', writes: 'none', recommend, sizeGB: sizeGB ?? null, message: `この Mac の AI を起動してください。判定の AI を動かす Ollama が動いていないか、答えません。${fit}Ollama を起動するか、「Noah 手放す物を見分ける.command」を開き直してください。` };
  if (error?.code === 'MODEL_MISSING')
    return { status: 'model-missing', writes: 'none', recommend, sizeGB: sizeGB ?? null, message: `${Number.isFinite(sizeGB) || !recommend ? fit : `選んだ AI（${recommend}）は、この PC の Ollama に入っていません。`}ターミナルで「ollama pull ${recommend}」を動かすか、「Noah 手放す物を見分ける.command」を開き直してください。` };
  // The page offers `smaller`; nothing is chosen for the person (R-noah-letting-go-03).
  if (error?.code === 'MODEL_INSUFFICIENT') return { status: 'model-insufficient', writes: 'none', smaller: error.smaller ?? [], message: error.message };
  return { status: 'model-not-allowed', writes: 'none', message: String(error?.message ?? error).slice(0, 120) };
}

/** 部屋の物の写真は、パソコンの中の物の受入が通った後に開ける（R-noah-letting-go-06）。既定は閉じている。 */
export function thingsOpen(options = {}, env = process.env) {
  return options.things ?? env.NOAH_LETTING_GO_THINGS === '1';
}

export function addFileTools(sky, { dir, folderOptions, options, jobs }) {
  // Which permission for Google Drive the person has given (R-noah-letting-go-10). Read from this Mac; Google is not asked.
  const google = () => options.owners ?? driveOwners({ dir });
  const drive = async () => driveNotice(await google().permission());
  return sky
    .tool({
      name: TOOL_NAMES.doctor,
      title: 'この PC でできる事',
      description: 'この PC で、判定の AI（Ollama）が動くか、どのモデルが選ばれるか、文字と絵を読めるかを、小さい見本で確かめます。あなたのファイルは読みません。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 55,
      handler: async () => {
        const result = await runDoctor({ dir, platform: folderOptions.platform ?? process.platform, ...options.ollama, ...options.doctor });
        return { status: 'checked', writes: 'none', message: doctorText(result), ...result };
      },
    })
    .tool({
      name: TOOL_NAMES.places,
      title: '見られる場所',
      description: 'このコンピューターにある、書類・デスクトップ・ダウンロード・iCloud Drive・Google ドライブ・外付けドライブの場所と、Google ドライブの許可の状態（無い・読むだけ・書くもある）を読みます。中身は読みません。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_folder_names'],
      price,
      timeoutSeconds: 10,
      handler: async () => {
        const places = await usualPlaces(folderOptions);
        return { status: 'listed', writes: 'none', message: `見られる場所は ${places.length} か所です。`, places, features: { things: thingsOpen(options) }, drive: await drive() };
      },
    })
    .tool({
      name: TOOL_NAMES.profile,
      title: '「今のわたし」を読む・書く',
      description: '判定の土台になる「今のわたし」のカード（今している事・まだ生きている計画・終わった事など）を読みます。card を渡した時だけ書き換えます。このコンピューターの中にだけ置きます。',
      inputSchema: { type: 'object', properties: { card: { type: 'object' } }, additionalProperties: false },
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
      description: '選んだフォルダのファイルを読み、手放す・迷う・残す・守るに分ける見分けを、裏で始めます。ファイルは動かしません。雲の上だけにあるファイルは、件数と大きさを出し、本人が選んだ時だけ落として読みます。Google ドライブの、ほかの人と共有している物と、ほかの人が持ち主の物は、一覧に出すだけです。Google ドライブは、読む許可だけで見ます。1 回に 2,000 件まで見て、残りは次の回に見ます。結果は「見分けの進み具合」で、来た順に読みます。',
      inputSchema: {
        type: 'object',
        properties: {
          folders: foldersSchema,
          model: { type: 'string', description: `判定に使う AI。既定は "${DEFAULT_MODEL}"（この PC に合う物を、この PC の中の Ollama から選ぶ）。"ollama:<名前>" で指定。"none" で決まった処理だけ` },
          maxFiles: { type: 'integer', minimum: 1, maximum: DEFAULT_LIMITS.maxFiles },
          downloadCloud: { type: 'boolean', description: '雲の上だけにあるファイルも、落として読む。本人が選んだ時だけ true' },
        },
        required: ['folders'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 20,
      handler: async (args) => {
        const refused = checkFolders(args.folders, folderOptions);
        if (refused) return refused;
        if (jobs.running) return { status: 'already-running', writes: 'none', message: '前の見分けがまだ動いています。終わるか止めてから始めてください。', jobId: jobs.running };
        let client;
        try {
          client = options.client !== undefined && (args.model ?? DEFAULT_MODEL) !== 'none' ? options.client : await modelClient(args.model ?? DEFAULT_MODEL, options.ollama ?? {});
        } catch (error) {
          return modelProblem(error);
        }
        const release = await takeLock({ dir });
        if (!release) return { status: 'already-running', writes: 'none', message: BUSY_MESSAGE };
        const roots = args.folders.map((path) => expandHome(path, folderOptions.home));
        const owners = google();
        const inDrive = (await Promise.all(roots.map((root) => owners.inDrive(root)))).some(Boolean);
        const { jobId } = jobs.start({
          roots,
          client,
          limits: { ...DEFAULT_LIMITS, maxFiles: args.maxFiles ?? DEFAULT_LIMITS.maxFiles },
          downloadCloud: args.downloadCloud === true,
          release,
          deps: options.deps,
          now: options.now,
          platform: folderOptions.platform,
        });
        return { status: 'started', writes: 'none', message: '見分け始めました。ファイルは動かしません。', jobId, model: client?.spec ?? null, vision: Boolean(client?.vision), ...(inDrive ? { drive: await drive() } : {}) };
      },
    })
    .tool({
      name: TOOL_NAMES.scanStatus,
      title: '見分けの進み具合',
      description: '始めた見分けの進み具合と、since 番目から後に分けた物（100 件まで）を読みます。next を次の since にして続きを読みます。',
      inputSchema: { type: 'object', properties: { jobId: { type: 'string', pattern: '^job-[a-p]{24}$' }, since: { type: 'integer', minimum: 0 } }, required: ['jobId'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 10,
      handler: async (args) => {
        const status = jobs.status(args.jobId, args.since ?? 0);
        if (!status) return { status: 'unknown-job', writes: 'none', message: 'その見分けは見つかりません。Agent を起動し直した時は、もう一度見てください。' };
        return { writes: 'none', ...status };
      },
    })
    .tool({
      name: TOOL_NAMES.scanCancel,
      title: '見分けを止める',
      description: '動いている見分けを止めます。見終えた分だけで判定を保存します。残りは入れません。ファイルは動かしません。',
      inputSchema: { type: 'object', properties: { jobId: { type: 'string', pattern: '^job-[a-p]{24}$' } }, required: ['jobId'], additionalProperties: false },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 55,
      handler: async (args) => {
        const result = await jobs.cancel(args.jobId);
        if (!result) return { status: 'unknown-job', writes: 'none', message: 'その見分けは見つかりません。' };
        if (result.state === 'running') return { status: 'stopping', writes: 'none', message: '止めています。今見ている 1 件が終わると止まります。' };
        return { status: result.state, writes: 'none', message: result.message, ...(result.reportId ? { reportId: result.reportId } : {}) };
      },
    })
    .tool({
      name: TOOL_NAMES.report,
      title: '判定を読む',
      description: '保存した判定を、offset 番目から 100 件まで読みます（画面を開き直した時用）。',
      inputSchema: {
        type: 'object',
        properties: { reportId: { type: 'string', pattern: REPORT_ID_PATTERN.source }, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 100 } },
        required: ['reportId'],
        additionalProperties: false,
      },
      outputSchema,
      sideEffects: ['none'],
      permissions: ['read_files'],
      price,
      timeoutSeconds: 20,
      handler: async (args) => {
        try {
          return { status: 'read', writes: 'none', report: reportPage(await loadReport(args.reportId, { dir }), { offset: args.offset ?? 0, limit: args.limit ?? 100 }) };
        } catch {
          return { status: 'unknown-report', writes: 'none', message: 'その判定は見つからないか、見た後に変わりました。もう一度見分けてください。' };
        }
      },
    });
}
