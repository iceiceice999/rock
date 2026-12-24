import { eveChatContext, validEveMessages } from '../../../../../lib/eve-chat.ts';
import { intent, ranked } from './route.mjs';


async function generate(request, previous) {
const task = intent(request, previous);
if (task === 'unsupported') throw new Error('No local tool');
const tags = await fetch('http://127.0.0.1:11434/api/tags', {redirect:'error', signal:AbortSignal.timeout(3000)});
const models = ranked((await tags.json()).models, task);
const context = eveChatContext([
  ...(previous && task === 'code' ? [{ role: 'assistant', content: previous }] : []),
  { role: 'user', content: request }
]);
if (!validEveMessages(context) || (previous && task === 'code' && context.length !== 2))
  throw new Error('Invalid Eve context');
const instructions = {
  image:'Translate the visual subject into one short English image prompt. Return only the actual depiction in English, no instructions, code or URLs. Use a colorful landscape illustration for an unspecified subject. Under 45 words. /no_think',
  translate:'Translate the request as directed. Return only the translation. /no_think',
  answer:'You are Eve. Give a concise accurate response in the language of the user. Never claim to have performed an external action. /no_think',
  code:'You are Eve. Make a complete HTML app with Japanese UI. Keep existing features when editing. Return only one complete HTML document, inline CSS and JS. No network or external resources. Under 2000 characters. /no_think'
};
async function run(model) {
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
const match = [...reply.message.content.matchAll(/<html\b[^>]*>[\s\S]*?<\/html>/gi)].at(-1);
if (!match || match[0].length > 5900 || !/<body\b/i.test(match[0]))
  throw new Error('Incomplete HTML');
const draft = '<!doctype html>\n' + match[0];
if (draft === previous) throw new Error('No change');
if (/https?:|\bfetch\s*\(|XMLHttpRequest|WebSocket|<iframe/i.test(draft)) throw new Error('External dependency');
return draft;
}
for (const model of models) {
  try {
    const content = await run(model);
    process.stdout.write(JSON.stringify({task,model,content}));
    break;
  } catch (error) {
    if (model === models.at(-1)) throw error;
  }
}
if (!models.length) throw new Error('No compatible local model');

}
let input = '';
for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
const { request, previous, apiPort, utterance } = JSON.parse(input);
if (intent(request, previous) === 'agent') {
  const { createConfirmedAgent } = await import('./agent.mjs');
  try {
    const { name } = await createConfirmedAgent({ request, utterance, port: apiPort, confirm: true }, process.env.NOAH_LOCAL_COOKIE);
    process.stdout.write(JSON.stringify({ task: 'agent', model: 'device', content: name }));
  } catch {
    process.stderr.write('自分用Agentを作れませんでした。\n');
    process.exitCode = 1;
  }
} else {
  await generate(request, previous);
}
