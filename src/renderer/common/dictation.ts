// Dettatura modificabile: la voce scrive nella casella, l'utente può
// correggere con la tastiera (la dettatura si mette in pausa) e riprendere.
import { commit, emptyTranscript, finalText, setPartial, userEdit, type TranscriptState } from '../../core/transcript';
import { VoiceInput, type VoiceStatus } from './voice';

export interface DictationHooks {
  onPause(paused: boolean): void;
  onChange(): void;
  onStatus(text: string): void;
  onAmp(amp: number): void;
}

export class Dictation {
  on = false;
  paused = false;
  amp = 0;
  startedAt = 0;
  pausedAt = 0;
  private tr: TranscriptState = emptyTranscript();
  private voice: VoiceInput | null = null;

  constructor(
    private ta: HTMLTextAreaElement,
    private hooks: DictationHooks,
    private opts: () => { language: string; model: string },
  ) {
    ta.addEventListener('focus', () => this.pause());
    ta.addEventListener('input', () => {
      this.tr = userEdit(this.tr, ta.value, ta.selectionStart);
      this.pause();
      hooks.onChange();
    });
    ta.addEventListener('click', () => {
      if (this.paused) this.tr = userEdit(this.tr, ta.value, ta.selectionStart);
    });
    ta.addEventListener('keyup', () => {
      if (this.paused) this.tr = userEdit(this.tr, ta.value, ta.selectionStart);
    });
  }

  private render(): void {
    this.ta.value = this.tr.text;
    if (document.activeElement !== this.ta) {
      const c = this.tr.anchor + this.tr.partialLen;
      this.ta.setSelectionRange(c, c);
    }
    this.hooks.onChange();
  }

  /** true se il microfono è stato acceso in questa composizione. */
  get mic(): boolean {
    return this.voice != null;
  }

  /** Apre la casella per scrivere a mano, senza microfono. */
  startTyping(): void {
    if (this.on) return;
    this.on = true;
    this.paused = true;
    this.pausedAt = performance.now() / 1000;
    this.tr = emptyTranscript();
    this.ta.value = '';
    this.hooks.onStatus('');
    this.hooks.onPause(true);
  }

  async start(): Promise<void> {
    if (this.on) return;
    this.on = true;
    this.tr = emptyTranscript();
    this.ta.value = '';
    await this.startMic();
  }

  /** Accende il microfono: il testo dettato si aggiunge a quello già scritto. */
  async startMic(): Promise<void> {
    if (!this.on || this.voice) return;
    this.tr = userEdit(this.tr, this.ta.value, this.ta.value.length);
    this.paused = false;
    this.startedAt = performance.now() / 1000;
    this.ta.blur();
    this.hooks.onPause(false);
    this.hooks.onStatus('');
    const o = this.opts();
    this.voice = new VoiceInput(
      {
        onPartial: (t) => {
          this.tr = setPartial(this.tr, t);
          this.render();
        },
        onCommit: (t) => {
          this.tr = commit(setPartial(this.tr, t));
          this.render();
        },
        onAmp: (a) => (this.amp = a),
        onStatus: (s: VoiceStatus, d) => {
          if (s === 'loading') this.hooks.onStatus(`Preparo il riconoscimento vocale… ${d ?? ''}%`);
          else if (s === 'ready') this.hooks.onStatus('');
          else if (s === 'mic-error') this.hooks.onStatus('Microfono non disponibile · scrivi il testo');
          else this.hooks.onStatus('Riconoscimento vocale non disponibile · scrivi il testo');
        },
      },
      o.language,
      o.model,
    );
    await this.voice.start();
  }

  pause(): void {
    if (!this.on || this.paused) return;
    this.paused = true;
    this.pausedAt = performance.now() / 1000;
    this.voice?.pause();
    this.hooks.onPause(true);
  }

  resume(): void {
    if (!this.on || !this.paused) return;
    if (!this.voice) {
      void this.startMic();
      return;
    }
    this.tr = userEdit(this.tr, this.ta.value, document.activeElement === this.ta ? this.ta.selectionStart : this.ta.value.length);
    this.paused = false;
    this.startedAt += performance.now() / 1000 - this.pausedAt;
    this.voice?.resume();
    this.ta.blur();
    this.hooks.onPause(false);
  }

  /** Chiude la dettatura e restituisce il testo da inviare. */
  async finish(): Promise<string> {
    if (!this.on) return '';
    const v = this.voice;
    this.on = false;
    if (v && !this.paused) await v.finish(2500);
    else v?.cancel();
    this.voice = null;
    this.amp = 0;
    // il testo nella casella è quello che conta (comprese le correzioni)
    this.tr = userEdit(this.tr, this.ta.value, this.ta.value.length);
    return finalText(this.tr);
  }

  cancel(): void {
    this.on = false;
    this.paused = false;
    this.voice?.cancel();
    this.voice = null;
    this.amp = 0;
    this.ta.value = '';
    this.tr = emptyTranscript();
  }
}
