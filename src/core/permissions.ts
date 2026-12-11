// Politica dei permessi: decide se un'azione di Claude può partire da sola
// o se va chiesta all'utente. Logica pura, testata in test/permissions.test.ts.
import type { PermissionLevel } from '../shared/types';

export type PolicyDecision = 'allow' | 'ask';

export interface PolicyResult {
  decision: PolicyDecision;
  /** Motivo leggibile (italiano) quando la decisione è 'ask' per la blocklist. */
  reason?: string;
  /** true se l'azione è nella lista di quelle da confermare sempre. */
  dangerous: boolean;
}

/** Strumenti interni dell'interfaccia: non toccano il PC, sempre consentiti. */
export const UI_TOOL_PREFIX = 'mcp__isola__';

/** Strumenti consentiti in automatico al livello 'auto-lettura'. */
export const AUTO_TOOLS = new Set([
  'Read',
  'Glob',
  'Grep',
  'LS',
  'WebSearch',
  'WebFetch',
  'Edit',
  'MultiEdit',
  'Write',
  'NotebookEdit',
  'NotebookRead',
  'TodoWrite',
  'Agent',
  'Task',
  'ToolSearch',
]);

/** Strumenti che eseguono comandi. */
export const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

interface DangerRule {
  re: RegExp;
  reason: string;
}

/**
 * Comandi che richiedono SEMPRE conferma, a qualunque livello di permesso:
 * cancellazioni di massa, formattazioni, modifiche al registro, caricamenti
 * verso l'esterno, spegnimenti, modifiche di sicurezza.
 */
export const DANGER_RULES: DangerRule[] = [
  { re: /\brm\s+(-[a-z]*[rf][a-z]*\s+)+/i, reason: 'Cancellazione ricorsiva o forzata' },
  { re: /\brmdir\s+\/s\b/i, reason: 'Cancellazione di cartelle con sottocartelle' },
  { re: /\b(del|erase)\s+.*\/[sq]\b/i, reason: 'Cancellazione di massa' },
  { re: /\bRemove-Item\b.*-Recurse/i, reason: 'Cancellazione ricorsiva' },
  { re: /\bRemove-Item\b.*\*/i, reason: 'Cancellazione con caratteri jolly' },
  { re: /\b(del|erase|rm)\s+[^\n]*\*/i, reason: 'Cancellazione con caratteri jolly' },
  { re: /\bformat(\.com)?\s+[a-z]:/i, reason: 'Formattazione di un disco' },
  { re: /\bFormat-Volume\b|\bClear-Disk\b|\bInitialize-Disk\b/i, reason: 'Formattazione di un disco' },
  { re: /\bdiskpart\b/i, reason: 'Gestione dei dischi' },
  { re: /\bmkfs\b|\bdd\s+if=/i, reason: 'Scrittura diretta su disco' },
  { re: /\breg(\.exe)?\s+(add|delete|import|load|unload|restore|copy)\b/i, reason: 'Modifica del registro di Windows' },
  { re: /\b(Set|New|Remove)-ItemProperty\b.*\b(HK(LM|CU|CR|U|CC)|Registry::)/i, reason: 'Modifica del registro di Windows' },
  { re: /\bregedit\b/i, reason: 'Modifica del registro di Windows' },
  { re: /\bbcdedit\b/i, reason: 'Modifica dell\'avvio del sistema' },
  { re: /\b(shutdown|Stop-Computer|Restart-Computer)\b/i, reason: 'Spegnimento o riavvio' },
  { re: /\bcipher\s+\/w\b/i, reason: 'Cancellazione sicura dello spazio libero' },
  { re: /\bvssadmin\s+delete\b|\bwbadmin\s+delete\b/i, reason: 'Cancellazione dei backup' },
  { re: /\bSet-MpPreference\b|\bnetsh\s+advfirewall\b/i, reason: 'Modifica delle protezioni di sicurezza' },
  { re: /\bSet-ExecutionPolicy\b/i, reason: 'Modifica dei criteri di esecuzione' },
  { re: /\bcurl(\.exe)?\b[^\n]*\s(-T|--upload-file|-F|--form|-d|--data(-binary|-raw)?)\b/i, reason: 'Invio di dati verso l\'esterno' },
  { re: /\bwget\b[^\n]*--post-(file|data)/i, reason: 'Invio di dati verso l\'esterno' },
  { re: /\bInvoke-(WebRequest|RestMethod)\b[^\n]*-Method\s+(Post|Put|Patch)/i, reason: 'Invio di dati verso l\'esterno' },
  { re: /\bInvoke-(WebRequest|RestMethod)\b[^\n]*-InFile\b/i, reason: 'Caricamento di un file verso l\'esterno' },
  { re: /\b(scp|rsync|sftp|ftp)\b/i, reason: 'Trasferimento di file verso un altro computer' },
  { re: /\bgit\s+push\b/i, reason: 'Pubblicazione su un repository remoto' },
  { re: /\b(npm|pnpm|yarn)\s+publish\b/i, reason: 'Pubblicazione di un pacchetto' },
  { re: /\bgh\s+(release|repo|gist)\s+(create|delete|upload)\b/i, reason: 'Pubblicazione su GitHub' },
  { re: /\btakeown\b|\bicacls\b[^\n]*\/(grant|remove|reset)/i, reason: 'Modifica dei permessi dei file' },
  { re: /\bschtasks\s+\/create\b|\bRegister-ScheduledTask\b/i, reason: 'Creazione di un\'attività pianificata' },
];

