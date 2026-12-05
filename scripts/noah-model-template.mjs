import { createHash } from 'node:crypto';
import { InstallError } from './noah-source-fetch.mjs';

const digest = text => createHash('sha256').update(text).digest('hex');

// Only the reviewed, hash-pinned template may be transformed. No downloaded
// template code is executed on the host and no original model is overwritten.
// Qwen3 "thinking" template that Hugging Face serves for Qwen3 GGUFs, including the
// non-thinking Instruct-2507: remove its two thinking parts and the result must be
// byte-identical to Ollama's own qwen3:4b-instruct-2507 template (hash-pinned).
const QWEN3_THINK_HISTORY = '{{ if (and $.IsThinkSet (and .Thinking (or $last (gt $i $lastUserIdx)))) -}}\n<think>{{ .Thinking }}</think>\n{{ end -}}\n';
const QWEN3_THINK_OPEN = '<|im_start|>assistant\n<think>\n';

function instructTemplate(source, template) {
  if (typeof template !== 'string' || Buffer.byteLength(template) > 32768 || digest(template) !== source.templateSha256
      || template.split(QWEN3_THINK_HISTORY).length !== 2 || template.split(QWEN3_THINK_OPEN).length !== 2)
    throw new InstallError('元モデルの文章の雛形を照合できません。自動変更せず停止しました。', 409);
  const result = template.replace(QWEN3_THINK_HISTORY, '').replace(QWEN3_THINK_OPEN, '<|im_start|>assistant\n');
  if (digest(result) !== source.resultTemplateSha256)
    throw new InstallError('文章の雛形を直した版を照合できません。', 409);
  return result;
}

export function deriveModelTemplate(model, template) {
  if (model?.createdFrom?.transform === 'qwen3-instruct-no-think/1') return instructTemplate(model.createdFrom, template);
  const source = model?.derivedFrom;
  if (source?.transform !== 'tool-functions-json/1' || typeof template !== 'string'
      || Buffer.byteLength(template) > 32768 || digest(template) !== source.templateSha256
      || template.split('{{ .Function }}').length !== 2)
    throw new InstallError('元モデルのTool定義を照合できません。自動変更せず停止しました。', 409);
  const result = template.replace('{{ .Function }}', '{{ json .Function }}');
  if (digest(result) !== source.resultTemplateSha256)
    throw new InstallError('モデルのTool修正版を照合できません。', 409);
  return result;
}
