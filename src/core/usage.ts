// Calcolo di contesto e limiti d'uso a partire dai dati dell'Agent SDK.
import type { UsageInfo, UsageLimit } from '../shared/types';

export interface RawWindow {
  /** Utilizzo: può arrivare come frazione 0..1 o percentuale 0..100. */
  utilization?: number | null;
  /** ISO string, epoch secondi o epoch ms. */
  resets_at?: string | number | null;
}

export interface RawRateLimits {
  five_hour?: RawWindow | null;
  seven_day?: RawWindow | null;
}

/**
 * Normalizza un utilizzo in percentuale 0..100.
 * scale 'pct': il valore è già in percentuale (API /usage).
 * scale 'auto': frazione se <= 1, altrimenti percentuale (eventi dello stream).
 */
export function toPct(u: number | null | undefined, scale: 'pct' | 'auto' = 'pct'): number | null {
  if (u == null || !Number.isFinite(u)) return null;
  const pct = scale === 'auto' && u <= 1 ? u * 100 : u;
  return Math.max(0, Math.min(100, pct));
}

/** Normalizza un istante di reset in epoch ms. */
export function toEpochMs(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    return v < 1e12 ? v * 1000 : v;
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

/** Sceglie il limite più vicino all'esaurimento tra 5 ore e settimanale. */
export function pickLimit(r: RawRateLimits | null | undefined): UsageLimit | null {
  if (!r) return null;
  const cands: UsageLimit[] = [];
  const f = toPct(r.five_hour?.utilization);
  if (f != null) cands.push({ kind: '5h', pct: f, resetsAt: toEpochMs(r.five_hour?.resets_at) });
  const w = toPct(r.seven_day?.utilization);
  if (w != null) cands.push({ kind: 'sett.', pct: w, resetsAt: toEpochMs(r.seven_day?.resets_at) });
  if (!cands.length) return null;
  return cands.reduce((a, b) => (b.pct > a.pct ? b : a));
}

/** Colore del limite: normale, attenzione (>80%), critico (>95%). */
export function limitLevel(pct: number): 'ok' | 'warn' | 'crit' {
  if (pct > 95) return 'crit';
  if (pct > 80) return 'warn';
  return 'ok';
}

/** "2h 14m", "3g 4h", "12m" fino al reset. */
export function formatReset(resetsAt: number | null, now = Date.now()): string {
  if (resetsAt == null) return '';
  let ms = Math.max(0, resetsAt - now);
  const d = Math.floor(ms / 86400000);
  ms -= d * 86400000;
  const h = Math.floor(ms / 3600000);
  ms -= h * 3600000;
  const m = Math.floor(ms / 60000);
  if (d > 0) return `${d}g ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/** Percentuale di contesto dai dati di getContextUsage(). */
export function contextPct(c: { percentage?: number | null; totalTokens?: number; maxTokens?: number } | null | undefined): number | null {
  if (!c) return null;
  if (typeof c.percentage === 'number' && Number.isFinite(c.percentage)) return Math.max(0, Math.min(100, c.percentage));
  if (c.totalTokens != null && c.maxTokens) return Math.max(0, Math.min(100, (c.totalTokens / c.maxTokens) * 100));
  return null;
}

export const EMPTY_USAGE: UsageInfo = { contextPct: null, limit: null, limitSource: 'non-disponibile' };

/** Aggiorna il limite con un evento rate_limit_event dello stream. */
export function applyRateLimitEvent(
  prev: UsageInfo,
  info: { rateLimitType?: string; utilization?: number; resetsAt?: number | string } | null | undefined,
): UsageInfo {
  if (!info || info.utilization == null) return prev;
  const kind: UsageLimit['kind'] | null =
    info.rateLimitType === 'five_hour' ? '5h' : info.rateLimitType === 'seven_day' ? 'sett.' : null;
  if (!kind) return prev;
  const pct = toPct(info.utilization, 'auto');
  if (pct == null) return prev;
  const next: UsageLimit = { kind, pct, resetsAt: toEpochMs(info.resetsAt ?? null) };
  const cur = prev.limit;
  // Se il limite esistente è dello stesso tipo, lo sostituiamo; altrimenti teniamo il più alto.
  const limit = !cur || cur.kind === kind || next.pct >= cur.pct ? next : cur;
  return { ...prev, limit, limitSource: prev.limitSource === 'abbonamento' && limit === cur ? 'abbonamento' : 'evento' };
}
