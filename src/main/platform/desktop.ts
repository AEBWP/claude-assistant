// Integrazione con il desktop. Su Windows usa le API Win32 tramite koffi;
// sulle altre piattaforme le funzioni non fanno nulla (sviluppo e test su Linux).
import type { BrowserWindow } from 'electron';

export interface DesktopIntegration {
  /** Riduce a icona le finestre delle altre app. Restituisce un gettone per ripristinarle. */
  minimizeOthers(): unknown[];
  /** Ripristina le finestre ridotte da minimizeOthers, dalla più bassa alla più alta. */
  restore(token: unknown[]): void;
  /** Tiene la finestra sotto tutte le altre, anche quando riceve il fuoco. */
  keepAtBottom(win: BrowserWindow): void;
  /** Porta la finestra in fondo una volta. */
  sendToBottom(win: BrowserWindow): void;
  /** Aggancia la finestra allo sfondo del desktop (solo visiva). Restituisce false se non riesce. */
  attachToWallpaper(win: BrowserWindow): boolean;
  /** true se la finestra è sopra lo sfondo del desktop (null se non si sa). */
  isAboveDesktop(win: BrowserWindow): boolean | null;
  /** Informazioni di diagnosi sulla finestra (facoltativo). */
  debugInfo?(win: BrowserWindow): Record<string, unknown>;
  readonly native: boolean;
}

class NoopDesktop implements DesktopIntegration {
  readonly native = false;
  minimizeOthers(): unknown[] {
    return [];
  }
  restore(): void {}
  keepAtBottom(): void {}
  sendToBottom(): void {}
  attachToWallpaper(): boolean {
    return false;
  }
  isAboveDesktop(): boolean | null {
    return null;
  }
}

/** Errore di caricamento dell'integrazione nativa, se c'è stato (per l'autodiagnosi). */
export let desktopLoadError: string | null = null;

export function createDesktop(): DesktopIntegration {
  if (process.platform !== 'win32') return new NoopDesktop();
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Win32Desktop } = require('./win32') as typeof import('./win32');
    return new Win32Desktop();
  } catch (e) {
    desktopLoadError = e instanceof Error ? e.message : String(e);
    return new NoopDesktop();
  }
}
