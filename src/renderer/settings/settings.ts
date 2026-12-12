// Pagina delle impostazioni: ogni modifica si salva subito.
import { api } from '../common/api';
import { applyTheme } from '../common/theme';
import type { AuthStatus } from '../../shared/ipc';
import { ACCENTS, PERMISSION_LEVELS, type Accent, type PermissionLevel, type Settings } from '../../shared/types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let settings: Settings;
let savedTimer = 0;

const LEVEL_HELP: Record<PermissionLevel, string> = {
  'chiedi-sempre': 'Claude chiede prima di leggere, scrivere o eseguire qualsiasi cosa.',
  'auto-lettura': 'Lettura, ricerca e modifica dei file sono automatiche; comandi e programmi chiedono conferma.',
  pieno: 'Tutto automatico, tranne le azioni pericolose che chiedono sempre.',
};

function flash(text = 'Salvato'): void {
  const el = $('saved');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => el.classList.remove('on'), 1400);
}

async function save(patch: Partial<Settings>): Promise<void> {
  settings = await api().saveSettings(patch);
  render();
  flash();
}

function renderAuth(a: AuthStatus): void {
  const lines: string[] = [];
  lines.push(a.binaryFound ? '<span class="ok">● Claude Code incluso nell\'app</span>' : '<span class="err">● Componente Claude Code non trovato: reinstalla l\'app</span>');
  lines.push(a.hasApiKey ? '<span class="ok">● Chiave API salvata (cifrata)</span>' : '<span>○ Nessuna chiave API: si usa il login di Claude Code</span>');
  if (!a.encryptionAvailable) lines.push('<span class="warn">● Cifratura del sistema non disponibile: la chiave API non può essere salvata</span>');
  if (a.lastError) {
    const s = document.createElement('span');
    s.className = 'err';
    s.textContent = '● Ultimo errore: ' + a.lastError;
    lines.push(s.outerHTML);
  }
  $('auth').innerHTML = lines.join('<br>');
  ($('saveKey') as HTMLButtonElement).disabled = !a.encryptionAvailable;
  ($('clearKey') as HTMLButtonElement).disabled = !a.hasApiKey;
  ($('saveToken') as HTMLButtonElement).disabled = !a.encryptionAvailable;
  ($('clearToken') as HTMLButtonElement).disabled = !a.hasGithubToken;
  ($('ghToken') as HTMLInputElement).placeholder = a.hasGithubToken ? 'Token GitHub salvato (cifrato)' : 'Token GitHub (github_pat_…)';
}

function render(): void {
  applyTheme(settings);
  for (const el of document.querySelectorAll<HTMLInputElement>('#levels input')) el.checked = el.value === settings.permissionLevel;
  for (const el of document.querySelectorAll<HTMLInputElement>('#acc input')) el.checked = el.value === settings.accent;
  ($('reduced') as HTMLInputElement).checked = settings.reducedEffects;
  ($('startup') as HTMLInputElement).checked = settings.launchAtStartup;
  ($('dir') as HTMLInputElement).value = settings.workingDir;
  ($('model') as HTMLSelectElement).value = settings.model;
  const ini = $('initiative') as HTMLInputElement;
  if (document.activeElement !== ini) ini.value = settings.initiative;
  ($('layer') as HTMLSelectElement).value = settings.immersiveLayer;
  ($('whisper') as HTMLSelectElement).value = settings.whisperModel;
  ($('lang') as HTMLSelectElement).value = settings.voiceLanguage;
  const hv = $('hkVoice') as HTMLInputElement;
  const hi = $('hkImm') as HTMLInputElement;
  if (document.activeElement !== hv) hv.value = settings.hotkeyVoice;
  if (document.activeElement !== hi) hi.value = settings.hotkeyImmersive;
}

/** Converte un evento tastiera in un acceleratore di Electron. */
function accelerator(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push('Super');
  let k = e.code;
  if (k === 'Space') k = 'Space';
  else if (/^Key[A-Z]$/.test(k)) k = k.slice(3);
  else if (/^Digit\d$/.test(k)) k = k.slice(5);
  else if (/^F\d{1,2}$/.test(k)) k = e.code;
  else if (k.startsWith('Arrow')) k = k.slice(5);
  else return null;
  if (!parts.length) return null;
  return [...parts, k].join('+');
}

function hotkeyField(id: string, key: 'hotkeyVoice' | 'hotkeyImmersive'): void {
  const el = $(id) as HTMLInputElement;
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') return;
    e.preventDefault();
    if (e.key === 'Escape') {
      el.value = settings[key];
      el.blur();
      return;
    }
    const acc = accelerator(e);
    if (acc) {
      el.value = acc;
      void save({ [key]: acc });
    }
  });
  el.addEventListener('blur', () => (el.value = settings[key]));
}

