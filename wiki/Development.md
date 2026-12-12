# Development

*[Versione italiana](Sviluppo)*

## Requirements

- Node.js 22
- Windows 10/11 to try everything (the app also starts on Linux, but without desktop integration)

## Commands

```bash
npm ci
```

```bash
npm run dev          # build and start the app
```

```bash
npm run lint && npm run typecheck && npm test
```

```bash
npm run dist:win     # NSIS installer in release/ (run on Windows)
```

`npm run test:visual` needs `npm run build` first, then takes screenshots of the UIs with fake data and saves them in `docs/img/`. It needs Playwright installed system-wide (`npm i -g playwright` and `npx playwright install chromium`) and fails if pages log errors.

## Build

`scripts/build.mjs`:
1. builds the main process and preload with esbuild (CommonJS; Agent SDK, koffi and zod stay in `node_modules`);
2. builds the three UIs with Vite (`dist/renderer`);
3. copies the ONNX Runtime files (voice), `mermaid.min.js` (artifacts) and the icon.

electron-builder packages `dist/` and the dependencies; the Claude Code binary (`@anthropic-ai/claude-agent-sdk-win32-x64`) and koffi are extracted from the asar archive because they must be executable.

## Tests

- `test/*.test.ts`: pure logic in `src/core` (permissions, limits, transcription, threads, expressions, graph, artifacts, work environment, updates).
- The visual check verifies that the UIs load without errors and produces the images used in the README and the wiki.
- **Self-test**: with `ISOLA_SELFTEST=<file.json>` the app starts, checks the native Windows integration, the Claude Code binary, encryption and a full enter/exit of immersive mode, writes the report and exits. CI runs it on the packaged app on Windows.
- The rest of the Windows side (island position, immersive window level) and sign-in must be tested by hand: see [Decisions](Decisions).

## CI and releases

- `.github/workflows/ci.yml`: on every push lint, types, tests and build on Ubuntu, then the installer on Windows (downloadable as the "Isola-Claude-Setup" artifact).
- `.github/workflows/release.yml`: on every `v*` tag, and on every push to `main` when the `package.json` version has no release yet, builds the installer on Windows, runs the self-test and publishes the release with the installer and `SHA256SUMS.txt` (the tag is created with the release). Notes come from `docs/rilasci/<tag>.md`; tags with a hyphen (e.g. `v0.2.0-beta.1`) become pre-releases.

For a new version:

```bash
npm version 0.2.0 --no-git-tag-version
```

```bash
git commit -am "Version 0.2.0" && git push
```

Pushing to `main` is enough: the workflow creates the `v0.2.0` release. Users install it with *Settings → Aggiorna* (Update).

## Customising

| What | Where |
|---|---|
| Accent colours | `ACCENTS` in `src/shared/types.ts` |
| Eye expressions and island sizes | `src/core/island.ts`, `EX` table in `src/renderer/island/island.ts` |
| Core animations | `STATES` and `RINGS` in `src/renderer/immersive/immersive.ts` |
| Transition durations | `ENTER_MS` / `EXIT_MS` in `src/main/main.ts` and the same values in `island.ts` / `immersive.ts` |
| Permission rules | `src/core/permissions.ts` (add a test in `test/permissions.test.ts`) |
| Instructions for Claude and sub-agents | `src/main/claude/prompt.ts` |
| New tools for Claude | `src/main/claude/tools.ts` |
| Voice languages | `src/renderer/settings/index.html` (list) and `voiceLanguage` |

## App data

On Windows in `%APPDATA%\Isola Claude\`:
- `impostazioni.json`
- `chiave-api.bin`, `token-github.bin` (encrypted)
- `registro\azioni.jsonl`
