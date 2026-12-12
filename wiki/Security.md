# Security

*[Versione italiana](Sicurezza)*

Isola Claude gives Claude broad access to the PC, so safety controls are central to the project. This page explains what the app does and does not do.

## What it does not do

- **No telemetry**: the app sends no statistics, errors or usage data to anyone.
- The only connections are: Claude (through Claude Code, with your login or key), huggingface.co to download the speech model once, api.github.com when you press *Aggiorna* (Update), and the sites Claude visits at your request (WebSearch/WebFetch).
- Microphone audio never leaves the PC: transcription is local.
- It loads Claude Code settings like the CLI (`settingSources: ['user', 'project', 'local']`): `env`, `apiKeyHelper`, plugins and permission rules from `~/.claude/settings.json` apply here too. The app's own rules (below) stay active anyway through the `PreToolUse` hook. Organisation-managed settings always apply.

## Claude's permissions

Three levels, chosen in Settings:

| Level | Automatic | Asks |
|---|---|---|
| Always ask (*Chiedi sempre*) | Only the task list and starting sub-agents | Everything else |
| Auto for reading and files (*Auto per lettura e file*, default) | Read, search, web search, edit and create files | Commands (Bash/PowerShell) and everything else |
| Full access (*Pieno accesso*) | Everything | Only dangerous actions |

### Actions that always ask

At every level, `src/core/permissions.ts` detects and asks for confirmation of:
- recursive, forced or wildcard deletions (`rm -rf`, `rmdir /s`, `del /s`, `Remove-Item -Recurse`…);
- disk formatting and management (`format`, `diskpart`, `Format-Volume`…);
- changes to the Windows registry, boot configuration (`bcdedit`), firewall, antivirus and execution policies;
- shutdown and restart;
- sending data or files out (`curl -T/-F/-d`, `Invoke-WebRequest -Method Post`, `scp`, `ftp`…), `git push`, publishing packages and releases;
- file permission changes, scheduled tasks, deleting backups;
- writing to `C:\Windows`, `C:\Program Files`, `C:\ProgramData`.

For these actions the "Always allow" button is **not** offered. "Always allow" for other actions only lasts until the conversation ends.

The rules are regular expressions: they reduce risk but are not an absolute guarantee. A heavily obfuscated command might not be detected; keep that in mind with "Full access".

### Action log

Every tool used and every decision (allowed, asked, denied, blocked) is written to `%APPDATA%\Isola Claude\registro\azioni.jsonl` (rotates at 5 MB). Open it from the tray menu or from Settings.

## API key and GitHub token

- The API key is encrypted with Electron's `safeStorage` (DPAPI on Windows, bound to your user) and saved in `chiave-api.bin`.
- If system encryption is not available, the app **refuses** to save it rather than writing it in clear text.
- It is never shown, logged or sent to the UI: it is only passed to the Claude Code process as an environment variable.
- The optional GitHub token (only needed if the repository is private) is encrypted the same way in `token-github.bin`. It is only sent to api.github.com: the installer download follows the redirect by hand, so the token never reaches the file host.

## UI isolation

- All windows: `contextIsolation`, `sandbox`, `nodeIntegration` off, DevTools only in development.
- The preload exposes `window.isola` with a **closed list** of channels; any other name is rejected.
- The main process only accepts requests from frames with origin `app://isola`.
- Every page has a strict **Content Security Policy** (no external or inline scripts).
- Navigation outside `app://isola` is blocked; `window.open` is denied and `https` links open in the default browser.
- The microphone is granted only to the app's pages, audio only.
- The `app://` protocol checks paths so they cannot leave the app folder.
- The island and Settings are served with COOP/COEP (cross-origin isolation), needed for multi-threaded speech recognition.

## Artifacts (cards)

Documents Claude shows you can contain HTML and scripts. Therefore:
- they are served from a separate protocol, `isola-artefatto://`, with CSP `default-src 'none'` and `connect-src 'none'`: **no network access**;
- they are shown in `sandbox="allow-scripts"` iframes **without** `allow-same-origin`: they cannot read the app, cookies or storage;
- maximum size 15 MB, at most 12 cards;
- interactive cards only send Claude the text or button chosen by the user, outside the iframe.

## Updates

The *Aggiorna* (Update) button downloads `SHA256SUMS.txt` and the installer from the latest release, compares the SHA-256 hash and **aborts** if it does not match. Only then does it start the installer (`/S --updated --force-run`) and close the app.

## Installer

The installer is not signed with a code-signing certificate, so SmartScreen shows a warning. Every release includes `SHA256SUMS.txt`:

```powershell
Get-FileHash .\Isola-Claude-Setup-<version>.exe -Algorithm SHA256
```

The package is built by GitHub Actions from this repository: you can check the logs of the "Release" workflow.
