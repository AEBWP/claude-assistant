# Sviluppo

*[English version](Development)*

## Requisiti

- Node.js 22
- Windows 10/11 per provare tutto (l'app parte anche su Linux, ma senza integrazione col desktop)

## Comandi

```bash
npm ci
```

```bash
npm run dev          # compila e avvia l'app
```

```bash
npm run lint && npm run typecheck && npm test
```

```bash
npm run dist:win     # installer NSIS in release/ (da eseguire su Windows)
```

`npm run test:visual` compila prima con `npm run build`, poi fotografa le interfacce con dati finti e salva le immagini in `docs/img/`. Richiede Playwright installato a livello di sistema (`npm i -g playwright` e `npx playwright install chromium`) e fallisce se le pagine registrano errori.

## Build

`scripts/build.mjs`:
1. compila processo principale e preload con esbuild (CommonJS; Agent SDK, koffi e zod restano in `node_modules`);
2. compila le tre interfacce con Vite (`dist/renderer`);
3. copia i file di ONNX Runtime (voce), `mermaid.min.js` (artefatti) e l'icona.

electron-builder impacchetta `dist/` e le dipendenze; il binario di Claude Code (`@anthropic-ai/claude-agent-sdk-win32-x64`) e koffi vengono estratti dall'archivio asar perché devono essere eseguibili.

## Test

- `test/*.test.ts`: logica pura in `src/core` (permessi, limiti, trascrizione, thread, espressioni, grafo, artefatti).
- Il controllo visivo verifica che le interfacce si carichino senza errori e produce le immagini di README e wiki.
- **Autodiagnosi**: con la variabile `ISOLA_SELFTEST=<file.json>` l'app si avvia, controlla l'integrazione nativa con Windows, il binario di Claude Code, la cifratura e un giro completo entrata/uscita dalla modalità immersiva, scrive il rapporto ed esce. La CI la esegue sull'app impacchettata su Windows.
- Il resto della parte Windows (posizione dell'isola, livello della finestra immersiva) e il login vanno provati a mano: vedi [Decisioni](Decisioni).

## CI e rilascio

- `.github/workflows/ci.yml`: a ogni push lint, tipi, test e build su Ubuntu, poi l'installer su Windows (scaricabile come artifact "Isola-Claude-Setup").
- `.github/workflows/release.yml`: a ogni tag `v*`, e a ogni push su `main` se la versione di `package.json` non ha ancora una release, costruisce l'installer su Windows, esegue l'autodiagnosi e pubblica la release con l'installer e `SHA256SUMS.txt` (il tag viene creato insieme alla release). Le note vengono da `docs/rilasci/<tag>.md`; i tag con un trattino (es. `v0.2.0-beta.1`) diventano pre-release.

Per una nuova versione:

```bash
npm version 0.2.0 --no-git-tag-version
```

```bash
git commit -am "Versione 0.2.0" && git push
```

Il push su `main` basta: la release `v0.2.0` viene creata dal workflow. In alternativa si può spingere un tag `v0.2.0`. Gli utenti la installano con *Impostazioni → Aggiorna*.

## Personalizzare

| Cosa | Dove |
|---|---|
| Colori d'accento | `ACCENTS` in `src/shared/types.ts` |
| Espressioni degli occhi e dimensioni dell'isola | `src/core/island.ts`, tabella `EX` in `src/renderer/island/island.ts` |
| Animazioni del nucleo | `STATES` e `RINGS` in `src/renderer/immersive/immersive.ts` |
| Durata delle transizioni | `ENTER_MS` / `EXIT_MS` in `src/main/main.ts` e le stesse durate in `island.ts` / `immersive.ts` |
| Regole dei permessi | `src/core/permissions.ts` (aggiungi un test in `test/permissions.test.ts`) |
| Istruzioni a Claude e sotto-agenti | `src/main/claude/prompt.ts` |
| Nuovi strumenti per Claude | `src/main/claude/tools.ts` |
| Lingue della voce | `src/renderer/settings/index.html` (lista) e `voiceLanguage` |

## Dati dell'app

Su Windows in `%APPDATA%\Isola Claude\`:
- `impostazioni.json`
- `chiave-api.bin`, `token-github.bin` (cifrati)
- `registro\azioni.jsonl`
