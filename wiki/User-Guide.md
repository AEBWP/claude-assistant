# User guide

*[Versione italiana](Guida-utente)*

> The app interface is in Italian. Button names are given in Italian with the English meaning in brackets.

## Installation

1. Download `Isola-Claude-Setup-<version>.exe` from the [latest release](https://github.com/AEBWP/claude-assistant/releases/latest).
2. The installer is not code-signed, so Windows SmartScreen shows a warning: *More info → Run anyway*. You can compare the hash with the release's `SHA256SUMS.txt`:
   ```powershell
   Get-FileHash .\Isola-Claude-Setup-<version>.exe -Algorithm SHA256
   ```
3. On first launch the **Settings** (*Impostazioni*) window opens.

## Signing in to Claude

The app runs Claude Code (bundled with the installer) and uses, in this order:

- the **API key** saved in Settings, if any (encrypted by the operating system);
- otherwise the **Claude Code login** already present on the PC;
- the **global Claude Code settings** (`~/.claude/settings.json`, plus project and local settings), like the CLI does: `env` variables, `apiKeyHelper`, plugins. Work setups with a company key work this way with no extra configuration;
- the variables of the **VS Code** Claude Code extension (`claudeCode.environmentVariables` in the `settings.json` of VS Code, VS Code Insiders or Cursor), only for variables not already set.

If you have never signed in: *Impostazioni → Accedi con Claude Code…* (Sign in with Claude Code) opens a console where you type `/login`.

### Work initiative

If a work plugin provides the `/iniziativa` command, at the start of every conversation the app sends it with the value of *Settings → Iniziativa di lavoro* (default `nessuna` = none; empty = don't send it). This turn is hidden. If the plugin asks you to choose, Claude asks with buttons in the island ("Nessuna iniziativa" first, plus "Scrivo io" to type your own answer).

## Standard mode: the island

A small black notch at the top centre of the screen, with two eyes that follow the cursor and change expression. It only grows when it has something to say.

| State | Looks like |
|---|---|
| Idle | Just the eyes. After 30 seconds it falls asleep ("z"). |
| Thinking | A glow runs along the edge. |
| Working | The current action and a progress bar. |
| Asking | Amber border with buttons (Allow / Deny / Always allow, or suggested answers). |
| Done | Happy eyes and a preview of the answer, with Open / Immersive mode. |

![Typing](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/isola-scrittura.png)

**Controls**

- **Click** the island: opens the box to type to Claude. **Enter** sends, **Shift+Enter** adds a new line, **Esc** closes.
- Hovering the island keeps it still: a wide, slow wave starts where the mouse enters, runs along the corners and the bottom edge, and fades until it stops. The typing box opens with a smooth animation and grows taller as you type. If it is empty, it closes by itself only when you click outside the island.
- **🎤** (top left of the box): starts dictation. Dictated text is added to what you typed; you can fix it with the keyboard (dictation pauses) and resume.
- **➤** (bottom right of the box) or **Enter**: send.
- **Double-click** the island: immersive mode.
- **Ctrl+Space** (from any program): dictate / send.
- **Ctrl+Alt+I**: enter or leave immersive mode.

The red dot means the microphone is recording.

## Immersive mode

Other windows are minimised and an animated core appears over the desktop. Claude suggests it when it has something to show you, but always asks first.

![Immersive mode](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva.png)

- **Core**: click (or Space) to talk or type. The arcs show the **context** used and the nearest **usage limit**, with time to reset (amber above 80%, red above 95%).
- **🎤 Voce attiva / ⌨ Solo scrittura** (voice on / typing only, bottom right): turns speech recognition on or off. On by default; the choice is saved.
- **Progress**: when the request is split into steps (or parallel threads), a glowing ring around the core has one segment per step: solid = done, pulsing = in progress, dotted = to do, with a count (e.g. 2/5). The animation slowly changes over time.
- **Concept graph**: every request becomes a node; its steps and threads grow under it, and Claude adds the concepts of the content. Click a node to highlight its branch.
- **Parallel threads**: each sub-agent is a satellite with name, model and current tool. Click it for the log, touched files and a Stop button.
- **Questions and permissions**: shown below the core, always above the Windows taskbar.
- **Esc** leaves: first it cancels dictation or shrinks the enlarged card. Windows are restored.

### Answers

Either a card or a short message, never both:
- simple answer → a temporary message below the core (e.g. "Fatto!" = done);
- information to read → a card, with no text below the core.

### Cards (documents)

![Cards](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva-hover.png)

- Cards are stacked slightly offset. **On mouse hover** the current card grows and the others spread to the sides; hovering another card brings it to the front.
- **⤢** or double-click the header: **full screen**. Hover switching is disabled there and the chat with Claude stays below the document.
- **✕** closes a card; at the bottom there are **Ventaglio / Pila** (fan / stack), **Nascondi documenti** (hide) and **Chiudi tutti** (close all).
- **Interactive cards**: when Claude asks you something about a document (approve a draft, pick an option), the card shows quick-reply buttons (e.g. Approvo / Rifiuta = approve / reject) and a chat box. Closing the card counts as no answer.

![Full screen](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva-schermo-intero.png)

## Voice

Transcription runs **locally** (Whisper). The model (about 80 MB, or 250 MB for "Small") is downloaded once from huggingface.co; after that audio never leaves the PC. If the graphics card supports it **WebGPU** is used, much faster than the CPU; otherwise several CPU cores.

## Updates

*Settings → Aggiornamenti → Aggiorna* (Update): checks the latest release, downloads the installer, verifies its SHA-256 hash, installs it silently and reopens the app. The repository is public, so nothing else is needed. The GitHub token field is only for the case the repository becomes private again.

## Tray icon

Menu with Immersive mode, New conversation, Stop, Settings, Action log and **Exit**.

## App data

In `%APPDATA%\Isola Claude\`:
- `impostazioni.json` (settings)
- `chiave-api.bin` and `token-github.bin` (encrypted)
- `registro\azioni.jsonl` (action log)
