// Sessione con Claude Code tramite l'Agent SDK: invio dei messaggi, flusso
// degli eventi, permessi, thread paralleli e consumo.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type * as Sdk from '@anthropic-ai/claude-agent-sdk';
import type { CanUseTool, HookCallback, Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { actionLabel, describeTool, evaluatePolicy } from '../../core/permissions';
import { ThreadTracker } from '../../core/threads';
import { currentTodo, shortLabel, stepsFromTodos, todoProgress, todosFromInput } from '../../core/todo';
import { conceptsToPatch } from '../../core/graph';
import { applyRateLimitEvent, contextPct, pickLimit } from '../../core/usage';
import { findInitiativeCommand, initiativePrompt, mergeMissing, vscodeClaudeEnv } from '../../core/workEnv';
import type { Settings } from '../../shared/types';
import { logAction } from '../actionLog';
import type { PermissionBroker } from '../permissionBroker';
import type { AppStore } from '../store';
import { claudeBinaryPath } from './binary';
import { AGENTS, SYSTEM_APPEND } from './prompt';
import { createIsolaServer, SERVER_NAME, type ToolDeps } from './tools';

/** Coda asincrona usata come flusso di input della sessione. */
class InputQueue implements AsyncIterable<SDKUserMessage> {
  private items: SDKUserMessage[] = [];
  private waiters: ((r: IteratorResult<SDKUserMessage>) => void)[] = [];
  private closed = false;
  push(m: SDKUserMessage) {
    const w = this.waiters.shift();
    if (w) w({ value: m, done: false });
    else this.items.push(m);
  }
  close() {
    this.closed = true;
    for (const w of this.waiters.splice(0)) w({ value: undefined, done: true });
  }
  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const it = this.items.shift();
        if (it) return Promise.resolve({ value: it, done: false });
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((r) => this.waiters.push(r));
      },
    };
  }
}

/**
 * Variabili d'ambiente impostate nel plugin Claude Code di VS Code
 * (claudeCode.environmentVariables): servono quando la chiave di lavoro è definita solo lì.
 */
function readVscodeClaudeEnv(): Record<string, string> {
  const base = process.platform === 'win32' ? process.env.APPDATA : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : join(homedir(), '.config');
  if (!base) return {};
  const env: Record<string, string> = {};
  for (const app of ['Code', 'Code - Insiders', 'Cursor']) {
    try {
      const found = vscodeClaudeEnv(readFileSync(join(base, app, 'User', 'settings.json'), 'utf8'));
      for (const [k, v] of Object.entries(found)) if (!(k in env)) env[k] = v;
    } catch {
      // editor non installato o file illeggibile
    }
  }
  return env;
}

type SdkModule = typeof Sdk;
let sdkPromise: Promise<SdkModule> | null = null;
const loadSdk = () => (sdkPromise ??= import('@anthropic-ai/claude-agent-sdk'));

export interface SessionDeps {
  store: AppStore;
  broker: PermissionBroker;
  settings: () => Settings;
  apiKey: () => string | null;
  proposeImmersive: ToolDeps['proposeImmersive'];
  notifyArtifact: ToolDeps['notifyArtifact'];
  /** cardShown: nel turno Claude ha già mostrato una scheda. */
  onAnswer: (text: string, threads: number, cardShown: boolean) => void;
}

const ERR_TEXT: Record<string, string> = {
  authentication_failed: 'Accesso non valido: entra con Claude Code o imposta una chiave API',
  billing_error: 'Problema con l\'abbonamento o il credito',
  rate_limit: 'Limite d\'uso raggiunto: riprova più tardi',
  invalid_request: 'Richiesta non valida',
  server_error: 'Errore del servizio: riprovo al prossimo messaggio',
  max_output_tokens: 'Risposta troppo lunga, interrotta',
};

export class ClaudeSession {
  private q: Query | null = null;
  private input: InputQueue | null = null;
  private abort: AbortController | null = null;
  private tracker = new ThreadTracker();
  private agentToTask = new Map<string, string>();
  private alwaysAllow = new Set<string>();
  private answerText = '';
  private busy = false;
  private initiativePending = false;
  private hiddenTurns = 0;
  private cardsAtStart = new Set<string>();
  private rootLabel = '';

