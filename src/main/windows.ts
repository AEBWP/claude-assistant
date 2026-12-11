// Creazione delle finestre: isola (sempre in primo piano), immersiva (in fondo) e impostazioni.
import { app, BrowserWindow, screen, shell, type WebPreferences } from 'electron';
import { join } from 'node:path';
import { APP_ORIGIN } from './protocols';

export const ISLAND_W = 540;
export const ISLAND_H = 300;

const prefs = (): WebPreferences => ({
  preload: join(__dirname, '../preload/preload.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  spellcheck: false,
  backgroundThrottling: false,
  devTools: !app.isPackaged,
});

/** Blocca navigazioni e nuove finestre: i link esterni si aprono nel browser. */
export function lockDown(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(APP_ORIGIN + '/')) e.preventDefault();
  });
}

export function islandBounds() {
  const d = screen.getPrimaryDisplay();
  return { x: Math.round(d.bounds.x + (d.bounds.width - ISLAND_W) / 2), y: d.bounds.y, width: ISLAND_W, height: ISLAND_H };
}

export function createIsland(): BrowserWindow {
  const win = new BrowserWindow({
    ...islandBounds(),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#00000000',
    title: 'Isola Claude',
    webPreferences: prefs(),
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true);
  win.setIgnoreMouseEvents(true, { forward: true });
  lockDown(win);
  void win.loadURL(`${APP_ORIGIN}/island/index.html`);
  win.once('ready-to-show', () => win.showInactive());
  return win;
}

export function createImmersive(): BrowserWindow {
  const d = screen.getPrimaryDisplay();
  const win = new BrowserWindow({
    ...d.bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    title: 'Isola Claude · modalità immersiva',
    webPreferences: prefs(),
  });
  lockDown(win);
  void win.loadURL(`${APP_ORIGIN}/immersive/index.html`);
  return win;
}

export function createSettings(): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 720,
    minWidth: 560,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0a1020',
    title: 'Isola Claude · Impostazioni',
    icon: join(__dirname, 'icon.png'),
    webPreferences: { ...prefs(), backgroundThrottling: true },
  });
  lockDown(win);
  void win.loadURL(`${APP_ORIGIN}/settings/index.html`);
  win.once('ready-to-show', () => win.show());
  return win;
}
