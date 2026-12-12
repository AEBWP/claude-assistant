// Processo principale di Isola Claude.
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, Menu, nativeImage, screen, session, shell, Tray } from 'electron';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CALLS, EVENTS, type AuthStatus, type InitialData } from '../shared/ipc';
import type { Artifact, Settings, TransitionPhase } from '../shared/types';
import { logDir } from './actionLog';
import { claudeBinaryPath } from './claude/binary';
import { ClaudeSession } from './claude/session';
import { PermissionBroker } from './permissionBroker';
import { createDesktop, desktopLoadError } from './platform/desktop';
import { runSelfTest } from './selfTest';
import { APP_ORIGIN, handleAppProtocol, handleArtifactProtocol, registerSchemes } from './protocols';
import { deleteApiKey, encryptionAvailable, hasApiKey, loadSettings, settingsExist, readApiKey, sanitizeSettings, saveSettings, storeApiKey } from './settings';
import { AppStore } from './store';
import { checkUpdate, deleteGithubToken, hasGithubToken, installUpdate, storeGithubToken } from './updater';
import { createImmersive, createIsland, createSettings, islandBounds } from './windows';

const ENTER_MS = 1150;
const EXIT_MS = 820;
const REDUCED_MS = 250;

// Su Windows Chromium smette di disegnare le finestre che ritiene coperte;
// la finestra immersiva sta sotto tutte le altre, quindi va esclusa da questo calcolo.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  registerSchemes();
  app.whenReady().then(start);
}

let island: BrowserWindow | null = null;
let immersive: BrowserWindow | null = null;
let settingsWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let settings: Settings = loadSettings();
let minimized: unknown[] = [];
let phaseTimer: NodeJS.Timeout | null = null;
let phaseStart = 0;
let quitting = false;

const desktop = createDesktop();
const windows = () => [island, immersive, settingsWin].filter((w): w is BrowserWindow => !!w && !w.isDestroyed());
const broadcast = (ch: string, payload: unknown) => windows().forEach((w) => w.webContents.send(ch, payload));
const store = new AppStore(broadcast);
const broker = new PermissionBroker(store);

/** Richieste informative (non bloccano Claude): id → cosa fare con la scelta. */
const infoHandlers = new Map<string, (option: string) => void>();

function pushInfo(kind: 'risposta' | 'completato' | 'immersiva' | 'errore', title: string, body: string, options: string[], handler: (o: string) => void, autoCloseMs?: number): string {
  const id = randomUUID();
  infoHandlers.set(id, handler);
  store.pushAttention({ id, kind, title, body, options, autoCloseMs });
  if (autoCloseMs) {
    setTimeout(() => {
      if (infoHandlers.has(id)) answerInfo(id, '__chiudi__');
    }, autoCloseMs);
  }
  return id;
}

function answerInfo(id: string, option: string): boolean {
  const h = infoHandlers.get(id);
  if (!h) return false;
  infoHandlers.delete(id);
  store.removeAttention(id);
  h(option);
  return true;
}

