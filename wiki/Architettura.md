# Architettura

*[English version](Architecture)*

Isola Claude è un'app **Electron** scritta in **TypeScript**. Il processo principale (Node) parla con Claude tramite l'**Agent SDK** di Claude Code; tre finestre web, isolate, disegnano l'interfaccia.

```
┌──────────────────────── processo principale (src/main) ────────────────────────┐
│ ClaudeSession ── Agent SDK (query) ── binario Claude Code incluso nell'app        │
│   │  hook PreToolUse + canUseTool → PermissionBroker → attenzioni nell'isola      │
│   │  strumenti MCP "isola": artefatti, concetti, modalità immersiva, domande      │
│   ▼                                                                              │
│ AppStore (stato unico) ──► eventi IPC ──► finestre                               │
│ Desktop (Win32 via koffi): riduci/ripristina finestre, finestra sopra il desktop │
│ Protocolli: app://isola (interfacce)  isola-artefatto:// (documenti isolati)      │
└──────────────────────────────────────────────────────────────────────────────────┘
        │ preload (contextBridge, lista chiusa di canali)
        ▼
  island/      finestra trasparente in alto, sempre in primo piano, click-through
  immersive/   finestra a schermo intero sopra lo sfondo del desktop
  settings/    finestra normale
```

## Cartelle

| Percorso | Contenuto |
|---|---|
| `src/core/` | Logica pura, senza Electron, coperta dai test: permessi, limiti d'uso, trascrizione, thread, espressioni dell'isola, grafo, artefatti, colori. |
| `src/shared/` | Tipi e contratto IPC condivisi. |
| `src/main/` | Processo principale: finestre, stato, sessione Claude, permessi, impostazioni, registro, protocolli. |
| `src/main/claude/` | Integrazione con l'Agent SDK: sessione, prompt di sistema, sotto-agenti, strumenti MCP. |
| `src/main/platform/` | Integrazione con il desktop: `win32.ts` (Windows) e una versione vuota per gli altri sistemi. |
| `src/preload/` | Ponte sicuro `window.isola`. |
| `src/renderer/` | Le tre interfacce e i moduli comuni (voce, dettatura, tema). |
| `test/` | Test Vitest della logica in `src/core`. |
| `scripts/` | Build, icona, controllo visivo. |
| `prototype/` | Prototipo visivo di riferimento. |

## Sessione Claude

`ClaudeSession` (`src/main/claude/session.ts`) tiene aperta **una conversazione** con `query()` in modalità streaming: i messaggi dell'utente entrano da una coda asincrona, quindi la conversazione prosegue tra un prompt e l'altro.

Opzioni principali:
- `systemPrompt`: preset `claude_code` più un'aggiunta in italiano (`prompt.ts`) che spiega le due modalità e gli strumenti dell'isola.
- `settingSources: ['user', 'project', 'local']`: impostazioni di Claude Code come nella CLI (env, `apiKeyHelper`, plugin). Senza chiave API dell'app si aggiungono le variabili di `claudeCode.environmentVariables` del settings.json di VS Code (`src/core/workEnv.ts`).
- `/iniziativa`: se un plugin offre il comando, a inizio conversazione viene inviato in un turno nascosto (la sua risposta non viene mostrata).
- `agents`: tre sotto-agenti (`ricerca`, `esecutore`, `esperto`) per i lavori in parallelo; ognuno diventa un satellite nella modalità immersiva.
- `mcpServers.isola`: strumenti in-process (`tools.ts`):
  - `mostra_artefatto`: mostra un file o un contenuto come scheda. Con `attendi_risposta` (e `scelte_rapide`) la scheda ha chat e pulsanti e lo strumento aspetta la risposta (`AppStore.awaitAnswer`).
  - `aggiungi_concetti`: fa crescere il grafo.
  - `richiedi_modalita_immersiva`: chiede all'utente di entrare in immersiva.
  - `chiedi_utente`: domanda con risposte proposte (sostituisce `AskUserQuestion`); con meno di 4 opzioni aggiunge "Scrivo io".
- `includePartialMessages`: per sapere subito quando pensa e quando scrive.

I messaggi dell'SDK vengono tradotti in stato: attività (pensa, lavora, parla), riga d'azione, avanzamento (dalla lista `TodoWrite`), thread (`task_started` / `task_progress` / `task_notification`), contesto (`getContextUsage`) e limiti d'uso (API di utilizzo dell'abbonamento quando disponibile, altrimenti gli eventi `rate_limit_event`, marcati "≈").

