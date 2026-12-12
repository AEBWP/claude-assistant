# Decisioni

*[English version](Decisions)*

L'app è stata costruita in autonomia seguendo il prototipo e le regole decise insieme. Quando c'era un dubbio ho scelto la soluzione che mi sembrava migliore: qui sotto le trovi tutte, così puoi cambiarle.

## Cosa è già stato verificato su Windows

La CI costruisce l'installer su Windows e avvia l'app impacchettata in modalità autodiagnosi (`ISOLA_SELFTEST`). Su una macchina Windows Server 2025 di GitHub risultano funzionanti:
- caricamento dell'integrazione nativa (koffi + user32/dwmapi);
- binario di Claude Code incluso nell'installer (risponde a `--version`);
- cifratura della chiave API (DPAPI disponibile);
- entrata nella modalità immersiva: le finestre aperte vengono ridotte a icona, la finestra immersiva copre tutto il monitor, sta subito sopra il desktop ed è disegnata; all'uscita si nasconde e le finestre tornano.

Durante queste prove sono emersi e sono stati corretti tre problemi che su Linux non si vedevano: la finestra immersiva finiva sotto il desktop, veniva spostata fuori dallo schermo dalla gestione dell'ordine Z, e Chromium poteva smettere di disegnarla perché la riteneva coperta.

## Da provare per prime su Windows

Queste parti non si potevano provare nell'ambiente di sviluppo (Linux, senza un tuo account Claude e con la rete limitata):

1. **Login**: se sul PC hai già Claude Code con il login fatto, l'app dovrebbe funzionare subito. Altrimenti *Impostazioni → Accedi con Claude Code…* apre una console con il binario incluso: completa il login lì e poi scrivi o detta un prompt.
2. **Isola**: posizione in alto al centro, click-through fuori dall'isola, sempre in primo piano anche sopra la barra delle applicazioni e i programmi a schermo intero.
3. **Voce**: il primo uso scarica il modello (circa 80 MB, la barra mostra la percentuale). Prova Ctrl+Spazio, la correzione con la tastiera e Invio.
4. **Modalità immersiva**: le finestre devono ridursi a icona e poi tornare; il nucleo deve restare *sotto* le finestre che apri dopo; Esc per uscire.
5. **Permessi**: con "Auto per lettura e file" chiedi un comando (ad esempio "elenca i processi"): deve comparire la richiesta nell'isola.
6. **Thread paralleli**: chiedi una ricerca su più fronti ("confronta tre portatili, uno per thread") ed entra in immersiva.
7. **Installer**: SmartScreen avviserà perché non è firmato.

## Decisioni prese

### Modalità immersiva
- **Livello**: di default una finestra interattiva tenuta subito sopra la finestra più in fondo (sopra il desktop, sotto tutto il resto). Copre le icone del desktop finché è attiva. L'alternativa "Sfondo del desktop" (dietro le icone, dentro `WorkerW`) è disponibile nelle impostazioni ma è solo visiva: non si può cliccare il nucleo.
- **Sfocatura**: solo un velo scuro, senza la sfocatura reale di Windows (l'effetto acrilico su finestre trasparenti è poco affidabile).
- **Ingresso solo con conferma**: quando Claude vuole entrare in immersiva lo chiede (Entra / Non ora, 20 secondi) invece di farlo da solo.
- **Finestre ridotte a icona**: tutte quelle visibili sul monitor, poi ripristinate in ordine inverso. Le finestre aperte durante l'immersiva restano.
- **Documenti in modalità standard**: se Claude mostra un documento mentre sei in modalità standard, l'isola lo annuncia (Apri / Dopo, 15 secondi) invece di aprire tutto lo schermo.

### Claude
- **Una conversazione continua** finché non scegli "Nuova conversazione" dal menu dell'icona. Cambiare cartella di lavoro, modello o iniziativa ne avvia una nuova.
- **Impostazioni di Claude Code caricate come nella CLI** (dalla 0.1.1): servono per le installazioni di lavoro (chiave aziendale, plugin, `/iniziativa`). Le regole sulle azioni pericolose dell'app valgono comunque.
- **Risposte**: o una scheda o un messaggio breve, mai entrambi.
- **"Consenti sempre"** vale solo per la conversazione in corso e non viene mai offerto per le azioni pericolose.
- **Domande**: lo strumento `AskUserQuestion` è disattivato e sostituito da `chiedi_utente`, che mostra le risposte come pulsanti nell'isola.
- **Sotto-agenti**: `ricerca` (Sonnet), `esecutore` (Haiku), `esperto` (Opus). Claude decide quando usarli.
- **Pausa dei thread**: l'Agent SDK permette di fermare un thread ma non di metterlo in pausa, quindi il pannello offre solo **Ferma** e **Apri a schermo intero**.
- **Collegamento richiesta ↔ thread**: le richieste di permesso vengono associate al thread che le ha fatte quando l'SDK lo indica; altrimenti compaiono al centro sotto il nucleo.
- **Limiti d'uso**: con l'abbonamento si usano i dati reali (5 ore e settimanale, si mostra il più alto). Se non sono disponibili si usano gli avvisi di limite che arrivano durante il lavoro, segnati con "≈". Con una chiave API non ci sono limiti d'abbonamento: l'arco mostra "n/d".
- **Nessun costo in euro/dollari**, come richiesto.

### Isola
- **Scrittura di default** (dalla 0.1.3): il clic apre la casella; la dettatura si accende con 🎤. In modalità immersiva la voce è attiva di default ma si può spegnere.
- Sotto i 30 secondi di inattività gli occhi restano svegli; poi dormono finché non muovi il mouse vicino o succede qualcosa.
- I riquadri informativi (risposta pronta, completato) si chiudono dopo 8 secondi; permessi e domande restano finché non rispondi.
- **Esc** nell'isola funziona solo quando l'isola ha il focus (per esempio dopo un clic). La scorciatoia globale non ruba il focus al programma che stai usando.

### Voce
- Whisper in locale, modello `base` di default (`small` più preciso ma più pesante, nelle impostazioni). WebGPU quando c'è, altrimenti CPU.
- Ogni finestra (isola e immersiva) carica il proprio modello quando serve: la prima volta in immersiva c'è un breve caricamento in più.
- Il modello si scarica da huggingface.co: se la rete aziendale lo blocca, la voce mostra "Riconoscimento vocale non disponibile · scrivi il testo" e si può scrivere a mano nella stessa casella.

### Altro
- **Impostazioni al primo avvio**: si aprono da sole la prima volta.
- **Avvio con Windows**: disattivato di default.
- **Lingua**: interfaccia e istruzioni a Claude in italiano.
- **Installer**: NSIS per utente (non serve essere amministratore), con scelta della cartella.
- **Aggiornamenti**: dal pulsante *Aggiorna* nelle Impostazioni, con verifica dell'impronta SHA-256.

## Limiti noti

- Un solo monitor: isola e immersiva usano il monitor principale.
- Mentre l'immersiva è attiva le icone del desktop sono coperte.
- Le regole sulle azioni pericolose sono espressioni regolari: comandi molto offuscati potrebbero sfuggire (vedi [Sicurezza](Sicurezza)).
- macOS e Linux: l'app parte, ma senza riduzione delle finestre né livello desktop.

## Idee per dopo

- Scelta del monitor per l'immersiva.
- Dettatura con parola di attivazione ("Ehi Claude").
- Cronologia delle conversazioni.
- Firma digitale dell'installer.
- Valore esatto di "nessuna iniziativa" per il plugin di lavoro: da confermare.
