# Architecture

*[Versione italiana](Architettura)*

Isola Claude is an **Electron** app written in **TypeScript**. The main process (Node) talks to Claude through the Claude Code **Agent SDK**; three isolated web windows draw the interface.

```
┌──────────────────────────── main process (src/main) ─────────────────────────────┐
│ ClaudeSession ── Agent SDK (query) ── Claude Code binary bundled with the app     │
│   │  PreToolUse hook + canUseTool → PermissionBroker → "attentions" in the island │
│   │  "isola" MCP tools: artifacts, concepts, immersive mode, questions           │
│   ▼                                                                              │
│ AppStore (single state) ──► IPC events ──► windows                               │
│ Desktop (Win32 via koffi): minimise/restore windows, window just above desktop   │
│ Protocols: app://isola (UI)   isola-artefatto:// (isolated documents)             │
└──────────────────────────────────────────────────────────────────────────────────┘
        │ preload (contextBridge, closed list of channels)
        ▼
  island/      transparent window at the top, always on top, click-through
  immersive/   full-screen window just above the desktop
  settings/    normal window
```

## Folders

| Path | Content |
|---|---|
| `src/core/` | Pure logic, no Electron, covered by tests: permissions, usage limits, transcription, threads, island expressions, graph, artifacts, colours, work environment, updates. |
| `src/shared/` | Shared types and IPC contract. |
| `src/main/` | Main process: windows, state, Claude session, permissions, settings, log, protocols, updater. |
| `src/main/claude/` | Agent SDK integration: session, system prompt, sub-agents, MCP tools. |
| `src/main/platform/` | Desktop integration: `win32.ts` (Windows) and an empty version for other systems. |
| `src/preload/` | Safe bridge `window.isola`. |
| `src/renderer/` | The three UIs and shared modules (voice, dictation, theme). |
| `test/` | Vitest tests for `src/core`. |
| `scripts/` | Build, icon, visual check. |
| `prototype/` | Reference visual prototype. |

## Claude session

`ClaudeSession` (`src/main/claude/session.ts`) keeps **one conversation** open with `query()` in streaming mode: user messages enter through an async queue, so the conversation carries on between prompts.

Main options:
- `systemPrompt`: the `claude_code` preset plus an Italian addition (`prompt.ts`) that explains the two modes, the island tools and how to answer (short message or card, never both).
- `settingSources: ['user', 'project', 'local']`: Claude Code settings as in the CLI (env, `apiKeyHelper`, plugins). Without an app API key, the variables from `claudeCode.environmentVariables` in VS Code's settings.json are added (`src/core/workEnv.ts`).
- `/iniziativa`: if a plugin provides the command, it is sent at the start of the conversation in a hidden turn (its answer is not shown).
- `agents`: three sub-agents (`ricerca` = research, `esecutore` = executor, `esperto` = expert) for parallel work; each one becomes a satellite in immersive mode.
- `mcpServers.isola`: in-process tools (`tools.ts`):
  - `mostra_artefatto`: shows a file or content as a card. With `attendi_risposta` (and `scelte_rapide`) the card gets a chat and quick-reply buttons and the tool waits for the answer (`AppStore.awaitAnswer`).
  - `aggiungi_concetti`: grows the concept graph.
  - `richiedi_modalita_immersiva`: asks the user to enter immersive mode.
  - `chiedi_utente`: question with suggested answers (replaces `AskUserQuestion`); with fewer than 4 options it adds "Scrivo io" (I'll type it).
- `includePartialMessages`: to know right away when Claude is thinking and when it is writing.

SDK messages are translated into state: activity (thinking, working, speaking), action line, progress (from the `TodoWrite` list), threads (`task_started` / `task_progress` / `task_notification`), context (`getContextUsage`) and usage limits (subscription usage API when available, otherwise `rate_limit_event` events, marked "≈").

## Permissions

1. The `PreToolUse` hook calls `evaluatePolicy()` (`src/core/permissions.ts`): it answers *allow* or *ask*.
2. On *ask*, the SDK calls `canUseTool`, which goes to the `PermissionBroker`: the request becomes an "attention" shown in the island (or as a thread bubble in immersive mode) and the promise resolves with the chosen button.
3. Every decision is written to the log (`actionLog.ts`).

## State and UI

`AppStore` holds the single state (`AppSnapshot`), the attention queue, the graph, the artifacts and the mode. Every change is sent to all windows (throttled to 50 ms). The UIs have no business logic: they draw the state and send requests (`sendPrompt`, `answer`, `setImmersive`, `answerArtifact`…).

## Answers

At the end of a turn `onAnswer` also learns whether a new card appeared during the turn. In immersive mode: if so, nothing else is shown; otherwise long text → card, short text → `caption` (temporary message below the core). In standard mode the island shows a preview.

## Mode transition

The two windows are separate, so the transition is choreographed:
- the main process sends `mode` with the phases `entering → immersive` or `exiting → standard`, using the same durations (1.15 s in, 0.82 s out, 250 ms with reduced effects);
- the island squeezes and retracts; the immersive window draws the eyes moving down to the centre, the flash and the rings opening;
- if the transition is reversed halfway, both restart from where they were.

## Immersive window above the desktop

On Windows (`platform/win32.ts`, with `koffi`):
- on entry visible windows are minimised without stealing focus, and restored in reverse order on exit;
- the immersive window is placed **just above the desktop window** (Progman or the WorkerW with the icons), not with `HWND_BOTTOM`, which would hide it below the desktop; after every Z-order change (`WM_WINDOWPOSCHANGED`, focus) it goes back there, so new windows open above it;
- it always stays as large as the primary monitor (Windows tends to shrink it to the work area); its toolbar and the block below the core keep clear of the taskbar;
- Chromium must not consider it "occluded" (`CalculateNativeWinOcclusion` disabled), otherwise it stops drawing it;
- alternatively (setting "Sfondo del desktop" = desktop background, experimental) it attaches to the wallpaper `WorkerW`: visual only, not clickable.

## Artifacts

Artifacts are served from `isola-artefatto://doc/<id>` with their own **network-less CSP** and shown in `sandbox="allow-scripts"` iframes (without `allow-same-origin`): they can run their own scripts (charts, mermaid) but cannot see the app or the Internet. Markdown goes through `marked`; mermaid uses a local copy of the library. In stack view, hovering a card brings it to the front and spreads the others; full screen disables that.

## Voice

Whisper runs **locally** in a worker (`transformers.js` + ONNX Runtime, `whisper-base` or `whisper-small` model):
- **WebGPU** when available (fp32 encoder, q4 decoder, with a dry run to compile shaders); otherwise q8-quantised **WebAssembly**, multi-threaded when the page is cross-origin isolated (COOP/COEP);
- the partial text is recomputed at most every 0.4 s, but never more often than the last transcription took, so the final confirmation never waits in a queue;
- a segment closes after 0.9 s of silence or 25 s;
- Whisper's typical loops ("primo il mio primo il mio…") are collapsed (`collapseRepeats`, plus `no_repeat_ngram_size`).

The model is downloaded from huggingface.co on first use and kept in the app's cache.

## Updates

`src/main/updater.ts`: reads the latest release from the GitHub API (no token first, then the saved token, then `gh auth token`), downloads `SHA256SUMS.txt` and the installer, checks the hash and starts the NSIS installer with `/S --updated --force-run`.