const preview = (t: string, n = 260) => {
  const s = t
    .replace(/```[\s\S]*?```/g, ' [codice] ')
    .replace(/[#*_`>|]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

function answerArtifact(text: string): Artifact {
  return { id: 'risposta-' + Date.now(), title: 'Risposta di Claude', kind: 'markdown', content: text, createdAt: Date.now() };
}

const claude = new ClaudeSession({
  store,
  broker,
  settings: () => settings,
  apiKey: () => readApiKey(),
  proposeImmersive: (reason) =>
    new Promise<boolean>((resolve) => {
      pushInfo('immersiva', 'Claude vuole mostrarti qualcosa', reason, ['Entra', 'Non ora'], (o) => {
        if (o === 'Entra') {
          setImmersive(true);
          resolve(true);
        } else resolve(false);
      }, 20000);
    }),
  notifyArtifact: (a) => {
    pushInfo('immersiva', 'Ha un documento da mostrarti', a.title, ['Apri', 'Dopo'], (o) => {
      if (o === 'Apri') openArtifacts();
    }, 15000);
  },
  onAnswer: (text, threads, cardShown) => {
    if (store.snapshot.immersive) {
      // o una scheda o un messaggio breve sotto il nucleo, mai entrambi
      if (cardShown) return;
      if (text.length > 280) store.addArtifact(answerArtifact(text), true);
      else store.patch({ caption: { id: ++captionSeq, text: text || 'Fatto!' } });
      return;
    }
    if (!text) return;
    const multi = threads > 1;
    pushInfo(
      multi ? 'completato' : 'risposta',
      multi ? `Completato · ${threads} thread` : 'Risposta pronta',
      preview(text),
      multi ? ['Apri', 'Chiudi'] : ['Apri', 'Modalità immersiva'],
      (o) => {
        if (o === 'Apri') {
          store.addArtifact(answerArtifact(text), false);
          openArtifacts();
        } else if (o === 'Modalità immersiva') setImmersive(true);
      },
      8000,
    );
  },
});

let captionSeq = 0;

function openArtifacts(): void {
  if (store.snapshot.immersive) broadcast(EVENTS.artifacts, { list: store.artifacts, show: true });
  else {
    setImmersive(true);
    setTimeout(() => broadcast(EVENTS.artifacts, { list: store.artifacts, show: true }), (settings.reducedEffects ? REDUCED_MS : ENTER_MS) + 150);
  }
}

// ---------- modalità immersiva ----------

function transitionMs(phase: TransitionPhase): number {
  if (settings.reducedEffects) return REDUCED_MS;
  return phase === 'entering' ? ENTER_MS : EXIT_MS;
}

/** Avanzamento attuale della transizione (0 = standard, 1 = immersiva). */
function currentProgress(): number {
  const p = store.mode.phase;
  if (p === 'immersive') return 1;
  if (p === 'standard') return 0;
  const k = Math.min(1, (Date.now() - phaseStart) / transitionMs(p));
  return p === 'entering' ? k : 1 - k;
}

function setPhase(phase: TransitionPhase): void {
  phaseStart = Date.now();
  store.setMode({ phase, at: phaseStart });
}

let settingsMinimized = false;
let immersiveInitialBounds: Electron.Rectangle | null = null;

function setImmersive(on: boolean): void {
  const phase = store.mode.phase;
  if (on && (phase === 'entering' || phase === 'immersive')) return;
  if (!on && (phase === 'exiting' || phase === 'standard')) return;
  if (!immersive || immersive.isDestroyed()) immersive = createImmersiveWindow();
  const from = currentProgress();
  if (phaseTimer) clearTimeout(phaseTimer);
  if (on) {
    minimized = minimized.length ? minimized : desktop.minimizeOthers();
    // anche le impostazioni si tolgono di mezzo, per non coprire il nucleo
    if (settingsWin && !settingsWin.isDestroyed() && settingsWin.isVisible() && !settingsWin.isMinimized()) {
      settingsWin.minimize();
      settingsMinimized = true;
    }
    if (settings.immersiveLayer === 'sfondo-desktop' && desktop.attachToWallpaper(immersive)) immersive.showInactive();
    else {
      immersive.show();
      fitImmersive(immersive);
      desktop.sendToBottom(immersive);
      immersive.focus();
    }
    store.patch({ immersive: true });
    setPhase('entering');
    // se si interrompe un'uscita, si riparte dal punto in cui era
    phaseStart -= from * transitionMs('entering');
    phaseTimer = setTimeout(() => setPhase('immersive'), (1 - from) * transitionMs('entering'));
  } else {
    store.patch({ immersive: false });
    setPhase('exiting');
    phaseStart -= (1 - from) * transitionMs('exiting');
    phaseTimer = setTimeout(() => {
      setPhase('standard');
      immersive?.hide();
      desktop.restore(minimized);
      minimized = [];
      if (settingsMinimized && settingsWin && !settingsWin.isDestroyed()) settingsWin.restore();
      settingsMinimized = false;
    }, from * transitionMs('exiting'));
  }
}

/** La finestra immersiva deve coprire esattamente il monitor principale. */
function fitImmersive(w: BrowserWindow): void {
  const b = screen.getPrimaryDisplay().bounds;
  const c = w.getBounds();
  if (c.x !== b.x || c.y !== b.y || c.width !== b.width || c.height !== b.height) w.setBounds(b);
}

function createImmersiveWindow(): BrowserWindow {
  const w = createImmersive();
  immersiveInitialBounds = w.getBounds();
  desktop.keepAtBottom(w);
  // Windows può spostarla o ridurla all'area di lavoro: la si rimette a posto.
  w.on('moved', () => fitImmersive(w));
  w.on('resized', () => fitImmersive(w));
  w.on('show', () => fitImmersive(w));
  w.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      setImmersive(false);
    }
  });
  return w;
}

// ---------- scorciatoie, tray, avvio automatico ----------

function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  const tryReg = (acc: string, fn: () => void) => {
    try {
      if (acc && !globalShortcut.register(acc, fn)) store.toast(`Scorciatoia ${acc} già usata da un'altra app`);
    } catch {
      store.toast(`Scorciatoia non valida: ${acc}`);
    }
  };
  tryReg(settings.hotkeyVoice, () => {
    const target = store.snapshot.immersive ? immersive : island;
    target?.webContents.send(EVENTS.voiceToggle, null);
  });
  tryReg(settings.hotkeyImmersive, () => setImmersive(!store.snapshot.immersive));
}

