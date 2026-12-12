import { describe, expect, it } from 'vitest';
import { compareVersions, pickInstaller, shaFor } from '../src/core/update';

describe('compareVersions', () => {
  it('ordina le versioni', () => {
    expect(compareVersions('v0.1.2', '0.1.1')).toBeGreaterThan(0);
    expect(compareVersions('0.1.1', 'v0.1.1')).toBe(0);
    expect(compareVersions('0.1.10', '0.1.9')).toBeGreaterThan(0);
    expect(compareVersions('0.2.0', '0.10.0')).toBeLessThan(0);
    expect(compareVersions('0.2.0', '0.2.0-beta.1')).toBeGreaterThan(0);
    expect(compareVersions('0.2.0-beta.1', '0.1.9')).toBeGreaterThan(0);
  });
});

describe('pickInstaller', () => {
  it('sceglie l\'installer e ignora gli altri file', () => {
    const a = [{ id: 1, name: 'SHA256SUMS.txt', size: 96 }, { id: 2, name: 'Isola-Claude-Setup-0.1.2.exe', size: 9 }];
    expect(pickInstaller(a)?.id).toBe(2);
    expect(pickInstaller([a[0]])).toBeNull();
  });
});

describe('shaFor', () => {
  it('trova l\'impronta del file', () => {
    const h = 'a'.repeat(64);
    const sums = `${'b'.repeat(64)}  Altro.exe\r\n${h.toUpperCase()}  Isola-Claude-Setup-0.1.2.exe\r\n`;
    expect(shaFor(sums, 'Isola-Claude-Setup-0.1.2.exe')).toBe(h);
    expect(shaFor(sums, 'Manca.exe')).toBeNull();
  });
});
