# Guida utente

*[English version](User-Guide)*

## Installazione

1. Scarica `Isola-Claude-Setup-<versione>.exe` dall'[ultima release](https://github.com/AEBWP/claude-assistant/releases/latest).
2. L'installer non è firmato, quindi Windows SmartScreen mostra un avviso: *Ulteriori informazioni → Esegui comunque*. Puoi confrontare l'impronta con `SHA256SUMS.txt` della release:
   ```powershell
   Get-FileHash .\Isola-Claude-Setup-<versione>.exe -Algorithm SHA256
   ```
3. Al primo avvio si aprono le **Impostazioni**.

## Accesso a Claude

L'app avvia Claude Code (incluso nell'installer) e usa, nell'ordine:

- la **chiave API** salvata nelle Impostazioni, se c'è (cifrata con il sistema operativo);
- altrimenti il **login di Claude Code** già presente sul PC;
- le **impostazioni globali di Claude Code** (`~/.claude/settings.json`, più quelle del progetto e locali), come la CLI: variabili `env`, `apiKeyHelper`, plugin. Le installazioni di lavoro con una chiave aziendale funzionano così senza configurare altro;
- le variabili del plugin Claude Code di **VS Code** (`claudeCode.environmentVariables` nel `settings.json` di VS Code, VS Code Insiders o Cursor), solo per le variabili non già definite.

Se non hai mai fatto l'accesso: *Impostazioni → Accedi con Claude Code…* apre una console in cui scrivere `/login`.

### Iniziativa di lavoro

Se un plugin di lavoro offre il comando `/iniziativa`, all'inizio di ogni conversazione l'app lo invia con il valore di *Impostazioni → Iniziativa di lavoro* (predefinito `nessuna`; vuoto = non inviarlo). Il turno è nascosto. Se il plugin chiede di scegliere, Claude lo chiede con i pulsanti nell'isola ("Nessuna iniziativa" per prima, più "Scrivo io").

## Modalità standard: l'isola

Una piccola "tacca" nera in alto al centro dello schermo, con due occhi che seguono il cursore e cambiano espressione. Si allarga solo quando ha qualcosa da dire.

| Stato | Come appare |
|---|---|
| Attesa | Solo gli occhi. Dopo 30 secondi si addormenta ("z"). |
| Pensa | Un bagliore gira lungo il bordo. |
| Lavora | La riga con l'azione in corso e la barra di avanzamento. |
| Chiede | Bordo ambra con i pulsanti (Consenti / Nega / Consenti sempre, oppure le risposte proposte). |
| Ha finito | Occhi felici e anteprima della risposta, con Apri / Modalità immersiva. |

![Scrittura](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/isola-scrittura.png)

**Comandi**

- **Clic** sull'isola: si apre la casella per scrivere a Claude. **Invio** invia, **Maiusc+Invio** va a capo, **Esc** chiude.
- Passando il mouse l'isola resta ferma: dal punto in cui entra il mouse parte un'onda ampia e lenta che corre lungo gli angoli e il bordo inferiore, e si smorza fino a fermarsi. La casella di scrittura si apre con un'animazione fluida e si allunga man mano che scrivi. Se è vuota si richiude da sola solo quando clicchi fuori dall'isola.
- **🎤** (in alto a sinistra nella casella): accende la dettatura. Il testo dettato si aggiunge a quello già scritto; puoi correggerlo con la tastiera (la dettatura si mette in pausa) e riprendere.
- **➤** (in basso a destra nella casella) o **Invio**: invia.
- **Doppio clic** sull'isola: modalità immersiva.
- **Ctrl+Spazio** (da qualsiasi programma): detta / invia.
- **Ctrl+Alt+I**: entra o esci dalla modalità immersiva.

Il punto rosso indica che il microfono sta registrando.

## Modalità immersiva

Le altre finestre vengono ridotte a icona e sullo sfondo compare un nucleo animato. Claude la propone quando ha qualcosa da mostrarti, ma chiede sempre prima.

![Modalità immersiva](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva.png)

- **Nucleo**: clic (o Spazio) per parlare o scrivere. Gli archi mostrano il **contesto** usato e il **limite d'uso** più vicino, con il tempo al reset (ambra oltre l'80%, rosso oltre il 95%).
- **🎤 Voce attiva / ⌨ Solo scrittura** (in basso a destra): accende o spegne il riconoscimento vocale. Di base è acceso; la scelta resta salvata.
- **Avanzamento**: se la richiesta è divisa in passi (o in thread paralleli), un anello luminoso intorno al nucleo ha un segmento per passo: pieno = fatto, pulsante = in corso, tratteggiato = da fare, con il conteggio (es. 2/5). L'animazione cambia lentamente nel tempo.
- **Grafo dei concetti**: ogni richiesta diventa un nodo; i suoi passi e i thread ci crescono sotto, e Claude aggiunge i concetti del contenuto. Clic su un nodo per evidenziarne il ramo.
- **Thread paralleli**: ogni sotto-agente è un satellite con nome, modello e strumento in uso. Clic per vedere registro, file toccati e il pulsante Ferma.
- **Domande e permessi**: compaiono sotto il nucleo, sempre sopra la barra delle applicazioni.
- **Esc** esce: prima annulla la dettatura o riduce la scheda ingrandita. Le finestre vengono ripristinate.

### Risposte

O una scheda o un messaggio breve, mai entrambi:
- risposta semplice → messaggio temporaneo sotto il nucleo (es. "Fatto!");
- informazioni da leggere → una scheda, senza testo sotto il nucleo.

### Schede (documenti)

![Schede](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva-hover.png)

- Le schede si impilano leggermente sfalsate. **Al passaggio del mouse** la scheda corrente si ingrandisce e le altre si aprono ai lati; passando su un'altra scheda diventa quella in primo piano.
- **⤢** o doppio clic sull'intestazione: **schermo intero**. In questo stato il passaggio tra schede al passaggio del mouse è disattivato e la chat con Claude resta sotto il documento.
- **✕** chiude la scheda; in basso ci sono **Ventaglio / Pila**, **Nascondi documenti** e **Chiudi tutti**.
- **Schede interattive**: quando Claude ti chiede qualcosa su un documento (approvare una bozza, scegliere), la scheda mostra i pulsanti di scelta rapida (es. Approvo / Rifiuta) e una chat per rispondere a parole. Chiudere la scheda vale come nessuna risposta.

![Schermo intero](https://raw.githubusercontent.com/AEBWP/claude-assistant/main/docs/img/immersiva-schermo-intero.png)

## Voce

La trascrizione è **locale** (Whisper). Il modello (circa 80 MB, o 250 MB per "Small") si scarica al primo uso da huggingface.co, poi l'audio non lascia il PC. Se la scheda video lo permette si usa **WebGPU**, molto più veloce della CPU; altrimenti più core della CPU.

## Aggiornamenti

*Impostazioni → Aggiornamenti → Aggiorna*: controlla l'ultima release, scarica l'installer, ne verifica l'impronta SHA-256, lo installa in silenzio e riapre l'app. Il repository è pubblico, quindi non serve altro. Il campo del token GitHub serve solo se un giorno il repository tornasse privato.

## Icona nell'area di notifica

Menu con Modalità immersiva, Nuova conversazione, Interrompi, Impostazioni, Registro azioni ed **Esci**.

## Dati dell'app

In `%APPDATA%\Isola Claude\`:
- `impostazioni.json`
- `chiave-api.bin` e `token-github.bin` (cifrati)
- `registro\azioni.jsonl` (registro delle azioni)