function applyLoginItem(): void {
  if (process.platform === 'win32' || process.platform === 'darwin') app.setLoginItemSettings({ openAtLogin: settings.launchAtStartup });
}

function openSettings(): void {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    return;
  }
  settingsWin = createSettings();
  settingsWin.on('closed', () => (settingsWin = null));
}

function buildTray(): void {
  const icon = nativeImage.createFromPath(join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Isola Claude');
  const menu = () =>
    Menu.buildFromTemplate([
      { label: store.snapshot.immersive ? 'Esci dalla modalità immersiva' : 'Modalità immersiva', click: () => setImmersive(!store.snapshot.immersive) },
      { label: 'Nuova conversazione', click: () => newConversation() },
      { label: 'Interrompi il lavoro in corso', click: () => void claude.interrupt() },
      { type: 'separator' },
      { label: 'Impostazioni…', click: openSettings },
      { label: 'Apri il registro delle azioni', click: () => void shell.openPath(logDir()) },
      { type: 'separator' },
      { label: 'Esci', click: () => quit() },
    ]);
  tray.on('click', () => tray?.popUpContextMenu(menu()));
  tray.on('right-click', () => tray?.popUpContextMenu(menu()));
}

function newConversation(): void {
  claude.reset();
  store.addGraph({ nodes: [], edges: [], reset: true });
  store.clearArtifacts();
  store.clearAttentions();
  infoHandlers.clear();
  store.toast('Nuova conversazione');
}

function quit(): void {
  quitting = true;
  if (minimized.length) desktop.restore(minimized);
  claude.dispose();
  app.quit();
}

function authStatus(): AuthStatus {
  return { hasApiKey: hasApiKey(), encryptionAvailable: encryptionAvailable(), binaryFound: !!claudeBinaryPath(), lastError: claude.lastError, hasGithubToken: hasGithubToken() };
}

/** Apre Claude Code in una console per fare l'accesso con /login. */
function openLogin(): void {
  const exe = claudeBinaryPath();
  if (!exe) {
    void dialog.showMessageBox({ type: 'error', message: 'Eseguibile di Claude Code non trovato.' });
    return;
  }
  const cwd = settings.workingDir || homedir();
  if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '"Claude Code - accesso"', `"${exe}"`], { cwd, detached: true, windowsVerbatimArguments: true, stdio: 'ignore' }).unref();
  } else {
    spawn('x-terminal-emulator', ['-e', exe], { cwd, detached: true, stdio: 'ignore' }).on('error', () => undefined).unref();
  }
  void dialog.showMessageBox({
    type: 'info',
    title: 'Accesso a Claude',
    message: 'Nella finestra di Claude Code scrivi /login e segui le istruzioni. Quando hai finito chiudi la finestra: l\'isola userà il nuovo accesso dalla prossima conversazione.',
  });
}

// ---------- IPC ----------

const fromApp = (e: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) => {
  const url = e.senderFrame?.url ?? '';
  return url.startsWith(APP_ORIGIN + '/');
};

function handle(ch: string, fn: (...args: never[]) => unknown): void {
  ipcMain.handle(ch, (e, ...args) => {
    if (!fromApp(e)) throw new Error('Origine non consentita');
    return (fn as (...a: unknown[]) => unknown)(...args);
  });
}

