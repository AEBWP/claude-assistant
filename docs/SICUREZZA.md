# Sicurezza

Isola Claude dà a Claude un accesso ampio al PC: per questo i controlli sono stati messi al centro del progetto. Questo documento spiega cosa fa l'app e cosa non fa.

## Cosa non fa

- **Nessuna telemetria**: l'app non invia statistiche, errori o dati d'uso a nessuno.
- Le uniche connessioni sono: Claude (tramite Claude Code, con il tuo login o la tua chiave), huggingface.co per scaricare una volta il modello vocale, e i siti che Claude visita su tua richiesta (WebSearch/WebFetch).
- L'audio del microfono non lascia il PC: la trascrizione è locale.
- Non carica il tuo `CLAUDE.md` né le impostazioni personali di Claude Code (`settingSources: []`).

## Permessi di Claude

Tre livelli, scelti nelle Impostazioni:

| Livello | Automatico | Chiede |
|---|---|---|
| Chiedi sempre | Solo la lista dei compiti e l'avvio dei sotto-agenti | Tutto il resto |
| Auto per lettura e file | Leggere, cercare, cercare sul web, modificare e creare file | Comandi (Bash/PowerShell) e tutto il resto |
| Pieno accesso | Tutto | Solo le azioni pericolose |

### Azioni che chiedono sempre

A ogni livello, `src/core/permissions.ts` riconosce e fa confermare:
- cancellazioni ricorsive, forzate o con caratteri jolly (`rm -rf`, `rmdir /s`, `del /s`, `Remove-Item -Recurse`…);
- formattazione e gestione dei dischi (`format`, `diskpart`, `Format-Volume`…);
- modifiche al registro di Windows, all'avvio del sistema (`bcdedit`), a firewall, antivirus e criteri di esecuzione;
- spegnimento e riavvio;
- invio di dati o file verso l'esterno (`curl -T/-F/-d`, `Invoke-WebRequest -Method Post`, `scp`, `ftp`…), `git push`, pubblicazione di pacchetti e release;
- modifica dei permessi dei file, attività pianificate, cancellazione dei backup;
- scrittura in `C:\Windows`, `C:\Program Files`, `C:\ProgramData`.

Per queste azioni il pulsante "Consenti sempre" **non** viene offerto. "Consenti sempre" per le altre vale solo fino alla chiusura della conversazione.

Le regole sono espressioni regolari: riducono il rischio, ma non sono una garanzia assoluta. Un comando molto offuscato potrebbe non essere riconosciuto: con "Pieno accesso" tienilo presente.

### Registro delle azioni

Ogni strumento usato e ogni decisione (consentito, chiesto, negato, bloccato) viene scritto in `%APPDATA%\Isola Claude\registro\azioni.jsonl` (ruota a 5 MB). Si apre dal menu dell'icona o dalle Impostazioni.

## Chiave API

- Viene cifrata con `safeStorage` di Electron (DPAPI su Windows, legata al tuo utente) e salvata in `chiave-api.bin`.
- Se la cifratura del sistema non è disponibile, l'app **rifiuta** di salvarla invece di scriverla in chiaro.
- Non viene mai mostrata, registrata nei log o inviata alle interfacce: passa solo al processo di Claude Code come variabile d'ambiente.

## Isolamento delle interfacce

- Tutte le finestre: `contextIsolation`, `sandbox`, `nodeIntegration` disattivato, DevTools solo in sviluppo.
- Il preload espone `window.isola` con una **lista chiusa** di canali; qualsiasi altro nome viene rifiutato.
- Il processo principale accetta richieste solo da frame con origine `app://isola`.
- Ogni pagina ha una **Content Security Policy** restrittiva (niente script esterni o inline).
- La navigazione fuori da `app://isola` è bloccata; `window.open` è negato e i link `https` si aprono nel browser predefinito.
- Il microfono è concesso solo alle pagine dell'app, solo audio.
- Il protocollo `app://` controlla i percorsi per impedire l'uscita dalla cartella dell'app.

## Artefatti

I documenti che Claude ti mostra possono contenere HTML e script. Per questo:
- vengono serviti da un protocollo separato, `isola-artefatto://`, con CSP `default-src 'none'` e `connect-src 'none'`: **nessun accesso alla rete**;
- sono mostrati in iframe `sandbox="allow-scripts"` **senza** `allow-same-origin`: non possono leggere l'app, i cookie o lo storage;
- dimensione massima 15 MB, al massimo 12 schede.

## Installer

L'installer non è firmato con un certificato di firma del codice, quindi SmartScreen mostra un avviso. Ogni release include `SHA256SUMS.txt`: puoi verificare con

```powershell
Get-FileHash .\Isola-Claude-Setup-0.1.0.exe -Algorithm SHA256
```

Il pacchetto viene costruito dalle GitHub Actions a partire da questo repository: puoi controllare i log del workflow "Release".
