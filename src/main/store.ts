// Stato condiviso dell'app nel processo principale, inviato alle finestre.
import { EVENTS, type ArtifactsEvent } from '../shared/ipc';
import type { AppSnapshot, Artifact, Attention, GraphPatch, ModeEvent, Settings } from '../shared/types';
import { applyPatch, emptyGraph, type GraphState } from '../core/graph';
import { EMPTY_USAGE } from '../core/usage';
import { MAX_ARTIFACTS } from '../core/artifacts';

/** Risposta usata quando una scheda interattiva viene chiusa senza rispondere. */
export const CLOSED_ANSWER = '__chiusa__';

type Broadcast = (channel: string, payload: unknown) => void;

export class AppStore {
  snapshot: AppSnapshot = {
    activity: 'attesa',
    action: '',
    progress: null,
    steps: null,
    threads: [],
    usage: { ...EMPTY_USAGE },
    immersive: false,
    lastAnswer: '',
    caption: null,
    error: null,
    authOk: true,
  };
  private attentions: Attention[] = [];
  graph: GraphState = emptyGraph();
  artifacts: Artifact[] = [];
  private answerWaiters = new Map<string, (text: string) => void>();
  mode: ModeEvent = { phase: 'standard', at: 0 };
  private pending = false;

  constructor(private broadcast: Broadcast) {}

  /** Aggiorna lo stato e lo invia alle finestre (al massimo ~20 volte al secondo). */
  patch(p: Partial<AppSnapshot>): void {
    Object.assign(this.snapshot, p);
    if (this.pending) return;
    this.pending = true;
    setTimeout(() => {
      this.pending = false;
      this.broadcast(EVENTS.state, this.snapshot);
    }, 50);
  }

  get attention(): Attention | null {
    return this.attentions[0] ?? null;
  }

  pushAttention(a: Attention): void {
    // Un solo riepilogo informativo alla volta: il nuovo sostituisce il vecchio.
    if (a.kind === 'risposta' || a.kind === 'completato') this.attentions = this.attentions.filter((x) => x.kind !== 'risposta' && x.kind !== 'completato');
    this.attentions.push(a);
    this.emitAttention();
  }

  removeAttention(id: string): void {
    const before = this.attentions.length;
    this.attentions = this.attentions.filter((a) => a.id !== id);
    if (this.attentions.length !== before) this.emitAttention();
  }

  clearAttentions(filter?: (a: Attention) => boolean): void {
    this.attentions = filter ? this.attentions.filter((a) => !filter(a)) : [];
    this.emitAttention();
  }

  allAttentions(): Attention[] {
    return this.attentions.slice();
  }

  private emitAttention(): void {
    this.broadcast(EVENTS.attention, { current: this.attention, all: this.attentions });
  }

  addGraph(p: GraphPatch): GraphPatch {
    const applied = applyPatch(this.graph, p);
    if (applied.nodes.length || applied.edges.length || applied.reset) this.broadcast(EVENTS.graph, applied);
    return applied;
  }

  fullGraph(): GraphPatch {
    return { nodes: this.graph.nodes.slice(), edges: this.graph.edges.slice(), reset: true };
  }

  addArtifact(a: Artifact, show: boolean): void {
    const all = [a, ...this.artifacts.filter((x) => x.id !== a.id)];
    this.artifacts = all.slice(0, MAX_ARTIFACTS);
    for (const old of all.slice(MAX_ARTIFACTS)) this.settleAnswer(old.id, CLOSED_ANSWER);
    const ev: ArtifactsEvent = { list: this.artifacts, focus: a.id, show };
    this.broadcast(EVENTS.artifacts, ev);
  }

  removeArtifact(id: string): void {
    this.settleAnswer(id, CLOSED_ANSWER);
    this.artifacts = this.artifacts.filter((x) => x.id !== id);
    const ev: ArtifactsEvent = { list: this.artifacts, show: this.artifacts.length > 0 };
    this.broadcast(EVENTS.artifacts, ev);
  }

  /** Aspetta la risposta dell'utente a una scheda interattiva. */
  awaitAnswer(id: string, signal?: AbortSignal): Promise<string> {
    return new Promise((resolve) => {
      this.answerWaiters.set(id, resolve);
      signal?.addEventListener('abort', () => this.settleAnswer(id, CLOSED_ANSWER), { once: true });
    });
  }

  /** L'utente ha risposto da una scheda (scelta rapida o testo). */
  answerArtifact(id: string, text: string): void {
    const a = this.artifacts.find((x) => x.id === id);
    if (!a?.ask || a.ask.answer != null) return;
    a.ask = { ...a.ask, answer: text };
    const ev: ArtifactsEvent = { list: this.artifacts, show: true };
    this.broadcast(EVENTS.artifacts, ev);
    this.settleAnswer(id, text);
  }

  private settleAnswer(id: string, text: string): void {
    const w = this.answerWaiters.get(id);
    this.answerWaiters.delete(id);
    w?.(text);
  }

  clearArtifacts(): void {
    for (const a of this.artifacts) this.settleAnswer(a.id, CLOSED_ANSWER);
    this.artifacts = [];
    const ev: ArtifactsEvent = { list: [], show: false };
    this.broadcast(EVENTS.artifacts, ev);
  }

  setMode(m: ModeEvent): void {
    this.mode = m;
    this.broadcast(EVENTS.mode, m);
  }

  settingsChanged(s: Settings): void {
    this.broadcast(EVENTS.settings, s);
  }

  toast(text: string): void {
    this.broadcast(EVENTS.toast, { text });
  }
}