## Permessi

1. L'hook `PreToolUse` chiama `evaluatePolicy()` (`src/core/permissions.ts`): risponde *allow* oppure *ask*.
2. Se *ask*, l'SDK chiama `canUseTool`, che passa al `PermissionBroker`: la richiesta diventa un'"attenzione" mostrata nell'isola (o come fumetto del thread nella modalità immersiva) e la promessa si risolve con il pulsante scelto.
3. Ogni decisione finisce nel registro (`actionLog.ts`).

## Stato e interfacce

`AppStore` contiene lo stato unico (`AppSnapshot`), la coda delle attenzioni, il grafo, gli artefatti e la modalità. Ogni modifica viene inviata a tutte le finestre (con un limite di 50 ms). Le interfacce non hanno logica di business: disegnano lo stato e mandano richieste (`sendPrompt`, `answer`, `setImmersive`…).

## Transizione tra le modalità

Le due finestre sono separate, quindi la transizione è coreografata:
- il processo principale invia `mode` con le fasi `entering → immersive` o `exiting → standard`, e usa le stesse durate (1,15 s in entrata, 0,82 s in uscita, 250 ms con effetti ridotti);
- l'isola si schiaccia e si ritrae; la finestra immersiva disegna gli occhi che scendono al centro, il lampo e gli anelli che si aprono;
- se la transizione viene invertita a metà, entrambe ripartono dal punto in cui erano.

## Finestra immersiva sopra il desktop

Su Windows (`platform/win32.ts`, con `koffi`):
- all'entrata le finestre visibili vengono ridotte a icona senza rubare il focus, e all'uscita ripristinate nell'ordine inverso;
- la finestra immersiva si inserisce **subito sopra la finestra del desktop** (Progman o il WorkerW con le icone), non con `HWND_BOTTOM` che la nasconderebbe sotto il desktop; dopo ogni cambio dell'ordine Z (`WM_WINDOWPOSCHANGED`, fuoco) torna lì: così le nuove finestre si aprono sopra di lei;
- resta sempre grande quanto il monitor principale (Windows tende a ridurla all'area di lavoro);
- Chromium non deve considerarla "coperta" (`CalculateNativeWinOcclusion` disattivato), altrimenti smette di disegnarla;
- in alternativa (impostazione "Sfondo del desktop", sperimentale) si aggancia al `WorkerW` dello sfondo: solo visiva, non cliccabile.

## Risposte

A fine turno `onAnswer` riceve anche se nel turno è comparsa una nuova scheda. In modalità immersiva: se sì non mostra altro; altrimenti testo lungo → scheda, testo breve → `caption` (messaggio temporaneo sotto il nucleo). In modalità standard l'isola mostra l'anteprima.

## Artefatti

Gli artefatti vengono serviti da `isola-artefatto://doc/<id>` con una propria **CSP senza rete** e mostrati in iframe `sandbox="allow-scripts"` (senza `allow-same-origin`): possono eseguire script propri (grafici, mermaid) ma non vedere l'app né Internet. Markdown passa da `marked`, mermaid usa una copia locale della libreria.

## Voce

Whisper gira **in locale** in un worker (`transformers.js` + ONNX Runtime, modello `whisper-base` o `whisper-small`):
- **WebGPU** se disponibile (encoder fp32, decoder q4, con un'esecuzione a vuoto per compilare gli shader); altrimenti **WebAssembly** quantizzato q8, con più thread quando la pagina è isolata (COOP/COEP);
- il testo provvisorio viene ricalcolato al massimo ogni 0,4 s, ma mai più spesso di quanto è durata l'ultima trascrizione, così la conferma finale non resta in coda;
- il pezzo si chiude dopo 0,9 s di silenzio o 25 s;
- i cicli tipici di Whisper ("primo il mio primo il mio…") vengono compressi (`collapseRepeats`, più `no_repeat_ngram_size`).

Il modello viene scaricato da huggingface.co al primo uso e conservato nella cache dell'app.

## Aggiornamenti

`src/main/updater.ts`: legge l'ultima release dall'API di GitHub (senza token, poi con il token salvato, poi con `gh auth token`), scarica `SHA256SUMS.txt` e l'installer, verifica l'impronta e avvia l'installer NSIS con `/S --updated --force-run`.
