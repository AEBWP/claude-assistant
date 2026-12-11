// Tracciamento dei thread paralleli (sotto-agenti) a partire dagli eventi dell'SDK.
import type { ThreadInfo, ThreadStatus } from '../shared/types';
import { THREAD_HUES } from './colors';
import { describeTool } from './permissions';

const MAX_LOG = 60;
const MAX_FILES = 12;
/** Dopo quanto un thread finito sparisce dalla vista. */
export const FINISHED_TTL_MS = 2500;

interface Entry extends ThreadInfo {
  toolUseId: string;
  finishedAt: number | null;
}

const MODEL_LABELS: Record<string, string> = { ricerca: 'Sonnet', esecutore: 'Haiku', esperto: 'Opus' };

export function modelLabel(subagentType: string | undefined): string {
  if (!subagentType) return 'Claude';
  return MODEL_LABELS[subagentType] ?? 'Claude';
}

const shortTime = (ts: number) => new Date(ts).toLocaleTimeString('it-IT', { hour12: false });

export class ThreadTracker {
  private byId = new Map<string, Entry>();
  private byToolUse = new Map<string, string>();
  private hueCursor = 0;

  constructor(private now: () => number = Date.now) {}

  start(taskId: string, toolUseId: string | undefined, description: string, subagentType?: string): void {
    if (this.byId.has(taskId)) return;
    const used = new Set([...this.byId.values()].filter((t) => t.status === 'running').map((t) => t.hue));
    let hue = THREAD_HUES[this.hueCursor % THREAD_HUES.length];
    for (let i = 0; i < THREAD_HUES.length; i++) {
      const h = THREAD_HUES[(this.hueCursor + i) % THREAD_HUES.length];
      if (!used.has(h)) {
        hue = h;
        this.hueCursor += i + 1;
        break;
      }
    }
    const t = this.now();
    const e: Entry = {
      id: taskId,
      name: (description || 'Thread').slice(0, 48),
      model: modelLabel(subagentType),
      tool: '—',
      status: 'running',
      progress: null,
      startedAt: t,
      log: [],
      files: [],
      hue,
      toolUseId: toolUseId ?? '',
      finishedAt: null,
    };
    this.byId.set(taskId, e);
    if (toolUseId) this.byToolUse.set(toolUseId, taskId);
    this.log(taskId, 'Avvio del thread');
  }

  /** Id del thread che ha generato un messaggio con questo parent_tool_use_id. */
  taskForToolUse(parentToolUseId: string | null | undefined): string | null {
    if (!parentToolUseId) return null;
    return this.byToolUse.get(parentToolUseId) ?? null;
  }

  log(taskId: string, text: string): void {
    const e = this.byId.get(taskId);
    if (!e) return;
    e.log.push({ ts: this.now(), text });
    if (e.log.length > MAX_LOG) e.log.splice(0, e.log.length - MAX_LOG);
  }

  toolUse(taskId: string, toolName: string, input: unknown): void {
    const e = this.byId.get(taskId);
    if (!e) return;
    e.tool = toolName;
    this.log(taskId, describeTool(toolName, input));
    const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const p = (o.file_path ?? o.notebook_path) as unknown;
    if (typeof p === 'string') {
      const name = p.split(/[\\/]/).filter(Boolean).slice(-2).join('/');
      e.files = [...e.files.filter((f) => f !== name), name].slice(-MAX_FILES);
    }
  }

  setProgress(taskId: string, progress: number | null): void {
    const e = this.byId.get(taskId);
    if (e) e.progress = progress == null ? null : Math.max(0, Math.min(1, progress));
  }

  progressSummary(taskId: string, summary: string | undefined, lastTool: string | undefined): void {
    const e = this.byId.get(taskId);
    if (!e) return;
    if (lastTool) e.tool = lastTool;
    if (summary) this.log(taskId, summary.slice(0, 160));
  }

  finish(taskId: string, status: Exclude<ThreadStatus, 'running'>, summary?: string): void {
    const e = this.byId.get(taskId);
    if (!e || e.status !== 'running') return;
    e.status = status;
    e.progress = status === 'done' ? 1 : e.progress;
    e.finishedAt = this.now();
    this.log(taskId, status === 'done' ? 'Completato' : status === 'stopped' ? 'Interrotto' : 'Non riuscito');
    if (summary) this.log(taskId, summary.slice(0, 200));
  }

  /** Chiude tutti i thread ancora aperti (fine del turno). */
  finishAll(status: Exclude<ThreadStatus, 'running'> = 'done'): void {
    for (const e of this.byId.values()) if (e.status === 'running') this.finish(e.id, status);
  }

  /** Rimuove i thread finiti da più di FINISHED_TTL_MS. Restituisce true se ha tolto qualcosa. */
  prune(): boolean {
    const t = this.now();
    let changed = false;
    for (const [id, e] of this.byId) {
      if (e.finishedAt != null && t - e.finishedAt > FINISHED_TTL_MS) {
        this.byId.delete(id);
        if (e.toolUseId) this.byToolUse.delete(e.toolUseId);
        changed = true;
      }
    }
    return changed;
  }

  get(taskId: string): ThreadInfo | undefined {
    return this.byId.get(taskId);
  }

  running(): number {
    return [...this.byId.values()].filter((e) => e.status === 'running').length;
  }

  list(): ThreadInfo[] {
    return [...this.byId.values()].map(({ toolUseId: _a, finishedAt: _b, ...t }) => ({ ...t, log: t.log.slice(), files: t.files.slice() }));
  }

  clear(): void {
    this.byId.clear();
    this.byToolUse.clear();
  }
}

export function formatLogTime(ts: number): string {
  return shortTime(ts);
}
