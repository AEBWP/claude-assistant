import { describe, expect, it } from 'vitest';
import { applyRateLimitEvent, contextPct, EMPTY_USAGE, formatReset, limitLevel, pickLimit, toEpochMs, toPct } from '../src/core/usage';

describe('usage', () => {
  it('normalizza le percentuali', () => {
    expect(toPct(42)).toBe(42);
    expect(toPct(0.5, 'auto')).toBe(50);
    expect(toPct(0.5)).toBe(0.5);
    expect(toPct(140)).toBe(100);
    expect(toPct(null)).toBeNull();
  });
  it('normalizza gli istanti', () => {
    expect(toEpochMs(1700000000)).toBe(1700000000000);
    expect(toEpochMs(1700000000000)).toBe(1700000000000);
    expect(toEpochMs('2026-01-01T00:00:00Z')).toBe(Date.UTC(2026, 0, 1));
    expect(toEpochMs('boh')).toBeNull();
  });
  it('sceglie il limite più alto tra 5h e settimanale', () => {
    const l = pickLimit({ five_hour: { utilization: 30, resets_at: null }, seven_day: { utilization: 81, resets_at: '2026-01-02T00:00:00Z' } });
    expect(l?.kind).toBe('sett.');
    expect(l?.pct).toBe(81);
    expect(pickLimit({})).toBeNull();
  });
  it('classifica il livello', () => {
    expect(limitLevel(50)).toBe('ok');
    expect(limitLevel(85)).toBe('warn');
    expect(limitLevel(97)).toBe('crit');
  });
  it('formatta il tempo al reset', () => {
    const now = 0;
    expect(formatReset(12 * 60000, now)).toBe('12m');
    expect(formatReset(2 * 3600000 + 14 * 60000, now)).toBe('2h 14m');
    expect(formatReset(3 * 86400000 + 4 * 3600000, now)).toBe('3g 4h');
    expect(formatReset(null)).toBe('');
  });
  it('calcola il contesto', () => {
    expect(contextPct({ percentage: 37 })).toBe(37);
    expect(contextPct({ totalTokens: 50, maxTokens: 200 })).toBe(25);
    expect(contextPct(null)).toBeNull();
  });
  it('applica gli eventi di limite', () => {
    const u = applyRateLimitEvent(EMPTY_USAGE, { rateLimitType: 'five_hour', utilization: 0.9, resetsAt: 1700000000 });
    expect(u.limit).toEqual({ kind: '5h', pct: 90, resetsAt: 1700000000000 });
    expect(u.limitSource).toBe('evento');
    expect(applyRateLimitEvent(u, { rateLimitType: 'overage', utilization: 1 })).toBe(u);
  });
});