/** Restituisce il motivo se il comando è pericoloso, altrimenti null. */
export function dangerReason(command: string): string | null {
  for (const r of DANGER_RULES) if (r.re.test(command)) return r.reason;
  return null;
}

function commandOf(input: unknown): string {
  if (input && typeof input === 'object' && 'command' in input) {
    const c = (input as { command: unknown }).command;
    if (typeof c === 'string') return c;
  }
  return '';
}

/** Percorsi di sistema su cui la scrittura va sempre confermata. */
const PROTECTED_PATH = /^([a-z]:[\\/](windows|program files( \(x86\))?|programdata)[\\/]|\/(etc|usr|bin|sbin|boot|sys)\/)/i;

function pathOf(input: unknown): string {
  if (input && typeof input === 'object') {
    const o = input as Record<string, unknown>;
    for (const k of ['file_path', 'notebook_path', 'path']) if (typeof o[k] === 'string') return o[k] as string;
  }
  return '';
}

/** Decide cosa fare per uno strumento in base al livello scelto. */
export function evaluatePolicy(level: PermissionLevel, toolName: string, input: unknown): PolicyResult {
  if (toolName.startsWith(UI_TOOL_PREFIX)) return { decision: 'allow', dangerous: false };

  if (SHELL_TOOLS.has(toolName)) {
    const reason = dangerReason(commandOf(input));
    if (reason) return { decision: 'ask', reason, dangerous: true };
    return { decision: level === 'pieno' ? 'allow' : 'ask', dangerous: false };
  }

  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(toolName)) {
    const p = pathOf(input);
    if (p && PROTECTED_PATH.test(p)) return { decision: 'ask', reason: 'Modifica di un file di sistema', dangerous: true };
  }

  if (level === 'pieno') return { decision: 'allow', dangerous: false };
  if (level === 'auto-lettura' && AUTO_TOOLS.has(toolName)) return { decision: 'allow', dangerous: false };
  if (level === 'chiedi-sempre' && ['TodoWrite', 'Agent', 'Task', 'ToolSearch'].includes(toolName)) {
    return { decision: 'allow', dangerous: false };
  }
  return { decision: 'ask', dangerous: false };
}

/** Riassunto breve e leggibile di una chiamata a uno strumento. */
export function describeTool(toolName: string, input: unknown): string {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  const short = (t: string, n = 90) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
  switch (toolName) {
    case 'Bash':
    case 'PowerShell':
      return short(s('command').replace(/\s+/g, ' ').trim());
    case 'Read':
      return 'Legge ' + base(s('file_path'));
    case 'Write':
      return 'Scrive ' + base(s('file_path'));
    case 'Edit':
    case 'MultiEdit':
      return 'Modifica ' + base(s('file_path'));
    case 'NotebookEdit':
      return 'Modifica ' + base(s('notebook_path'));
    case 'Glob':
      return 'Cerca file ' + short(s('pattern'), 60);
    case 'Grep':
      return 'Cerca «' + short(s('pattern'), 50) + '»';
    case 'WebSearch':
      return 'Cerca sul web «' + short(s('query'), 60) + '»';
    case 'WebFetch':
      return 'Apre ' + short(s('url'), 70);
    case 'TodoWrite':
      return 'Aggiorna la lista delle attività';
    case 'Agent':
    case 'Task':
      return 'Avvia un thread: ' + short(s('description'), 60);
    default:
      if (toolName.startsWith('mcp__')) return toolName.split('__').pop() ?? toolName;
      return toolName;
  }
}

/** Etichetta per la riga d'azione nell'isola ("Legge main.ts"). */
export function actionLabel(toolName: string, input: unknown): string {
  if (toolName === 'Bash' || toolName === 'PowerShell') return 'Esegue ' + describeTool(toolName, input);
  return describeTool(toolName, input);
}
