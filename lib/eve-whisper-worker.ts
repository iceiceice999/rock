// Model setup and inference live off the UI thread. Only an explicit setup may fetch weights.
import './eve-whisper-scope.ts';
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';

const model = 'onnx-community/whisper-large-v3-turbo';
const revision = '20ccdf3fb3c2a33b7f66a4da0ce50b4b1c2db0c0';
const bytes = 644822195 + 439936716;
const worker = self as unknown as {
  postMessage(data: object): void;
  onmessage: (event: MessageEvent<{ install: boolean } | Float32Array>) => void;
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

worker.onmessage = async ({ data }) => {
  try {
    if (!(data instanceof Float32Array)) { await prepare(data.install); return; }
    if (!transcribe) throw Error('unprepared');
    const output = await transcribe(data, {
      language: 'ja', task: 'transcribe', chunk_length_s: 30, stride_length_s: 5,
      do_sample: false, return_timestamps: false,
    });
    worker.postMessage({ text: (Array.isArray(output) ? output[0] : output).text.trim() });
  } catch { worker.postMessage({ failed: true }); }
};
