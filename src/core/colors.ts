// Colori: conversioni e varianti di tonalità dell'accento per i thread.

export type RGB = [number, number, number];

export function hex2rgb(h: string): RGB {
  const s = h.replace('#', '');
  const full = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as RGB;
}

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Variante dell'accento ruotata di d gradi, con saturazione e luminosità leggibili. */
export function hueShift(c: RGB, d: number): RGB {
  const [r, g, b] = c.map((v) => v / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const dd = mx - mn;
  let h = 0;
  let l = (mx + mn) / 2;
  let sa = dd ? dd / (1 - Math.abs(2 * l - 1)) : 0;
  if (dd) h = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
  h = (h * 60 + d + 360) % 360;
  sa = Math.max(sa, 0.6);
  l = clamp(l, 0.5, 0.68);
  const q = (1 - Math.abs(2 * l - 1)) * sa;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - (q / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

export const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * k) as RGB;
export const rgba = (c: RGB, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Spostamenti di tonalità assegnati ai thread, in ordine. */
export const THREAD_HUES = [40, -45, 95, -100, 150, -150];
