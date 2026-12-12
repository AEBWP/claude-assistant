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
  // più thread solo se la pagina è isolata (serve SharedArrayBuffer)
  const cores = (self.navigator as Navigator | undefined)?.hardwareConcurrency ?? 2;
  onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor(cores / 2))) : 1;
}

/** WebGPU è molto più veloce del calcolo su CPU: si usa quando la scheda video lo permette. */
async function gpuAvailable(): Promise<boolean> {
  try {
    const gpu = (self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

let asr: Promise<Asr> | null = null;
let loadedModel = '';

function load(model: string): Promise<Asr> {
  if (asr && loadedModel === model) return asr;
  loadedModel = model;
  self.postMessage({ type: 'status', status: 'loading', progress: 0 });
  const progress_callback = (p: { status?: string; progress?: number }) => {
    if (p.status === 'progress' && typeof p.progress === 'number') self.postMessage({ type: 'status', status: 'loading', progress: p.progress });
  };
  const id = `onnx-community/whisper-${model}`;
  const onWasm = () => pipeline('automatic-speech-recognition', id, { dtype: 'q8', device: 'wasm', progress_callback });
  asr = (async () => {
    let p: unknown;
    if (await gpuAvailable()) {
      try {
        p = await pipeline('automatic-speech-recognition', id, { dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, device: 'webgpu', progress_callback });
        // prima esecuzione a vuoto: compila gli shader ora e non alla prima frase
        await (p as Asr)(new Float32Array(16000), { language: 'italian', task: 'transcribe' });
      } catch {
        p = await onWasm();
      }
    } else p = await onWasm();
    self.postMessage({ type: 'status', status: 'ready' });
    return p as Asr;
  })();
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
    const out = await p(m.audio, { language: m.language ?? 'italian', task: 'transcribe', chunk_length_s: 30, stride_length_s: 0, max_new_tokens: 220, no_repeat_ngram_size: 4 });
    const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text;
    self.postMessage({ type: 'result', id: m.id, text });
  } catch (e) {
    self.postMessage({ type: 'result', id: m.id, text: '', error: String((e as Error)?.message ?? e) });
  }
};
