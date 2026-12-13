import { eveChatContext, validEveMessages } from '../../../../../lib/eve-chat.ts';
import { isEveLocalBuildModel } from '../../../../../lib/eve-personal-build.ts';

const model = 'qwen2.5:1.5b';
let input = '';
for await (const chunk of process.stdin.setEncoding('utf8')) input += chunk;
const { request, previous } = JSON.parse(input);
const context = eveChatContext([
  ...(previous ? [{ role: 'assistant', content: previous }] : []),
  { role: 'user', content: request }
]);
if (!isEveLocalBuildModel(model) || !validEveMessages(context) || (previous && context.length !== 2))
  throw new Error('Invalid Eve context');
const response = await fetch('http://127.0.0.1:11434/api/chat', {
  method: 'POST', redirect: 'error', signal: AbortSignal.timeout(145000),
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ model, stream: false, think: false, options: { temperature: 0.2, num_predict: 1500 },
    messages: [{role:'system', content: 'You are Eve on a Cardputer. Turn the spoken request into one small self-contained HTML app. When editing, keep existing features and implement the last request. Return the updated document only. Output only complete HTML, starting with <!doctype html> and ending with </html>. Japanese UI. Inline CSS and JS, no network, no external resources. Keep it very small: under 1000 characters, no explanation.'}, ...context] })
});
if (!response.ok) throw new Error('Ollama HTTP ' + response.status);
const reply = await response.json();
// Accept surrounding Markdown or commentary, never save a truncated document.
const match = [...reply.message.content.matchAll(/<html\b[^>]*>[\s\S]*?<\/html>/gi)].at(-1);
if (!match || match[0].length > 5900 || !/<body\b/i.test(match[0]))
  throw new Error('Incomplete HTML');
const draft = '<!doctype html>\n' + match[0];
if (draft === previous) throw new Error('No change');
process.stdout.write(draft);
