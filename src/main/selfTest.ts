// Autodiagnosi: avvia l'app, controlla le parti native e la transizione
// immersiva, scrive un rapporto JSON ed esce. Serve alla CI su Windows.
import { desktopCapturer, screen, type BrowserWindow } from 'electron';
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { DesktopIntegration } from './platform/desktop';

export interface SelfTestDeps {
  windows(): BrowserWindow[];
  desktop: DesktopIntegration;
  desktopLoadError(): string | null;
  binary(): string | null;
  encryption(): boolean;
  setImmersive(on: boolean): void;
  immersiveVisible(): boolean;
  immersiveWindow(): BrowserWindow | null;
  immersiveInitialBounds(): Electron.Rectangle | null;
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

/** Fotografa lo schermo principale (solo se ISOLA_SELFTEST_SHOTS è impostata). */
async function shot(name: string): Promise<void> {
  const dir = process.env.ISOLA_SELFTEST_SHOTS;
  if (!dir) return;
  const { width, height } = screen.getPrimaryDisplay().size;
  const [src] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } });
  if (!src) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name + '.png'), src.thumbnail.toPNG());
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
    await shot('1-standard').catch((e) => errors.push('foto: ' + String(e)));
    d.setImmersive(true);
    await delay(d.enterMs() * 0.45);
    await shot('2-transizione').catch(() => undefined);
    await delay(d.enterMs() * 0.55 + 2500);
    await shot('3-immersiva').catch(() => undefined);
    r.immersiveVisible = d.immersiveVisible();
    r.minimizedOnEnter = d.minimizedCount();
    const iw = d.immersiveWindow();
    r.immersiveAboveDesktop = iw ? d.desktop.isAboveDesktop(iw) : null;
    if (iw) {
      r.immersiveDebug = d.desktop.debugInfo?.(iw);
      r.immersiveInitialBounds = d.immersiveInitialBounds();
      r.immersiveBounds = iw.getBounds();
      const pb = screen.getPrimaryDisplay().bounds;
      const ib = iw.getBounds();
      const near = (a: number, b: number) => Math.abs(a - b) <= 2;
      r.immersiveCoversScreen = near(ib.x, pb.x) && near(ib.y, pb.y) && near(ib.width, pb.width) && near(ib.height, pb.height);
      r.displays = screen.getAllDisplays().map((x) => ({ bounds: x.bounds, scale: x.scaleFactor }));
      r.immersiveVisibility = await iw.webContents.executeJavaScript('document.visibilityState').catch((e: unknown) => String(e));
      r.immersiveRenderer = await iw.webContents.executeJavaScript('window.__isolaDiag && window.__isolaDiag()').catch((e: unknown) => String(e));
      await delay(1000);
      r.immersiveRenderer2 = await iw.webContents.executeJavaScript('window.__isolaDiag && window.__isolaDiag()').catch((e: unknown) => String(e));
      const img = await iw.webContents.capturePage();
      if (process.env.ISOLA_SELFTEST_SHOTS) writeFileSync(join(process.env.ISOLA_SELFTEST_SHOTS!, '3c-pagina.png'), img.toPNG());
      const bmp = img.toBitmap();
      let painted = 0;
      for (let i = 3; i < bmp.length; i += 4 * 16) if (bmp[i] > 0) painted++;
      r.immersivePaintedSamples = painted;
    }
    if (iw && process.env.ISOLA_SELFTEST_SHOTS) {
      // prova: la stessa finestra portata in cima, per distinguere ordine Z e disegno
      iw.unhookWindowMessage(0x47);
      iw.moveTop();
      await delay(600);
      await shot('3b-in-cima').catch(() => undefined);
      d.desktop.keepAtBottom(iw);
    }
    d.setImmersive(false);
    await delay(d.exitMs() + 1000);
    await shot('4-dopo-uscita').catch(() => undefined);
    r.immersiveHiddenAfterExit = !d.immersiveVisible();
    r.restoredAfterExit = d.minimizedCount() === 0;
  } catch (e) {
    errors.push(e instanceof Error ? e.stack ?? e.message : String(e));
  }
  r.errors = errors;
  r.ok = errors.length === 0 && r.immersiveVisible === true && Number(r.immersivePaintedSamples) > 0 && r.immersiveCoversScreen === true && r.immersiveVisibility === 'visible' && r.immersiveHiddenAfterExit === true && !!r.binary && !String(r.binaryVersion).startsWith('ERRORE') && (process.platform !== 'win32' || (r.nativeDesktop === true && r.immersiveAboveDesktop === true));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(r, null, 2));
  d.quit();
}
