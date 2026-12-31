// Model setup and inference live off the UI thread. Only an explicit setup may fetch weights.
import './eve-whisper-scope.ts';
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { EveWhisperRequest } from './eve-whisper.ts';
import { whisperAlternatives } from './eve-whisper-alternatives.ts';

const model = 'onnx-community/whisper-large-v3-turbo';
const revision = '20ccdf3fb3c2a33b7f66a4da0ce50b4b1c2db0c0';
const bytes = 644822195 + 439936716;
const worker = self as unknown as {
  postMessage(data: object): void;
  onmessage: (event: MessageEvent<EveWhisperRequest | Float32Array>) => void;
};
let transcribe: AutomaticSpeechRecognitionPipeline | undefined;

async function prepare(install: boolean) {
  // Use the matching runtime shipped with Transformers.js, not a third-party script.
  const wasm = env.backends.onnx.wasm;
  if (!wasm) throw Error('wasm');
  wasm.numThreads = 1;
  wasm.wasmPaths = {
    wasm: new URL('../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm', import.meta.url).href,
  };
  const cache = await caches.open('eve-whisper-v1');
  env.useCustomCache = true;
  env.customCache = cache;
  env.allowLocalModels = !install;
  env.allowRemoteModels = install;
  const loaded = new Map<string, number>();
  let percent = 0;
  const engine = await pipeline('automatic-speech-recognition', model, {
    revision, device: 'wasm', dtype: 'q8', local_files_only: !install,
    progress_callback(event) {
      if (event.status !== 'progress' || !event.file.endsWith('.onnx')) return;
      loaded.set(event.file, event.loaded);
      const next = Math.min(99, Math.floor([...loaded.values()].reduce((a, b) => a + b, 0) * 100 / bytes));
      if (next > percent) worker.postMessage({ percent: percent = next });
    },
  });
  env.allowRemoteModels = false;
  const keys = (await cache.keys()).map(key => key.url);
  for (const name of ['encoder_model_quantized', 'decoder_model_merged_quantized']) {
    if (!keys.some(url => url.endsWith('/' + revision + '/onnx/' + name + '.onnx'))) throw Error('storage');
  }
  transcribe = engine;
  worker.postMessage({ ready: true });
}

worker.onmessage = async event => {
  // Dedicated workers normally receive an empty origin from their creator.
  if (event.origin !== '' && event.origin !== self.location.origin) return;
  const { data } = event;
  try {
    if ('install' in data) { await prepare(data.install); return; }
    if (!transcribe) throw Error('unprepared');
    // 以前の音声だけのメッセージも日本語として処理する。言語は発話ごとに指定する。
    const { samples, language } = data instanceof Float32Array ? { samples: data, language: 'ja' } : data;
    // Overlapping windows are merged by the pipeline, so observe only single-window audio.
    let observed: ReturnType<typeof whisperAlternatives> | undefined;
    if ('context' in data && data.context && samples.length <= 30 * 16_000) {
      try { observed = whisperAlternatives(transcribe.tokenizer); }
      catch { /* Missing optional observation support must not prevent transcription. */ }
    }
    const output = await transcribe(samples, {
      ...(language !== 'auto' && { language }), task: 'transcribe', chunk_length_s: 30, stride_length_s: 5,
      do_sample: false, return_timestamps: false,
      ...(observed && { logits_processor: observed.list }),
    });
    const text = (Array.isArray(output) ? output[0] : output).text.trim();
    worker.postMessage({ text, ...(observed && { alternatives: observed.texts(text) }) });
  } catch { worker.postMessage({ failed: true }); }
};
