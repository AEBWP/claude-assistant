// Trascrizione vocale locale con Whisper (transformers.js) in un worker.
// Il modello viene scaricato da Hugging Face al primo uso e resta in cache.
import { env, pipeline } from '@huggingface/transformers';

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>;

const origin = self.location.origin;
env.allowLocalModels = false;
env.useWasmCache = false;
const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } };
if (onnx.wasm) {
  onnx.wasm.wasmPaths = { mjs: `${origin}/ort/ort-wasm-simd-threaded.asyncify.mjs`, wasm: `${origin}/ort/ort-wasm-simd-threaded.asyncify.wasm` };
  onnx.wasm.numThreads = 1;
}

let asr: Promise<Asr> | null = null;
let loadedModel = '';

function load(model: string): Promise<Asr> {
  if (asr && loadedModel === model) return asr;
  loadedModel = model;
  self.postMessage({ type: 'status', status: 'loading', progress: 0 });
  asr = pipeline('automatic-speech-recognition', `onnx-community/whisper-${model}`, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p: { status?: string; progress?: number }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') self.postMessage({ type: 'status', status: 'loading', progress: p.progress });
    },
  }).then((p) => {
    self.postMessage({ type: 'status', status: 'ready' });
    return p as unknown as Asr;
  });
  asr.catch((e) => {
    asr = null;
    self.postMessage({ type: 'status', status: 'error', error: String(e?.message ?? e) });
  });
  return asr;
}

self.onmessage = async (ev: MessageEvent) => {
  const m = ev.data as { type: string; id?: number; audio?: Float32Array; language?: string; model?: string };
  if (m.type === 'load') {
    void load(m.model ?? 'base').catch(() => undefined);
    return;
  }
  if (m.type !== 'transcribe' || !m.audio) return;
  try {
    const p = await load(m.model ?? 'base');
    const out = await p(m.audio, { language: m.language ?? 'italian', task: 'transcribe', chunk_length_s: 30, stride_length_s: 0 });
    const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
    self.postMessage({ type: 'result', id: m.id, text });
  } catch (e) {
    self.postMessage({ type: 'result', id: m.id, text: '', error: String((e as Error)?.message ?? e) });
  }
};
