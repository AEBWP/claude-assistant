// Percorso dell'eseguibile di Claude Code incluso nell'SDK.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const req = createRequire(__filename);

/**
 * Trova il binario della piattaforma corrente. Nell'app impacchettata il file
 * sta in app.asar.unpacked, perché un eseguibile non può girare dall'archivio.
 */
export function claudeBinaryPath(): string | null {
  const exe = process.platform === 'win32' ? 'claude.exe' : 'claude';
  const pkgs =
    process.platform === 'linux'
      ? [`@anthropic-ai/claude-agent-sdk-linux-${process.arch}`, `@anthropic-ai/claude-agent-sdk-linux-${process.arch}-musl`]
      : [`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}`];
  for (const p of pkgs) {
    try {
      let full = req.resolve(`${p}/${exe}`);
      full = full.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
      if (existsSync(full)) return full;
    } catch {
      // pacchetto non installato per questa piattaforma
    }
  }
  return null;
}
