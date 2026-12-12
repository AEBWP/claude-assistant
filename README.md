# Isola Claude

Una *dynamic island* per Windows 11 che fa da interfaccia a Claude, con pieno accesso al PC tramite Claude Code e una **modalità immersiva** per lavorare insieme su documenti, ricerche e lavori in parallelo.

Nessuna telemetria. Il codice è tutto qui, quindi si può controllare e modificare.

![Isola: lavoro in corso](docs/img/isola-lavoro.png)

## Le due modalità

### Modalità standard: l'isola
Una piccola "tacca" nera attaccata al bordo superiore dello schermo, in stile Apple. Ha due occhi che seguono il cursore, sbattono le palpebre e cambiano espressione in base a quello che succede. Quando non serve resta piccola; si allarga solo quando ha qualcosa da dire.

| Stato | Come appare |
|---|---|
| Attesa | Solo gli occhi. Dopo 30 secondi di inattività si addormenta ("z"). |
| Pensa | Un bagliore gira lungo il bordo. |
| Lavora | Una riga con l'azione in corso e la barra di avanzamento (o un'animazione se l'avanzamento non è noto). |
| Ascolta | Si allarga: forme d'onda ai lati degli occhi, timer e testo dettato **modificabile**. |
| Chiede | Bordo ambra, con i pulsanti Consenti / Nega / Consenti sempre, oppure le risposte proposte. |
| Ha finito | Occhi felici e un'anteprima della risposta, con Apri / Modalità immersiva. Si chiude da sola dopo 8 secondi. |

![Permesso richiesto](docs/img/isola-permesso.png)
![Dettatura](docs/img/isola-dettatura.png)

**Comandi:**
- **Clic** sull'isola: si apre la casella per scrivere a Claude. **Invio** invia. Il pulsante 🎤 accende la dettatura (il testo dettato si aggiunge a quello scritto).
- **Doppio clic**: modalità immersiva.
- **Ctrl+Spazio** (da qualsiasi programma): detta / invia.
- **Ctrl+Alt+I**: entra o esci dalla modalità immersiva.
- Durante la dettatura puoi correggere il testo con la tastiera: la dettatura si mette in pausa e riprende dal cursore quando clicchi sugli occhi. **Invio** invia, **Maiusc+Invio** va a capo, **Esc** annulla.

### Modalità immersiva
Su richiesta tua o proposta da Claude (te lo chiede sempre prima), le altre finestre vengono ridotte a icona e sullo sfondo compare un nucleo animato. Gli occhi dell'isola scendono e diventano il nucleo.

![Modalità immersiva](docs/img/immersiva.png)

- **Nucleo**: clic (o Spazio) per parlare. Due archi mostrano il **contesto** usato (dall'alto, in senso orario) e il **limite d'uso** più vicino tra quello di 5 ore e quello settimanale, con il tempo al reset (dal basso, in senso antiorario; ambra oltre l'80%, rosso oltre il 95%).
- **Grafo dei concetti**: cresce mentre Claude lavora, lontano dal nucleo. Clic su un nodo per evidenziarne il ramo.
- **Thread paralleli**: ogni sotto-agente è un satellite con nome, modello e strumento in uso. Le sue richieste escono come fumetti dal satellite. Clic per vedere registro, file toccati e il pulsante Ferma.
- **Documenti**: quando Claude ti mostra qualcosa compaiono schede sovrapposte e leggermente sfalsate, da vedere a pila o a ventaglio. Doppio clic sull'intestazione per lo schermo intero.
- **Esc** esce (prima annulla la dettatura o riduce la scheda ingrandita). Le finestre vengono ripristinate.

![Documenti](docs/img/immersiva-documenti.png)

Così appare su un vero Windows (foto scattata dall'autodiagnosi nella CI, con effetti ridotti):

![Modalità immersiva su Windows](docs/img/windows-immersiva.jpg)

## Installazione

1. Scarica `Isola-Claude-Setup-<versione>.exe` dalla pagina [Releases](https://github.com/AEBWP/claude-assistant/releases).
2. L'installer non è firmato digitalmente, quindi Windows SmartScreen mostrerà un avviso: *Ulteriori informazioni → Esegui comunque*. Puoi confrontare l'impronta SHA-256 con il file `SHA256SUMS.txt` della release.
3. Al primo avvio si aprono le **Impostazioni**:
   - **Accesso**: se sul PC hai già fatto il login a Claude Code, non serve altro. L'app legge anche le impostazioni globali di Claude Code (`~/.claude/settings.json`, quindi `env`, `apiKeyHelper` e plugin) e le variabili del plugin di VS Code (`claudeCode.environmentVariables`), come le installazioni di lavoro con una chiave aziendale. Altrimenti usa *Accedi con Claude Code…* (si apre una console per il login con il tuo abbonamento) oppure incolla una chiave API.
   - **Permessi**: scegli il livello (vedi sotto) e la cartella di lavoro.
4. Il modello di riconoscimento vocale (circa 80 MB) si scarica al primo utilizzo della voce; poi tutto resta sul PC. Se la scheda video lo permette la trascrizione usa WebGPU, molto più veloce della CPU.

**Aggiornamenti**: in *Impostazioni → Aggiornamenti* il pulsante **Aggiorna** scarica l'ultima release, ne verifica l'impronta SHA-256, la installa in silenzio e riapre l'app. Finché il repository è privato serve un token GitHub in sola lettura (fine-grained, "Contents: Read-only") salvato lì, oppure il GitHub CLI con l'accesso fatto.

L'icona nell'area di notifica ha il menu con Modalità immersiva, Nuova conversazione, Interrompi, Impostazioni, Registro azioni ed **Esci**.

## Permessi e sicurezza

| Livello | Cosa fa da solo |
|---|---|
| Chiedi sempre | Niente: chiede prima di leggere, scrivere o eseguire. |
| Auto per lettura e file *(predefinito)* | Legge, cerca e modifica file; chiede per comandi e programmi. |
| Pieno accesso | Tutto, tranne le azioni pericolose. |

A **qualsiasi livello** le azioni pericolose chiedono conferma: cancellazioni ricorsive o con caratteri jolly, formattazioni, registro di Windows, spegnimento, invio di file o dati verso l'esterno, `git push`, scrittura nelle cartelle di sistema e altre. Ogni decisione è scritta nel registro delle azioni (`%APPDATA%\Isola Claude\registro\azioni.jsonl`).

Dettagli: [docs/SICUREZZA.md](docs/SICUREZZA.md).

## Documentazione

- [Architettura](docs/ARCHITETTURA.md): come è fatta l'app.
- [Sicurezza](docs/SICUREZZA.md): permessi, isolamento, dati.
- [Sviluppo](docs/SVILUPPO.md): compilare, provare, rilasciare, personalizzare.
- [Decisioni e dubbi](docs/DECISIONI-E-DUBBI.md): scelte fatte in autonomia e cosa va verificato su Windows.
- [Prototipo](prototype/index.html): il prototipo visivo da cui è nata l'app.
