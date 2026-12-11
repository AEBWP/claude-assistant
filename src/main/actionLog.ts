// Registro delle azioni di Claude (una riga JSON per azione), solo in locale.
import { app } from 'electron';
import { appendFile, mkdir, stat, rename } from 'node:fs/promises';
import { join } from 'node:path';
import type { ActionLogEntry } from '../shared/types';

const MAX_BYTES = 5 * 1024 * 1024;

export const logDir = () => join(app.getPath('userData'), 'registro');
export const logFile = () => join(logDir(), 'azioni.jsonl');

let queue: Promise<void> = Promise.resolve();

export function logAction(e: Omit<ActionLogEntry, 'ts'>): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...e }) + '\n';
  queue = queue
    .then(async () => {
      await mkdir(logDir(), { recursive: true });
      try {
        const s = await stat(logFile());
        if (s.size > MAX_BYTES) await rename(logFile(), join(logDir(), 'azioni.precedente.jsonl'));
      } catch {
        // il file non esiste ancora
      }
      await appendFile(logFile(), line, 'utf8');
    })
    .catch(() => undefined);
}
