import { isEveParticipantAgent } from '../../lib/noah-eve-participant.ts';
import { validEveMessages, eveChatModelMessages, parseEveChatReply, eveChatBytes, eveChatWorkload, eveChatWorkloads } from '../../lib/eve-chat.ts';
import { NOAH_CLOUD_MODEL, noahCloudId, noahCloudCallNeuronsCap, NOAH_FREE_CLOUD_LIMITS } from '../../lib/noah-cloud-contract.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT, eveBuildInstructions, eveBuildMessages, evePersonalBuildModel, evePersonalPlan, isEveCloudBuildModel } from '../../lib/eve-personal-build.ts';
import { orderEveBuildCandidates } from '../../lib/eve-build-model-select.ts';
import { eveBuildExample } from '../../lib/eve-build-example.ts';
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

function eveChatResponseFormat(candidates) {
  const text = maxLength => ({ type: 'string', minLength: 1, maxLength });
  const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
  const plan = object({
    name: text(100), summary: text(500), input: text(300), outcome: text(300), acceptance: text(300),
    workload: { type: 'string', enum: eveChatWorkloads },
    steps: { type: 'array', minItems: 1, maxItems: 4, items: object({
      agentId: { enum: [null, ...new Set(candidates.map(candidate => candidate.id))] }, role: text(180), output: text(180),
    }) },
  });
  return { type: 'json_schema', json_schema: {
    name: 'eve_chat', strict: true, schema: object({ reply: text(1600), plan: { anyOf: [{ type: 'null' }, plan] } }),
  } };
}

/** Never dispatch through a connection/job DO: model content exists only for this request. */
export async function eveChat(body, env, ctx) {
  if (env.NOAH_CLOUD_MODE !== 'free' || !env.AI || !/^[a-f0-9]{64}$/.test(body.owner ?? '') || !noahCloudId(body.id)) return json({ error: 'invalid_chat' }, 400);
  if (body.action === 'eve-build') {
    const plan = evePersonalPlan(body.plan);
    if (!plan || Object.keys(body).some(key => !['action', 'owner', 'id', 'plan', 'buildModel'].includes(key))) return json({ error: 'invalid_build' }, 400);
    if (body.buildModel !== undefined && !isEveCloudBuildModel(body.buildModel)) return json({ error: 'invalid_build_model' }, 400);
    return buildEve(body, env, ctx, plan);
  }
  if (body.model !== undefined && !isEveCloudBuildModel(body.model)) return json({ error: 'invalid_chat_model' }, 400);
  if (!validEveMessages(body.messages)
    || !Array.isArray(body.candidates) || body.candidates.length > 6 || !body.candidates.every(c => c && typeof c.id === 'string' && (/^project-[a-f0-9]{64}$/.test(c.id) || isEveParticipantAgent(c.id)) && typeof c.name === 'string' && c.name.length <= 100 && typeof c.summary === 'string' && c.summary.length <= 300)) return json({ error: 'invalid_chat' }, 400);
  const input = { messages: eveChatModelMessages(body.messages, body.candidates), max_tokens: 1024, reasoning_effort: 'low', response_format: eveChatResponseFormat(body.candidates) };
  return inferEve(body, env, ctx, body.model ?? NOAH_CLOUD_MODEL, input, content => {
    const result = parseEveChatReply(content, body.candidates);
    if (!result) return null;
    const plan = result.plan && { ...result.plan, workload: eveChatWorkload(result.plan) };
    return { ...result, plan };
  });
}

function buildInput(plan) {
  const [system, user] = eveBuildMessages(plan);
  return {
    messages: [
      { ...system, content: system.content + ' Return only a JSON object with an instructions string.' },
      user,
    ],
    max_tokens: 1024,
    reasoning_effort: 'low',
    response_format: { type: 'json_schema', json_schema: {
      name: 'eve_agent_build', strict: true, schema: {
        type: 'object', properties: { instructions: { type: 'string', minLength: 1, maxLength: EVE_BUILD_INSTRUCTIONS_LIMIT } },
        required: ['instructions'], additionalProperties: false,
      },
    } },
  };
}

function readInstructions(content) {
  return eveBuildInstructions(JSON.parse(content)?.instructions);
}

