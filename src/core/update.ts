// Logica pura dell'aggiornamento: confronto versioni, scelta dell'installer, impronte.

/** Confronta due versioni semver semplici ("v0.1.2", "0.2.0-beta.1"). >0 se a è più recente. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre = ''] = v.trim().replace(/^v/i, '').split('-', 2);
    return { nums: core.split('.').map((n) => parseInt(n, 10) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // una versione finale è più recente della sua anteprima
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

export interface ReleaseAsset {
  id: number;
  name: string;
  size: number;
}

/** L'installer Windows della release (Isola-Claude-Setup-<versione>.exe). */
export function pickInstaller(assets: readonly ReleaseAsset[]): ReleaseAsset | null {
  return assets.find((a) => /^Isola-Claude-Setup-.+\.exe$/i.test(a.name)) ?? null;
}

/** Legge SHA256SUMS.txt ("<hash>  <nome>" per riga) e restituisce l'impronta del file. */
export function shaFor(sums: string, fileName: string): string | null {
  for (const line of sums.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(.+?)\s*$/i.exec(line.trim());
    if (m && m[2] === fileName) return m[1].toLowerCase();
  }
  return null;
}
