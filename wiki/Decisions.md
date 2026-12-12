# Decisions

*[Versione italiana](Decisioni)*

The app was built following the prototype and the rules agreed together. Where there was a doubt, the option that seemed best was chosen: they are all listed here so they can be changed.

## Already verified on Windows

CI builds the installer on Windows and starts the packaged app in self-test mode (`ISOLA_SELFTEST`). On a GitHub Windows Server 2025 machine these work:
- loading the native integration (koffi + user32/dwmapi);
- the Claude Code binary bundled with the installer (answers `--version`);
- API key encryption (DPAPI available);
- entering immersive mode: open windows are minimised, the immersive window covers the whole monitor, sits just above the desktop and is drawn; on exit it hides and the windows come back.

## To try first on Windows

1. **Sign-in**: with Claude Code already signed in, or a work setup in `~/.claude/settings.json`, the app should work right away. Otherwise *Settings → Accedi con Claude Code…* opens a console with the bundled binary.
2. **Island**: top-centre position, click-through outside the island, always on top even above the taskbar and full-screen programs.
3. **Voice**: first use downloads the model (about 80 MB, with a progress percentage). Try 🎤, Ctrl+Space, keyboard corrections and Enter.
4. **Immersive mode**: windows must minimise and come back; the core must stay *below* windows opened afterwards; Esc leaves.
5. **Permissions**: with "Auto for reading and files" ask for a command (e.g. "list the processes"): the request must appear.
6. **Parallel threads**: ask for multi-pronged research ("compare three laptops, one per thread") and enter immersive mode.
7. **Update**: *Settings → Aggiorna* must install the new version and reopen the app.

## Decisions taken

### Immersive mode
- **Level**: by default an interactive window kept just above the bottom-most window (above the desktop, below everything else). It covers desktop icons while active. The "desktop background" alternative is visual only.
- **Blur**: only a dark veil, no real Windows blur (acrylic on transparent windows is unreliable).
- **Entry only with confirmation**: when Claude wants immersive mode it asks (Enter / Not now, 20 seconds).
- **Minimised windows**: all visible ones on the monitor, restored in reverse order.
- **Documents in standard mode**: the island announces them (Open / Later, 15 seconds) instead of taking over the screen.
- **Voice on by default** in immersive mode, with a button to switch to typing only.
- **Answers**: either a card or a short message, never both.

### Island
- **Typing by default** (since 0.1.3): a click opens the text box; dictation starts with 🎤.
- After 30 seconds of inactivity the eyes fall asleep until the mouse comes near or something happens.
- Info boxes (answer ready, done) close after 8 seconds; permissions and questions stay until you answer.

### Claude
- **One continuous conversation** until "New conversation" from the tray menu. Changing working folder, model or initiative starts a new one.
- **Claude Code settings loaded like the CLI** (since 0.1.1): needed for work setups (company key, plugins, `/iniziativa`). The app's dangerous-action rules apply anyway.
- **"Always allow"** only lasts for the current conversation and is never offered for dangerous actions.
- **Questions**: `AskUserQuestion` is disabled and replaced by `chiedi_utente` (buttons in the island) and by interactive cards for questions about a document.
- **Sub-agents**: `ricerca` (Sonnet), `esecutore` (Haiku), `esperto` (Opus). Claude decides when to use them.
- **Usage limits**: with a subscription the real data is used (5 hours and weekly, the higher one is shown); otherwise limit warnings marked "≈". With an API key the arc shows "n/d".

### Voice
- Local Whisper, `base` model by default (`small` is more accurate but heavier). WebGPU when available, otherwise CPU.
- If the network blocks huggingface.co, the voice shows "Riconoscimento vocale non disponibile · scrivi il testo" (speech recognition unavailable, type instead).

### Other
- Settings open by themselves on first launch; start with Windows is off by default.
- Interface and instructions to Claude in Italian.
- Per-user NSIS installer (no admin needed) with folder choice; updates from the *Aggiorna* button with SHA-256 check.

## Known limits

- Single monitor: island and immersive mode use the primary monitor.
- Desktop icons are covered while immersive mode is active.
- Dangerous-action rules are regular expressions: heavily obfuscated commands could slip through (see [Security](Security)).
- macOS and Linux: the app starts, but without window minimising or the desktop level.

## Ideas for later

- Choosing the monitor for immersive mode.
- Wake word ("Hey Claude").
- Conversation history.
- Code-signed installer.
- Exact "no initiative" value for the work plugin: to be confirmed.
