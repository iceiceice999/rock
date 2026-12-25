import { eveChatContext, validEveMessages } from '../../../../../lib/eve-chat.ts';
import { intent, ranked } from './route.mjs';
import { makePage } from './page.mjs';
import { report } from './until-met.mjs';


async function generate(request, previous) {
const task = intent(request, previous);
if (task === 'unsupported') throw new Error('No local tool');
const tags = await fetch('http://127.0.0.1:11434/api/tags', {redirect:'error', signal:AbortSignal.timeout(3000)});
const models = ranked((await tags.json()).models, task);
const contextFor = (page, text) => {
  const context = eveChatContext([
    ...(page && task === 'code' ? [{ role: 'assistant', content: page }] : []),
    { role: 'user', content: text }
  ]);
  if (!validEveMessages(context) || (page && task === 'code' && context.length !== 2))
    throw new Error('Invalid Eve context');
  return context;
};
const instructions = {
  image:'Translate the visual subject into one short English image prompt. Return only the actual depiction in English, no instructions, code or URLs. Use a colorful landscape illustration for an unspecified subject. Under 45 words. /no_think',
  translate:'Translate the request as directed. Return only the translation. /no_think',
  answer:'You are Eve. Give a concise accurate response in the language of the user. Never claim to have performed an external action. /no_think',
  code:'You are Eve. Make a complete HTML app with Japanese UI. Keep existing features when editing. Return only one complete HTML document, inline CSS and JS. No network or external resources. Under 2000 characters. /no_think'
};
async function run(model, context) {
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(85000),
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify({model, stream:false, think:false, keep_alive:task === 'image' ? 0 : '2m',
      options:{temperature:0.15, num_predict:task === 'image' ? 120 : 1500},
      messages:[{role:'system',content:instructions[task]},...(task === 'image' ? [
        {role:'user', content:'青い海の絵を描いて'}, {role:'assistant', content:'A beautiful blue ocean, waves under a bright sky, detailed illustration'},
        {role:'user', content:'Translate this into a short English description for Stable Diffusion: '+request}
      ] : context)]})
  });
  if (!response.ok) throw new Error('Ollama unavailable');
  const reply = await response.json();
  const text = reply.message.content.trim();
  if (!text) throw new Error('Empty result');
  if (task === 'image' && (text.length > 500 || !/[a-z]{3}/i.test(text) || /[ぁ-龠]/.test(text) || /https?:|<html/i.test(text))) throw new Error('Bad prompt');
  if (task !== 'code') return text;
return reply.message.content;
}
// 返事が無いモデルの時だけ、次のモデルへ進む。
async function first(context) {
  for (const model of models) {
    try {
      return { model, content: await run(model, context) };
    } catch (error) {
      if (model === models.at(-1)) throw error;
    }
  }
  throw new Error('No compatible local model');
}
const result = task === 'code'
  ? await makePage({ request, previous, ask: (page, text) => first(contextFor(page, text)), tell: report })
  : await first(contextFor(previous, request));
process.stdout.write(JSON.stringify({task,...result}));
}
let input = '';
for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
const { request, previous, apiPort, utterance } = JSON.parse(input);
if (intent(request, previous) === 'agent') {
  const { createConfirmedAgent, Unsure } = await import('./agent.mjs');
  try {
    const { name } = await createConfirmedAgent({ request, utterance, port: apiPort, confirm: true }, process.env.NOAH_LOCAL_COOKIE, fetch, report);
    process.stdout.write(JSON.stringify({ task: 'agent', model: 'device', content: name }));
  } catch (error) {
    if (error instanceof Unsure) process.stdout.write(JSON.stringify({ task: 'refused', message: error.message }));
    else {
      process.stderr.write('自分用Agentを作れませんでした。\n');
      process.exitCode = 1;
    }
  }
} else {
  await generate(request, previous);
}
