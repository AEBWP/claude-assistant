// Integrazione con installazioni di Claude Code "di lavoro": variabili d'ambiente
// definite nel plugin di VS Code e comando /iniziativa dei plugin aziendali.

/** Toglie commenti e virgole finali da un JSONC (come settings.json di VS Code), rispettando le stringhe. */
export function stripJsonc(text: string): string {
  let out = '';
  let i = 0;
  let inStr = false;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (inStr) {
      out += c;
      if (c === '\\' && i + 1 < text.length) {
        out += n;
        i += 2;
        continue;
      }
      if (c === '"') inStr = false;
      i++;
    } else if (c === '"') {
      inStr = true;
      out += c;
      i++;
    } else if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (c === '/' && n === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i += 2;
    } else {
      out += c;
      i++;
    }
  }
  // virgole finali prima di } o ] (fuori dalle stringhe: ricalcolo con un secondo passaggio)
  let res = '';
  inStr = false;
  for (let j = 0; j < out.length; j++) {
    const c = out[j];
    if (inStr) {
      res += c;
      if (c === '\\') {
        res += out[++j] ?? '';
      } else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      res += c;
      continue;
    }
    if (c === ',') {
      let k = j + 1;
      while (k < out.length && /\s/.test(out[k])) k++;
      if (out[k] === '}' || out[k] === ']') continue;
    }
    res += c;
  }
  return res;
}

const VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,100}$/;

/**
 * Legge `claudeCode.environmentVariables` dal settings.json di VS Code.
 * Il plugin le salva come lista di { name, value }; accetta anche un oggetto semplice.
 */
export function vscodeClaudeEnv(settingsText: string): Record<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonc(settingsText));
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') return {};
  const raw = (parsed as Record<string, unknown>)['claudeCode.environmentVariables'];
  const env: Record<string, string> = {};
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (v && typeof v === 'object') {
        const { name, value } = v as { name?: unknown; value?: unknown };
        if (typeof name === 'string' && VAR_NAME.test(name) && typeof value === 'string') env[name] = value;
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [name, value] of Object.entries(raw)) {
      if (VAR_NAME.test(name) && typeof value === 'string') env[name] = value;
    }
  }
  return env;
}

/** Aggiunge a `env` solo le variabili che non sono già definite. */
export function mergeMissing(env: Record<string, string | undefined>, extra: Record<string, string>): string[] {
  const added: string[] = [];
  for (const [k, v] of Object.entries(extra)) {
    if (env[k] == null || env[k] === '') {
      env[k] = v;
      added.push(k);
    }
  }
  return added;
}

/** Trova il comando dell'iniziativa tra quelli disponibili (anche con prefisso del plugin, es. "lavoro:iniziativa"). */
export function findInitiativeCommand(commands: readonly { name: string }[]): string | null {
  for (const c of commands) {
    const name = c.name.replace(/^\//, '');
    if (name === 'iniziativa' || name.endsWith(':iniziativa')) return name;
  }
  return null;
}

/** Testo del comando da inviare, oppure null se l'utente ha disattivato l'impostazione automatica. */
export function initiativePrompt(command: string | null, value: string): string | null {
  const v = value.trim();
  if (!command || !v) return null;
  return `/${command} ${v}`;
}