function setUpdateStatus(cls: 'ok' | 'warn' | 'err' | '', text: string): void {
  const el = $('upd');
  el.textContent = '';
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = text;
  el.appendChild(span);
}

async function runUpdate(): Promise<void> {
  const btn = $('update') as HTMLButtonElement;
  btn.disabled = true;
  try {
    setUpdateStatus('', 'Controllo l\'ultima versione…');
    const info = await api().checkUpdate();
    if (info.error) return setUpdateStatus('err', info.error);
    if (!info.available) return setUpdateStatus('ok', `Hai già l'ultima versione (v${info.current})`);
    setUpdateStatus('warn', `Scarico e verifico la v${info.latest}… l'app si chiuderà e si riaprirà da sola`);
    const err = await api().installUpdate();
    if (err) setUpdateStatus('err', err);
    else setUpdateStatus('ok', `Installo la v${info.latest}…`);
  } finally {
    btn.disabled = false;
  }
}

async function init(): Promise<void> {
  const d = await api().initial();
  settings = d.settings;
  $('ver').textContent = 'v' + d.version;

  const levels = $('levels');
  for (const [k, label] of Object.entries(PERMISSION_LEVELS) as [PermissionLevel, string][]) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="radio" name="lvl" value="${k}"><span>${label}<small>${LEVEL_HELP[k]}</small></span>`;
    l.querySelector('input')!.addEventListener('change', () => void save({ permissionLevel: k }));
    levels.appendChild(l);
  }
  const acc = $('acc');
  for (const [k, a] of Object.entries(ACCENTS) as [Accent, { label: string; hex: string }][]) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="radio" name="acc" value="${k}"><i style="color:${a.hex}"></i>${a.label}`;
    l.querySelector('input')!.addEventListener('change', () => void save({ accent: k }));
    acc.appendChild(l);
  }
  $('reduced').addEventListener('change', (e) => void save({ reducedEffects: (e.target as HTMLInputElement).checked }));
  $('startup').addEventListener('change', (e) => void save({ launchAtStartup: (e.target as HTMLInputElement).checked }));
  $('model').addEventListener('change', (e) => void save({ model: (e.target as HTMLSelectElement).value }));
  $('initiative').addEventListener('change', (e) => void save({ initiative: (e.target as HTMLInputElement).value }));
  $('layer').addEventListener('change', (e) => void save({ immersiveLayer: (e.target as HTMLSelectElement).value as Settings['immersiveLayer'] }));
  $('whisper').addEventListener('change', (e) => void save({ whisperModel: (e.target as HTMLSelectElement).value as Settings['whisperModel'] }));
  $('lang').addEventListener('change', (e) => void save({ voiceLanguage: (e.target as HTMLSelectElement).value }));
  $('pick').addEventListener('click', async () => {
    const p = await api().pickFolder();
    if (p) await save({ workingDir: p });
  });
  $('dirReset').addEventListener('click', () => void save({ workingDir: '' }));
  hotkeyField('hkVoice', 'hotkeyVoice');
  hotkeyField('hkImm', 'hotkeyImmersive');

  $('login').addEventListener('click', () => void api().openLogin());
  $('saveKey').addEventListener('click', async () => {
    const inp = $('key') as HTMLInputElement;
    const v = inp.value.trim();
    if (!v) return;
    inp.value = '';
    renderAuth(await api().setApiKey(v));
    flash('Chiave salvata');
  });
  $('clearKey').addEventListener('click', async () => {
    renderAuth(await api().clearApiKey());
    flash('Chiave rimossa');
  });
  $('updCur').textContent = 'v' + d.version;
  $('update').addEventListener('click', () => void runUpdate());
  $('saveToken').addEventListener('click', async () => {
    const inp = $('ghToken') as HTMLInputElement;
    const v = inp.value.trim();
    if (!v) return;
    inp.value = '';
    try {
      renderAuth(await api().setGithubToken(v));
      flash('Token salvato');
    } catch (e) {
      setUpdateStatus('err', e instanceof Error ? e.message : String(e));
    }
  });
  $('clearToken').addEventListener('click', async () => {
    renderAuth(await api().clearGithubToken());
    flash('Token rimosso');
  });
  $('log').addEventListener('click', () => void api().openLog());
  $('newConv').addEventListener('click', async () => {
    await api().newConversation();
    flash('Nuova conversazione');
  });
  $('quit').addEventListener('click', () => void api().quit());

  api().on('settings', ((s: Settings) => {
    settings = s;
    render();
  }) as never);
  render();
  renderAuth(await api().authStatus());
}

void init();
