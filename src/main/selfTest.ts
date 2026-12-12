// Autodiagnosi: avvia l'app, controlla le parti native e la transizione
// immersiva, scrive un rapporto JSON ed esce. Serve alla CI su Windows.
import type { BrowserWindow } from 'electron';
import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import type { DesktopIntegration } from './platform/desktop';

export interface SelfTestDeps {
  windows(): BrowserWindow[];
  desktop: DesktopIntegration;
  desktopLoadError(): string | null;
  binary(): string | null;
  encryption(): boolean;
  setImmersive(on: boolean): void;
  immersiveVisible(): boolean;
  minimizedCount(): number;
  enterMs(): number;
  exitMs(): number;
  quit(): void;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function binaryVersion(exe: string | null): Promise<string> {
  if (!exe) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(exe, ['--version'], { timeout: 30000, windowsHide: true }, (err, stdout) => resolve(err ? 'ERRORE: ' + err.message : stdout.trim()));
  });
}

export async function runSelfTest(out: string, d: SelfTestDeps): Promise<void> {
  const errors: string[] = [];
  const watch = (w: BrowserWindow) => {
    w.webContents.on('console-message', (e: unknown) => {
      const ev = e as { level?: unknown; message?: string };
      if (ev.level === 'error' || ev.level === 3) errors.push(`${w.webContents.getURL()}: ${ev.message ?? ''}`);
    });
    w.webContents.on('render-process-gone', (_e, det) => errors.push(`${w.webContents.getURL()}: processo terminato (${det.reason})`));
  };
  d.windows().forEach(watch);
  const r: Record<string, unknown> = { platform: process.platform };
  try {
    await delay(4000);
    r.windows = d.windows().map((w) => w.webContents.getURL());
    r.nativeDesktop = d.desktop.native;
    r.desktopLoadError = d.desktopLoadError();
    r.binary = d.binary();
    r.binaryVersion = await binaryVersion(d.binary());
    r.encryption = d.encryption();
    d.setImmersive(true);
    await delay(d.enterMs() + 1000);
    r.immersiveVisible = d.immersiveVisible();
    r.minimizedOnEnter = d.minimizedCount();
    d.setImmersive(false);
    await delay(d.exitMs() + 1000);
    r.immersiveHiddenAfterExit = !d.immersiveVisible();
    r.restoredAfterExit = d.minimizedCount() === 0;
  } catch (e) {
    errors.push(e instanceof Error ? e.stack ?? e.message : String(e));
  }
  r.errors = errors;
  r.ok = errors.length === 0 && r.immersiveVisible === true && r.immersiveHiddenAfterExit === true && !!r.binary && !String(r.binaryVersion).startsWith('ERRORE') && (process.platform !== 'win32' || r.nativeDesktop === true);
  writeFileSync(out, JSON.stringify(r, null, 2));
  d.quit();
}