  /** Aggiunge al grafo rami sotto la richiesta in corso (passi, thread). */
  private growGraph(labels: string[], thread?: string): void {
    const items = labels.filter((l) => l && l !== this.rootLabel).map((l) => ({ concetto: l, padre: this.rootLabel || undefined, thread }));
    if (items.length) this.d.store.addGraph(conceptsToPatch(this.d.store.graph, items));
  }
  private usageTimer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;
  lastError: string | null = null;

  constructor(private d: SessionDeps) {
    this.pruneTimer = setInterval(() => {
      if (this.tracker.prune()) this.pushThreads();
    }, 1000);
  }

  get cwd(): string {
    return this.d.settings().workingDir || homedir();
  }

  get active(): boolean {
    return this.q != null;
  }

  /** Avvia il processo di Claude Code se non è già attivo. */
  async ensure(): Promise<void> {
    if (this.q) return;
    const sdk = await loadSdk();
    const s = this.d.settings();
    const input = new InputQueue();
    const abort = new AbortController();
    const env: Record<string, string | undefined> = { ...process.env };
    const key = this.d.apiKey();
    if (key) env.ANTHROPIC_API_KEY = key;
    else mergeMissing(env, readVscodeClaudeEnv());
    const isola = createIsolaServer(sdk, {
      store: this.d.store,
      broker: this.d.broker,
      cwd: () => this.cwd,
      proposeImmersive: this.d.proposeImmersive,
      notifyArtifact: this.d.notifyArtifact,
      threadOf: () => null,
      setupTurn: () => this.hiddenTurns > 0,
      toast: (t) => this.d.store.toast(t),
    });
    const exe = claudeBinaryPath();
    const q = sdk.query({
      prompt: input,
      options: {
        abortController: abort,
        cwd: this.cwd,
        env,
        model: s.model || undefined,
        permissionMode: 'default',
        // come la CLI: impostazioni utente (~/.claude/settings.json: env, apiKeyHelper, plugin),
        // del progetto e locali. Le impostazioni gestite dall'azienda valgono sempre.
        settingSources: ['user', 'project', 'local'],
        includePartialMessages: true,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: SYSTEM_APPEND },
        agents: AGENTS,
        mcpServers: { [SERVER_NAME]: isola },
        disallowedTools: ['AskUserQuestion'],
        hooks: { PreToolUse: [{ hooks: [this.preToolUse] }] },
        canUseTool: this.canUseTool,
        ...(exe ? { pathToClaudeCodeExecutable: exe } : {}),
        stderr: () => undefined,
      },
    });
    this.q = q;
    this.input = input;
    this.abort = abort;
    this.initiativePending = true;
    void this.consume(q);
    this.usageTimer = setInterval(() => void this.refreshUsage(), 60_000);
    setTimeout(() => void this.refreshUsage(), 4000);
  }

  async send(text: string): Promise<void> {
    const t = text.trim();
    if (!t) return;
    this.d.store.clearAttentions((a) => a.kind === 'risposta' || a.kind === 'completato' || a.kind === 'errore');
    this.d.store.patch({ activity: 'pensa', action: '', progress: null, error: null });
    this.answerText = '';
    this.cardsAtStart = new Set(this.d.store.artifacts.map((a) => a.id));
    // ogni richiesta è un macro-tema del grafo; passi e thread ci crescono sotto
    this.rootLabel = shortLabel(t, 32);
    this.d.store.patch({ steps: null });
    this.d.store.addGraph(conceptsToPatch(this.d.store.graph, [{ concetto: this.rootLabel }]));
    this.busy = true;
    try {
      await this.ensure();
    } catch (e) {
      this.fail(e);
      return;
    }
    await this.setInitiative();
    this.input?.push({ type: 'user', message: { role: 'user', content: t }, parent_tool_use_id: null });
  }

  /**
   * Se un plugin di lavoro offre /iniziativa, la imposta all'inizio della conversazione
   * con il valore scelto nelle impostazioni (predefinito "nessuna"). Il turno resta nascosto.
   */
  private async setInitiative(): Promise<void> {
    if (!this.initiativePending || !this.q) return;
    this.initiativePending = false;
    let cmd: string | null;
    try {
      cmd = findInitiativeCommand(await this.q.supportedCommands());
    } catch {
      return;
    }
    const text = initiativePrompt(cmd, this.d.settings().initiative);
    if (!text) return;
    this.hiddenTurns++;
    logAction({ tool: 'Iniziativa', summary: text, decision: 'consentito' });
    this.input?.push({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null });
  }

  async interrupt(): Promise<void> {
    this.d.broker.cancelAll();
    try {
      await this.q?.interrupt();
    } catch {
      // nessun turno in corso
    }
  }

  async stopThread(taskId: string): Promise<void> {
    this.d.broker.cancelAll(taskId);
    try {
      await this.q?.stopTask(taskId);
    } catch {
      // il thread era già finito
    }
    this.tracker.finish(taskId, 'stopped');
    this.pushThreads();
  }

  /** Chiude la conversazione: la prossima richiesta ne apre una nuova. */
  reset(): void {
    this.d.broker.cancelAll();
    this.input?.close();
    this.abort?.abort();
    try {
      this.q?.close();
    } catch {
      // già chiusa
    }
    this.q = null;
    this.input = null;
    this.abort = null;
    if (this.usageTimer) clearInterval(this.usageTimer);
    this.usageTimer = null;
    this.tracker.clear();
    this.initiativePending = false;
    this.hiddenTurns = 0;
    this.agentToTask.clear();
    this.alwaysAllow.clear();
    this.busy = false;
    this.d.store.patch({ activity: 'attesa', action: '', progress: null, threads: [], usage: { ...this.d.store.snapshot.usage, contextPct: null } });
  }

  dispose(): void {
    this.reset();
    if (this.pruneTimer) clearInterval(this.pruneTimer);
  }

  // ---- permessi ----

  private threadForAgent(agentId: string | undefined): { id: string; name: string; hue: number } | null {
    if (!agentId) return null;
    const id = this.agentToTask.get(agentId) ?? (this.tracker.get(agentId) ? agentId : null);
    const t = id ? this.tracker.get(id) : undefined;
    return t ? { id: t.id, name: t.name, hue: t.hue } : null;
  }

  private allowKey(tool: string, input: unknown): string {
    if (tool === 'Bash' || tool === 'PowerShell') {
      const c = input && typeof input === 'object' ? String((input as { command?: unknown }).command ?? '') : '';
      return tool + ':' + c.trim();
    }
    return tool;
  }

  private preToolUse: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse') return {};
    const level = this.d.settings().permissionLevel;
    const r = evaluatePolicy(level, input.tool_name, input.tool_input);
    const allowed = r.decision === 'allow' || (!r.dangerous && this.alwaysAllow.has(this.allowKey(input.tool_name, input.tool_input)));
    const th = this.threadForAgent(input.agent_id);
    if (allowed) logAction({ tool: input.tool_name, summary: describeTool(input.tool_name, input.tool_input), decision: 'consentito', thread: th?.name });
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: allowed ? 'allow' : 'ask',
        permissionDecisionReason: allowed ? 'Consentito dal livello di permesso scelto' : (r.reason ?? 'Richiede conferma dell\'utente'),
      },
    };
  };

  private canUseTool: CanUseTool = async (toolName, input, opts) => {
    const level = this.d.settings().permissionLevel;
    const r = evaluatePolicy(level, toolName, input);
    const th = this.threadForAgent(opts.agentID);
    const what = describeTool(toolName, input);
    const options = r.dangerous ? ['Consenti', 'Nega'] : ['Consenti', 'Nega', 'Consenti sempre'];
    const title = th ? `${th.name} chiede un permesso` : 'Claude chiede un permesso';
    const body = (r.reason ? `⚠ ${r.reason}: ` : '') + what;
    logAction({ tool: toolName, summary: what, decision: 'chiesto', thread: th?.name });
    const prevActivity = this.d.store.snapshot.activity;
    const choice = await this.d.broker.ask('permesso', title, body, options, th ? { threadId: th.id, threadName: th.name, threadHue: th.hue } : {}, opts.signal);
    this.d.store.patch({ activity: prevActivity === 'attesa' ? 'lavora' : prevActivity });
    if (choice === 'Consenti' || choice === 'Consenti sempre') {
      if (choice === 'Consenti sempre') this.alwaysAllow.add(this.allowKey(toolName, input));
      logAction({ tool: toolName, summary: what, decision: 'consentito', thread: th?.name });
      return { behavior: 'allow', updatedInput: input };
    }
    logAction({ tool: toolName, summary: what, decision: 'negato', thread: th?.name });
    return { behavior: 'deny', message: choice === '__annullato__' ? 'Richiesta annullata.' : 'L\'utente ha negato il permesso.' };
  };

  // ---- flusso dei messaggi ----

  private async consume(q: Query): Promise<void> {
    try {
      for await (const m of q) this.handle(m);
      if (this.q === q && this.busy) this.finishTurn(false);
    } catch (e) {
      if (this.q === q) this.fail(e);
    } finally {
      if (this.q === q) {
        this.q = null;
        this.input = null;
        if (this.usageTimer) clearInterval(this.usageTimer);
        this.usageTimer = null;
      }
    }
  }

  private pushThreads(): void {
    this.d.store.patch({ threads: this.tracker.list() });
  }

  private handle(m: SDKMessage): void {
    const st = this.d.store;
    switch (m.type) {
      case 'system': {
        const sm = m as SDKMessage & { subtype: string };
        if (sm.subtype === 'init') {
          st.patch({ authOk: true });
        } else if (sm.subtype === 'task_started') {
          const t = m as Sdk.SDKTaskStartedMessage;
          if (t.task_type && t.task_type !== 'local_agent' && !t.subagent_type) return;
          this.tracker.start(t.task_id, t.tool_use_id, t.description, t.subagent_type);
          this.pushThreads();
          if (t.description) this.growGraph([shortLabel(t.description, 36)], t.task_id);
        } else if (sm.subtype === 'task_progress') {
          const t = m as Sdk.SDKTaskProgressMessage;
          this.tracker.progressSummary(t.task_id, t.summary, t.last_tool_name);
          this.pushThreads();
        } else if (sm.subtype === 'task_notification') {
          const t = m as Sdk.SDKTaskNotificationMessage;
          this.tracker.finish(t.task_id, t.status === 'completed' ? 'done' : t.status === 'failed' ? 'failed' : 'stopped', t.summary);
          this.pushThreads();
        } else if (sm.subtype === 'task_updated') {
          const t = m as Sdk.SDKTaskUpdatedMessage;
          const s = t.patch.status;
          if (s === 'completed' || s === 'failed' || s === 'killed') {
            this.tracker.finish(t.task_id, s === 'completed' ? 'done' : s === 'failed' ? 'failed' : 'stopped');
            this.pushThreads();
          }
        }
        return;
      }
      case 'rate_limit_event': {
        const r = m as Sdk.SDKRateLimitEvent;
        st.patch({ usage: applyRateLimitEvent(st.snapshot.usage, r.rate_limit_info) });
        return;
      }
      case 'stream_event': {
        if (m.parent_tool_use_id) return;
        const ev = m.event as { type: string; delta?: { type: string; text?: string }; content_block?: { type: string } };
        if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
          this.answerText += ev.delta.text;
          if (st.snapshot.activity !== 'parla') st.patch({ activity: 'parla', action: 'Scrivo la risposta…' });
        } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
          this.answerText = '';
          st.patch({ activity: 'lavora' });
        } else if (ev.type === 'content_block_start' && ev.content_block?.type === 'thinking' && st.snapshot.activity !== 'lavora') {
          st.patch({ activity: 'pensa' });
        }
        return;
      }
      case 'assistant': {
        const am = m as Sdk.SDKAssistantMessage;
        if (am.error) {
          const msg = ERR_TEXT[am.error] ?? 'Errore durante la risposta';
          if (am.error === 'authentication_failed') st.patch({ authOk: false });
          this.lastError = msg;
          st.patch({ error: msg });
        }
        const taskId = this.tracker.taskForToolUse(am.parent_tool_use_id);
        if (taskId && am.agent_id) this.agentToTask.set(am.agent_id, taskId);
        if (am.context_usage && !am.parent_tool_use_id) {
          const pct = contextPct({ percentage: am.context_usage.percentage });
          if (pct != null) st.patch({ usage: { ...st.snapshot.usage, contextPct: pct } });
        }
        for (const b of am.message.content as { type: string; name?: string; input?: unknown; text?: string }[]) {
          if (b.type === 'tool_use' && b.name) {
            if (taskId) {
              this.tracker.toolUse(taskId, b.name, b.input);
              if (b.name === 'TodoWrite') this.tracker.setProgress(taskId, todoProgress(todosFromInput(b.input)));
              this.pushThreads();
            } else if (!am.parent_tool_use_id) {
              const patch: Parameters<AppStore['patch']>[0] = { activity: 'lavora', action: actionLabel(b.name, b.input) };
              if (b.name === 'TodoWrite') {
                const todos = todosFromInput(b.input);
                patch.progress = todoProgress(todos);
                patch.steps = stepsFromTodos(todos);
                // i passi diventano rami del grafo sotto la richiesta
                this.growGraph((patch.steps ?? []).map((s) => s.label));
                patch.action = currentTodo(todos) ?? 'Aggiorno la lista delle attività';
              }
              if (b.name === 'Agent' || b.name === 'Task') patch.action = 'Avvio thread paralleli';
              st.patch(patch);
            }
          } else if (b.type === 'text' && b.text && !am.parent_tool_use_id) {
            // il testo completo del blocco sostituisce quello arrivato a pezzi
            this.answerText = b.text;
          }
        }
        return;
      }
      case 'result': {
        const r = m as Sdk.SDKResultMessage;
        if (this.hiddenTurns > 0) {
          // fine del turno nascosto (/iniziativa): la risposta non va mostrata
          this.hiddenTurns--;
          this.answerText = '';
          st.patch({ activity: 'pensa', action: '', error: null });
          return;
        }
        if (r.subtype === 'success') {
          if (r.result) this.answerText = r.result;
          this.finishTurn(r.is_error);
        } else {
          this.lastError = 'Il lavoro si è interrotto: ' + (r.subtype === 'error_max_turns' ? 'troppi passaggi' : 'errore di esecuzione');
          st.patch({ error: this.lastError });
          this.finishTurn(true);
        }
        void this.refreshUsage();
        return;
      }
      default:
        return;
    }
  }

  private finishTurn(isError: boolean): void {
    const st = this.d.store;
    this.busy = false;
    const n = this.tracker.list().length;
    this.tracker.finishAll('done');
    this.pushThreads();
    if (isError || st.snapshot.error) {
      st.patch({ activity: 'errore', action: st.snapshot.error ?? 'Errore', progress: null });
      setTimeout(() => {
        if (st.snapshot.activity === 'errore') st.patch({ activity: 'attesa', action: '' });
      }, 7000);
      return;
    }
    const text = this.answerText.trim();
    st.patch({ activity: 'attesa', action: '', progress: null, lastAnswer: text });
    const cardShown = this.d.store.artifacts.some((a) => !this.cardsAtStart.has(a.id));
    this.d.onAnswer(text, n, cardShown);
  }

  private fail(e: unknown): void {
    const raw = e instanceof Error ? e.message : String(e);
    let msg = 'Claude Code non risponde';
    if (/not found|ENOENT|executable/i.test(raw)) msg = 'Eseguibile di Claude Code non trovato';
    else if (/auth|login|api key|401/i.test(raw)) msg = 'Accesso non valido: entra con Claude Code o imposta una chiave API';
    else if (/abort/i.test(raw)) msg = 'Interrotto';
    this.lastError = msg;
    this.busy = false;
    this.tracker.finishAll('failed');
    this.d.broker.cancelAll();
    this.d.store.patch({ activity: 'errore', action: msg, error: msg, progress: null, threads: this.tracker.list() });
    setTimeout(() => {
      if (this.d.store.snapshot.activity === 'errore') this.d.store.patch({ activity: 'attesa', action: '' });
    }, 7000);
  }

  /** Legge contesto e limiti d'uso. I limiti esistono solo con l'abbonamento. */
  async refreshUsage(): Promise<void> {
    const q = this.q;
    if (!q) return;
    const st = this.d.store;
    try {
      const c = await q.getContextUsage({ detail: 'summary' });
      const pct = contextPct(c);
      if (pct != null) st.patch({ usage: { ...st.snapshot.usage, contextPct: pct } });
    } catch {
      // dato non disponibile
    }
    try {
      const u = await q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true });
      if (u.rate_limits_available && u.rate_limits) {
        const limit = pickLimit(u.rate_limits);
        if (limit) st.patch({ usage: { ...st.snapshot.usage, limit, limitSource: 'abbonamento' } });
      } else if (!u.rate_limits_available && st.snapshot.usage.limitSource !== 'evento') {
        st.patch({ usage: { ...st.snapshot.usage, limit: null, limitSource: 'non-disponibile' } });
      }
    } catch {
      // API sperimentale: può mancare o cambiare
    }
  }

  newId(): string {
    return randomUUID();
  }
}