function setupIpc(): void {
  handle(CALLS.initial, (): InitialData => ({
    snapshot: store.snapshot,
    attention: store.attention,
    settings,
    graph: store.fullGraph(),
    artifacts: store.artifacts,
    mode: store.mode,
    platform: process.platform,
    version: app.getVersion(),
  }));
  handle(CALLS.sendPrompt, (text: string) => claude.send(String(text ?? '').slice(0, 20000)));
  handle(CALLS.answer, (id: string, option: string) => {
    const o = String(option ?? '');
    if (!answerInfo(String(id), o)) broker.answer(String(id), o);
  });
  handle(CALLS.setImmersive, (on: boolean) => setImmersive(!!on));
  handle(CALLS.saveSettings, (patch: Partial<Settings>) => {
    const prev = settings;
    settings = sanitizeSettings({ ...settings, ...(patch && typeof patch === 'object' ? patch : {}) });
    saveSettings(settings);
    applyLoginItem();
    if (prev.hotkeyVoice !== settings.hotkeyVoice || prev.hotkeyImmersive !== settings.hotkeyImmersive) registerShortcuts();
    if (prev.workingDir !== settings.workingDir || prev.model !== settings.model || prev.initiative !== settings.initiative) claude.reset();
    store.settingsChanged(settings);
    return settings;
  });
  handle(CALLS.setApiKey, (key: string) => {
    storeApiKey(String(key ?? ''));
    claude.reset();
    return authStatus();
  });
  handle(CALLS.clearApiKey, () => {
    deleteApiKey();
    claude.reset();
    return authStatus();
  });
  handle(CALLS.authStatus, () => authStatus());
  handle(CALLS.stopThread, (id: string) => claude.stopThread(String(id)));
  handle(CALLS.newConversation, () => newConversation());
  handle(CALLS.openLogin, () => openLogin());
  handle(CALLS.pickFolder, async () => {
    const opts: Electron.OpenDialogOptions = { properties: ['openDirectory'], title: 'Cartella di lavoro di Claude' };
    const r = settingsWin ? await dialog.showOpenDialog(settingsWin, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  handle(CALLS.openLog, () => shell.openPath(logDir()).then(() => undefined));
  handle(CALLS.interrupt, () => claude.interrupt());
  handle(CALLS.openSettings, () => openSettings());
  handle(CALLS.closeArtifacts, () => store.clearArtifacts());
  handle(CALLS.removeArtifact, (id: string) => store.removeArtifact(String(id)));
  handle(CALLS.answerArtifact, (id: string, text: string) => store.answerArtifact(String(id), String(text ?? '').slice(0, 20000)));
  handle(CALLS.quit, () => quit());
  handle(CALLS.checkUpdate, () => checkUpdate());
  handle(CALLS.installUpdate, () => installUpdate(quit));
  handle(CALLS.setGithubToken, (token: string) => {
    storeGithubToken(String(token ?? '').slice(0, 500));
    return authStatus();
  });
  handle(CALLS.clearGithubToken, () => {
    deleteGithubToken();
    return authStatus();
  });
  ipcMain.on(CALLS.islandMouse, (e, inside: boolean) => {
    if (!fromApp(e) || !island || e.sender !== island.webContents) return;
    island.setIgnoreMouseEvents(!inside, { forward: true });
  });
}

// ---------- sicurezza della sessione ----------

function setupSessionSecurity(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    const okOrigin = (details.requestingUrl ?? '').startsWith(APP_ORIGIN + '/');
    const audioOnly = permission === 'media' && (details as { mediaTypes?: string[] }).mediaTypes?.every((t) => t === 'audio');
    cb(okOrigin && !!audioOnly);
  });
  ses.setPermissionCheckHandler((_wc, permission, origin) => permission === 'media' && origin.startsWith(APP_ORIGIN));
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-attach-webview', (ev) => ev.preventDefault());
  });
}

// ---------- avvio ----------

function startCursorFeed(): void {
  let last = '';
  setInterval(() => {
    if (!island || island.isDestroyed() || store.mode.phase === 'immersive') return;
    const p = screen.getCursorScreenPoint();
    const b = island.getBounds();
    const k = `${p.x - b.x},${p.y - b.y}`;
    if (k === last) return;
    last = k;
    island.webContents.send(EVENTS.cursor, { x: p.x - b.x, y: p.y - b.y });
  }, 33);
}

async function start(): Promise<void> {
  if (process.platform === 'win32') app.setAppUserModelId('it.aebwp.isolaclaude');
  Menu.setApplicationMenu(null);
  const dist = join(__dirname, '..');
  handleAppProtocol(join(dist, 'renderer'));
  handleArtifactProtocol(join(dist, 'artifact-lib'), (id) => store.artifacts.find((a) => a.id === id));
  setupSessionSecurity();
  setupIpc();
  island = createIsland();
  immersive = createImmersiveWindow();
  buildTray();
  registerShortcuts();
  applyLoginItem();
  startCursorFeed();
  screen.on('display-metrics-changed', () => {
    island?.setBounds(islandBounds());
    if (immersive && !immersive.isDestroyed()) fitImmersive(immersive);
  });
  app.on('second-instance', () => openSettings());
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => {
    // l'app resta nell'area di notifica
  });
  // Primo avvio: apre le impostazioni per scegliere accesso e cartella.
  if (!settingsExist()) setTimeout(openSettings, 800);
  // Avvio anticipato del processo di Claude Code: la prima risposta arriva prima.
  setTimeout(() => void claude.ensure().catch(() => undefined), 2500);
  // Autodiagnosi usata dalla CI su Windows: ISOLA_SELFTEST=<file di risultato>.
  const selfTestOut = process.env.ISOLA_SELFTEST;
  if (selfTestOut) {
    void runSelfTest(selfTestOut, {
      windows,
      desktop,
      desktopLoadError: () => desktopLoadError,
      binary: claudeBinaryPath,
      encryption: encryptionAvailable,
      setImmersive,
      immersiveVisible: () => !!immersive && !immersive.isDestroyed() && immersive.isVisible(),
      immersiveInitialBounds: () => immersiveInitialBounds,
      immersiveWindow: () => (immersive && !immersive.isDestroyed() ? immersive : null),
      minimizedCount: () => minimized.length,
      enterMs: () => transitionMs('entering'),
      exitMs: () => transitionMs('exiting'),
      quit,
    });
  }
}
