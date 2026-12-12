// Impostazioni salvate in userData e chiave API cifrata con safeStorage.
import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCENTS, DEFAULT_SETTINGS, PERMISSION_LEVELS, type Settings } from '../shared/types';

const dir = () => app.getPath('userData');
const settingsFile = () => join(dir(), 'impostazioni.json');
const keyFile = () => join(dir(), 'chiave-api.bin');

/** Accetta solo valori validi: un file modificato a mano non può rompere l'app. */
export function sanitizeSettings(raw: unknown): Settings {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const o = raw as Record<string, unknown>;
  if (typeof o.accent === 'string' && o.accent in ACCENTS) s.accent = o.accent as Settings['accent'];
  if (typeof o.reducedEffects === 'boolean') s.reducedEffects = o.reducedEffects;
  if (typeof o.permissionLevel === 'string' && o.permissionLevel in PERMISSION_LEVELS) s.permissionLevel = o.permissionLevel as Settings['permissionLevel'];
  if (typeof o.workingDir === 'string') s.workingDir = o.workingDir.slice(0, 1024);
  if (typeof o.launchAtStartup === 'boolean') s.launchAtStartup = o.launchAtStartup;
  if (typeof o.hotkeyVoice === 'string' && o.hotkeyVoice.length < 60) s.hotkeyVoice = o.hotkeyVoice;
  if (typeof o.hotkeyImmersive === 'string' && o.hotkeyImmersive.length < 60) s.hotkeyImmersive = o.hotkeyImmersive;
  if (o.whisperModel === 'base' || o.whisperModel === 'small') s.whisperModel = o.whisperModel;
  if (typeof o.voiceLanguage === 'string' && /^[a-z]{2,20}$/.test(o.voiceLanguage)) s.voiceLanguage = o.voiceLanguage;
  if (o.immersiveLayer === 'finestra-in-fondo' || o.immersiveLayer === 'sfondo-desktop') s.immersiveLayer = o.immersiveLayer;
  if (typeof o.model === 'string' && /^[a-z0-9.\-[\]]{0,60}$/i.test(o.model)) s.model = o.model;
  if (typeof o.immersiveVoice === 'boolean') s.immersiveVoice = o.immersiveVoice;
  if (typeof o.initiative === 'string') s.initiative = o.initiative.replace(/[\r\n]/g, ' ').trim().slice(0, 200);
  return s;
}

/** true se l'utente ha già salvato le impostazioni almeno una volta. */
export function settingsExist(): boolean {
  return existsSync(settingsFile());
}

export function loadSettings(): Settings {
  try {
    if (existsSync(settingsFile())) return sanitizeSettings(JSON.parse(readFileSync(settingsFile(), 'utf8')));
  } catch {
    // file illeggibile: si riparte dai valori predefiniti
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  mkdirSync(dir(), { recursive: true });
  writeFileSync(settingsFile(), JSON.stringify(s, null, 2), 'utf8');
}

export function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch {
    return false;
  }
}

export function hasApiKey(): boolean {
  return existsSync(keyFile());
}

/** Salva la chiave cifrata. Senza cifratura disponibile la chiave non viene salvata. */
export function storeApiKey(key: string): void {
  const k = key.trim();
  if (!k) throw new Error('Chiave vuota');
  if (!encryptionAvailable()) throw new Error('La cifratura del sistema non è disponibile: la chiave non viene salvata');
  mkdirSync(dir(), { recursive: true });
  writeFileSync(keyFile(), safeStorage.encryptString(k));
}

export function readApiKey(): string | null {
  try {
    if (!hasApiKey() || !encryptionAvailable()) return null;
    return safeStorage.decryptString(readFileSync(keyFile()));
  } catch {
    return null;
  }
}

export function deleteApiKey(): void {
  rmSync(keyFile(), { force: true });
}
