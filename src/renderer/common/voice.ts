// Acquisizione dal microfono e trascrizione a segmenti con Whisper.
// Ogni ~1,2 s il segmento corrente viene ritrascritto (testo provvisorio);
// dopo una pausa nel parlato o 25 s il segmento viene confermato.
import { cleanWhisper } from '../../core/transcript';

export type VoiceStatus = 'loading' | 'ready' | 'error' | 'mic-error';

export interface VoiceCallbacks {
  onPartial(text: string): void;
  onCommit(text: string): void;
  onAmp(amp: number): void;
  onStatus(status: VoiceStatus, detail?: string): void;
}

const RATE = 16000;
const TICK_MS = 400;
const MAX_SEG_S = 25;
const SILENCE_S = 0.9;
const SILENCE_RMS = 0.012;

let worker: Worker | null = null;
let reqId = 0;
const waiting = new Map<number, (text: string) => void>();
const statusListeners = new Set<(s: VoiceStatus, d?: string) => void>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (ev) => {
    const m = ev.data as { type: string; id?: number; text?: string; status?: VoiceStatus; progress?: number; error?: string };
    if (m.type === 'result' && m.id != null) {
      waiting.get(m.id)?.(m.text ?? '');
      waiting.delete(m.id);
    } else if (m.type === 'status' && m.status) {
      statusListeners.forEach((l) => l(m.status!, m.status === 'loading' ? String(Math.round(m.progress ?? 0)) : m.error));
    }
  };
  return worker;
}

function transcribe(audio: Float32Array, language: string, model: string): Promise<string> {
  const id = ++reqId;
  return new Promise((resolve) => {
    waiting.set(id, (t) => resolve(cleanWhisper(t)));
    getWorker().postMessage({ type: 'transcribe', id, audio, language, model }, [audio.buffer]);
  });
}

/** Precarica il modello (il primo uso scarica circa 80 MB). */
export function preloadVoice(model: string): void {
  getWorker().postMessage({ type: 'load', model });
}

export class VoiceInput {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private proc: ScriptProcessorNode | null = null;
  private chunks: Float32Array[] = [];
  private len = 0;
  private sentLen = 0;
  private lastVoice = 0;
  private timer = 0;
  private busy = false;
  private finals: Float32Array[] = [];
  /** Durata dell'ultima trascrizione provvisoria: se il PC è lento se ne fanno meno. */
  private lastCost = 0;
  private nextPartial = 0;
  private paused = false;
  private active = false;
  private statusL: (s: VoiceStatus, d?: string) => void;

  constructor(private cb: VoiceCallbacks, private language = 'italian', private model = 'base') {
    this.statusL = (s, d) => this.cb.onStatus(s, d);
  }

  async start(): Promise<boolean> {
    if (this.active) return true;
    this.active = true;
    this.paused = false;
    statusListeners.add(this.statusL);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      this.cb.onStatus('mic-error', String((e as Error)?.message ?? e));
      this.active = false;
      return false;
    }
    if (!this.active) {
      this.release();
      return false;
    }
    this.ctx = new AudioContext({ sampleRate: RATE });
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.proc = this.ctx.createScriptProcessor(4096, 1, 1);
    this.proc.onaudioprocess = (e) => this.onAudio(e.inputBuffer.getChannelData(0));
    src.connect(this.proc);
    this.proc.connect(this.ctx.destination);
    this.lastVoice = performance.now();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    getWorker();
    return true;
  }

  private onAudio(data: Float32Array): void {
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    this.cb.onAmp(this.paused ? 0 : Math.min(1, rms * 9));
    if (this.paused || !this.active) return;
    this.chunks.push(new Float32Array(data));
    this.len += data.length;
    if (rms > SILENCE_RMS) this.lastVoice = performance.now();
  }

  private take(): Float32Array {
    const out = new Float32Array(this.len);
    let o = 0;
    for (const c of this.chunks) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  }

  /** Chiude il segmento corrente: verrà trascritto in modo definitivo. */
  private cut(): void {
    if (this.len < RATE * 0.3) {
      this.chunks = [];
      this.len = 0;
      this.sentLen = 0;
      return;
    }
    this.finals.push(this.take());
    this.chunks = [];
    this.len = 0;
    this.sentLen = 0;
  }

  private async tick(): Promise<void> {
    if (this.busy || !this.active) return;
    const silent = (performance.now() - this.lastVoice) / 1000 > SILENCE_S;
    if (this.len > RATE * MAX_SEG_S || (silent && this.len > RATE * 2)) this.cut();
    this.busy = true;
    try {
      const fin = this.finals.shift();
      if (fin) {
        const t = await transcribe(fin, this.language, this.model);
        if (this.active) this.cb.onCommit(t);
      } else if (this.len > this.sentLen + RATE * 0.5 && !this.paused && performance.now() >= this.nextPartial) {
        this.sentLen = this.len;
        const t0 = performance.now();
        const t = await transcribe(this.take(), this.language, this.model);
        this.lastCost = performance.now() - t0;
        // aspetta almeno quanto è durata l'ultima trascrizione: la conferma finale non resta in coda
        this.nextPartial = performance.now() + this.lastCost;
        if (this.active && this.finals.length === 0) this.cb.onPartial(t);
      }
    } finally {
      this.busy = false;
    }
  }

  pause(): void {
    if (!this.active || this.paused) return;
    this.paused = true;
    this.cut();
    void this.tick();
  }

  resume(): void {
    this.paused = false;
    this.lastVoice = performance.now();
  }

  /** Trascrive l'audio rimasto e chiude. Non aspetta più di maxMs. */
  async finish(maxMs = 3000): Promise<void> {
    if (!this.active) return;
    this.cut();
    this.paused = true;
    const end = performance.now() + maxMs;
    while ((this.finals.length || this.busy) && performance.now() < end) {
      if (!this.busy) void this.tick();
      await new Promise((r) => setTimeout(r, 60));
    }
    this.cancel();
  }

  cancel(): void {
    this.active = false;
    this.finals = [];
    this.chunks = [];
    this.len = 0;
    this.release();
  }

  private release(): void {
    clearInterval(this.timer);
    statusListeners.delete(this.statusL);
    try {
      this.proc?.disconnect();
    } catch {
      // già scollegato
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => undefined);
    this.proc = null;
    this.stream = null;
    this.ctx = null;
    this.cb.onAmp(0);
  }
}