async function buildEve(body, env, ctx, plan) {
  const input = buildInput(plan);
  if (body.buildModel !== undefined) {
    const model = evePersonalBuildModel(plan, body.buildModel);
    return inferEve(body, env, ctx, model, input, content => {
      const instructions = readInstructions(content);
      return instructions ? { id: body.id, model, instructions } : null;
    });
  }
  const example = eveBuildExample(plan);
  const probe = buildInput(example.plan);
  const candidates = orderEveBuildCandidates({ workload: eveChatWorkload(plan), place: 'cloud', smallestFirst: true });
  const caps = candidates.map(model => inferenceCap(model, probe));
  const finalCap = Math.max(...candidates.map(model => inferenceCap(model, input)));
  if (caps.reduce((sum, cap) => sum + cap, finalCap) > NOAH_FREE_CLOUD_LIMITS.jobNeurons) {
    return json({ error: 'chat_too_large' }, 400);
  }
  return withEveLease(body, env, ctx, async (rpc, expired) => {
    for (const [index, model] of candidates.entries()) {
      const trial = await runInference(env, rpc, expired, model, probe, caps[index], readInstructions);
      if (trial instanceof Response) return trial;
      if (!example.passes(trial)) continue;
      const instructions = await runInference(env, rpc, expired, model, input, inferenceCap(model, input), readInstructions);
      if (instructions instanceof Response) return instructions;
      if (!instructions) return json({ error: 'invalid_reply' }, 502);
      return json({ id: body.id, model, instructions, selection: 'measured' });
    }
    return json({ error: 'no_build_model_passed' }, 422);
  });
}

function inferenceCap(model, input) {
  const bytes = eveChatBytes(input);
  return bytes <= NOAH_FREE_CLOUD_LIMITS.modelInputBytes
    ? noahCloudCallNeuronsCap(bytes, input.max_tokens, model)
    : Infinity;
}

async function inferEve(body, env, ctx, model, input, parse) {
  const cap = inferenceCap(model, input);
  if (cap > NOAH_FREE_CLOUD_LIMITS.jobNeurons) return json({ error: 'chat_too_large' }, 400);
  return withEveLease(body, env, ctx, async (rpc, expired) => {
    const result = await runInference(env, rpc, expired, model, input, cap, parse);
    return result instanceof Response ? result : result ? json(result) : json({ error: 'invalid_reply' }, 502);
  });
}

async function runInference(env, rpc, expired, model, input, cap, parse) {
  if (expired()) return json({ error: 'chat_timeout' }, 504);
  // Charge each call before dispatch, even if a client loses its response.
  const charged = await rpc({ action: 'use', neurons: cap });
  if (!charged.ok) return json({ error: 'usage_unconfirmed' }, 503);
  if (expired()) return json({ error: 'chat_timeout' }, 504);
  let reply;
  try { reply = await env.AI.run(model, input); }
  catch (error) {
    console.warn('Eve inference failed', Number.isSafeInteger(error?.code) ? error.code : null);
    return json({ error: 'inference_failed' }, 502);
  }
  const choice = reply?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content !== 'string' || content.length > 16000 || choice.finish_reason !== 'stop') return null;
  try { return parse(content); }
  catch { return null; }
}

async function withEveLease(body, env, ctx, run) {
  const building = body.action === 'eve-build';
  const budget = env.BUDGET.getByName('global'), id = `${body.owner}:${building ? 'build' : 'chat'}:${body.id}`;
  const rpc = value => budget.fetch('https://runtime.internal/', { method: 'POST', body: JSON.stringify({ id, owner: body.owner, ...value }) });
  const admitted = await rpc({ action: building ? 'admit-build' : 'admit-chat', mode: 'run' });
  if (!admitted.ok) return admitted;
  // Keep the lease until the current call settles, and stop dispatching on timeout.
  let timedOut = false;
  const work = (async () => {
    try { return await run(rpc, () => timedOut); }
    finally { await rpc({ action: 'release' }); }
  })();
  ctx.waitUntil(work.then(() => {}, () => {}));
  let timer;
  try {
    return await Promise.race([work, new Promise(resolve => {
      timer = setTimeout(() => {
        timedOut = true;
        resolve(json({ error: 'chat_timeout' }, 504));
      }, 45000);
    })]);
  } finally { clearTimeout(timer); }
}
