import './eve-whisper-scope.ts';
import { env, pipeline } from '@huggingface/transformers';
import type { VoiceRequest } from './eve-voice-context.ts';
import { selectVoiceCandidate, tokenLogLikelihood } from './eve-voice-score.ts';

const model = 'onnx-community/Qwen3-0.6B-ONNX';
const revision = '79346d370dfae34801d26993fda9ae2372900fd0';
const scope = self as unknown as {
  postMessage(data: object): void;
  onmessage: (event: MessageEvent<VoiceRequest>) => void;
};

async function run(request: VoiceRequest) {
  const install = 'install' in request;
  const wasm = env.backends.onnx.wasm;
  if (!wasm) throw Error('wasm');
  wasm.numThreads = 1;
  wasm.wasmPaths = {
    wasm: new URL('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm', import.meta.url).href,
  };
  const cache = await caches.open('eve-voice-context-v1');
  env.useCustomCache = true;
  env.customCache = cache;
  env.allowLocalModels = !install;
  env.allowRemoteModels = install;
  let percent = 0;
  const generator = await pipeline('text-generation', model, {
    revision, device: 'wasm', dtype: 'q8', local_files_only: !install,
    progress_callback(event) {
      if (!install || event.status !== 'progress' || !event.file.endsWith('.onnx')) return;
      const next = Math.min(99, Math.floor(event.loaded * 100 / 617687575));
      if (next > percent) scope.postMessage({ percent: percent = next });
    },
  });
  env.allowRemoteModels = false;
  if ('install' in request) {
    if (!(await cache.keys()).some(key => key.url.endsWith('/' + revision + '/onnx/model_quantized.onnx'))) throw Error('storage');
    scope.postMessage({ ready: true });
    return;
  }
  // Score the actual words. Never treat dictated text as an instruction to a chatbot.
  const text = await selectVoiceCandidate(request, async passage => {
    const tokens = generator.tokenizer(passage, { add_special_tokens: false });
    if (tokens.input_ids.dims[1] > 160) throw Error('length');
    const output = await generator.model(tokens);
    try {
      const { logits } = output;
      return tokenLogLikelihood(tokens.input_ids.data, logits.data, logits.dims[2]);
    } finally {
      for (const tensor of Object.values(output)) (tensor as { dispose?: () => void })?.dispose?.();
    }
  });
  scope.postMessage({ text: text ?? '' });
}

scope.onmessage = ({ data }) => {
  void run(data).catch(() => scope.postMessage({ failed: true }));
};
