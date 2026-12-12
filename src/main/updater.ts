// Aggiornamento dall'ultima release di GitHub: controlla, scarica, verifica
// l'impronta SHA-256 e avvia l'installer in modalità silenziosa.
import { app, net, safeStorage } from 'electron';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions, pickInstaller, shaFor, type ReleaseAsset } from '../core/update';
import type { UpdateInfo } from '../shared/ipc';

const REPO = 'AEBWP/claude-assistant';
const API = `https://api.github.com/repos/${REPO}`;
const tokenFile = () => join(app.getPath('userData'), 'token-github.bin');

// ---- token per il repository privato ----

export function hasGithubToken(): boolean {
  return existsSync(tokenFile());
}

export function storeGithubToken(token: string): void {
  const t = token.trim();
  if (!t) throw new Error('Token vuoto');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('La cifratura del sistema non è disponibile: il token non viene salvato');
  mkdirSync(app.getPath('userData'), { recursive: true });
  writeFileSync(tokenFile(), safeStorage.encryptString(t));
}

export function deleteGithubToken(): void {
  rmSync(tokenFile(), { force: true });
}

function savedToken(): string | null {
  try {
    return hasGithubToken() && safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(readFileSync(tokenFile())) : null;
  } catch {
    return null;
  }
}

/** Token del GitHub CLI (`gh auth token`), se installato e con accesso fatto. */
function ghCliToken(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('gh', ['auth', 'token'], { timeout: 8000, windowsHide: true }, (err, out) => {
      const t = String(out ?? '').trim();
      resolve(err || !t ? null : t);
    });
  });
}

// ---- GitHub ----

interface Release {
  tag_name: string;
  html_url: string;
  assets: ReleaseAsset[];
}

async function apiGet(path: string, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'IsolaClaude-Updater', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return net.fetch(API + path, { headers });
}

/** Cerca l'ultima release provando: nessun token (repo pubblico), token salvato, GitHub CLI. */
async function latestRelease(): Promise<{ rel: Release; token: string | null }> {
  const candidates: (() => Promise<string | null> | string | null)[] = [() => null, savedToken, ghCliToken];
  let lastStatus = 0;
  for (const get of candidates) {
    const token = await get();
    if (lastStatus && !token) continue;
    const r = await apiGet('/releases/latest', token);
    if (r.ok) return { rel: (await r.json()) as Release, token };
    lastStatus = r.status;
    if (r.status !== 404 && r.status !== 401 && r.status !== 403) break;
  }
  if (lastStatus === 404 || lastStatus === 401 || lastStatus === 403) {
    throw new Error('Il repository è privato: inserisci un token GitHub in sola lettura qui sotto (oppure fai l\'accesso con il GitHub CLI)');
  }
  throw new Error(`GitHub non risponde (codice ${lastStatus || 'sconosciuto'})`);
}

/** URL firmato a cui l'API reindirizza il download di un allegato (letto senza seguirlo). */
function assetRedirect(id: number, token: string | null): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = net.request({ url: `${API}/releases/assets/${id}`, redirect: 'manual' });
    req.setHeader('Accept', 'application/octet-stream');
    req.setHeader('User-Agent', 'IsolaClaude-Updater');
    if (token) req.setHeader('Authorization', `Bearer ${token}`);
    req.on('redirect', (_status, _method, url) => {
      req.abort();
      resolve(url);
    });
    req.on('response', (res) => reject(new Error(`Download non riuscito (codice ${res.statusCode})`)));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Scarica un allegato. L'API risponde con un reindirizzamento a un URL firmato:
 * lo seguiamo a mano per non inviare il token a un altro dominio.
 */
async function downloadAsset(id: number, token: string | null): Promise<Buffer> {
  const url = await assetRedirect(id, token);
  const r = await net.fetch(url, { headers: { Accept: 'application/octet-stream' } });
  if (!r.ok) throw new Error(`Download non riuscito (codice ${r.status})`);
  return Buffer.from(await r.arrayBuffer());
}

let cache: { rel: Release; token: string | null } | null = null;

export async function checkUpdate(): Promise<UpdateInfo> {
  const current = app.getVersion();
  try {
    cache = await latestRelease();
    const latest = cache.rel.tag_name.replace(/^v/i, '');
    return { current, latest, available: compareVersions(latest, current) > 0, url: cache.rel.html_url, error: null };
  } catch (e) {
    cache = null;
    return { current, latest: null, available: false, url: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Scarica e verifica l'installer, lo avvia in silenzio e chiude l'app. Restituisce un errore se qualcosa va storto. */
export async function installUpdate(quit: () => void): Promise<string | null> {
  if (process.platform !== 'win32') return 'L\'aggiornamento automatico è disponibile solo su Windows';
  try {
    if (!cache) await checkUpdate();
    if (!cache) return 'Impossibile leggere l\'ultima release';
    const { rel, token } = cache;
    if (compareVersions(rel.tag_name, app.getVersion()) <= 0) return 'Hai già l\'ultima versione';
    const exe = pickInstaller(rel.assets);
    const sums = rel.assets.find((a) => a.name === 'SHA256SUMS.txt');
    if (!exe || !sums) return 'La release non contiene l\'installer o le impronte';
    const expected = shaFor((await downloadAsset(sums.id, token)).toString('utf8'), exe.name);
    if (!expected) return 'Impronta dell\'installer non trovata';
    const data = await downloadAsset(exe.id, token);
    const actual = createHash('sha256').update(data).digest('hex');
    if (actual !== expected) return 'L\'impronta del file scaricato non corrisponde: aggiornamento annullato';
    const dir = join(app.getPath('temp'), 'isola-claude-aggiornamento');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, exe.name);
    writeFileSync(file, data);
    // /S = installazione silenziosa nella stessa cartella; --force-run riapre l'app alla fine
    spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    setTimeout(quit, 300);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
