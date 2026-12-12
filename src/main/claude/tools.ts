// Strumenti MCP interni con cui Claude comanda l'interfaccia.
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import type * as Sdk from '@anthropic-ai/claude-agent-sdk';
import { extOf, IMAGE_MIME, kindFromContent, kindFromPath, MAX_ARTIFACT_BYTES, normalizeKind } from '../../core/artifacts';
import { conceptsToPatch } from '../../core/graph';
import { CLOSED_ANSWER, type AppStore } from '../store';
import type { PermissionBroker } from '../permissionBroker';
import type { Artifact } from '../../shared/types';

export interface ToolDeps {
  store: AppStore;
  broker: PermissionBroker;
  cwd: () => string;
  /** Propone la modalità immersiva all'utente; risolve true se accetta. */
  proposeImmersive: (reason: string) => Promise<boolean>;
  /** Avvisa che c'è un artefatto da vedere (in modalità standard). */
  notifyArtifact: (a: Artifact) => void;
  /** Thread a cui appartiene una chiamata, se noto. */
  threadOf: (extra: unknown) => { id: string; name: string; hue: number } | null;
  /** true durante il turno nascosto di preparazione (es. /iniziativa): niente schede. */
  setupTurn?: () => boolean;
  /** Avvisa l'utente con un messaggio breve nell'isola. */
  toast?: (text: string) => void;
}

const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

export const SERVER_NAME = 'isola';
const WRITE_OWN = 'Scrivo io';

export function createIsolaServer(sdk: typeof Sdk, d: ToolDeps) {
  const mostra = sdk.tool(
    'mostra_artefatto',
    'Mostra all\'utente un artefatto come scheda: documento markdown, pagina HTML, immagine, diagramma mermaid o testo. Indica "percorso" per un file del disco oppure "contenuto" per un testo generato. Se l\'utente è in modalità standard riceve un avviso nell\'isola.',
    {
      titolo: z.string().min(1).max(120).describe('Titolo breve della scheda'),
      percorso: z.string().max(1024).optional().describe('Percorso di un file da mostrare'),
      contenuto: z.string().max(2_000_000).optional().describe('Contenuto da mostrare se non c\'è un file'),
      tipo: z.enum(['markdown', 'html', 'mermaid', 'immagine', 'testo']).optional().describe('Tipo del contenuto; se manca viene dedotto'),
      attendi_risposta: z.boolean().optional().describe('true se l\'utente deve rispondere sul documento (approvare, scegliere, commentare): la scheda mostra una chat e aspetti la risposta'),
      scelte_rapide: z.array(z.string().min(1).max(30)).max(4).optional().describe('Pulsanti di risposta rapida, es. ["Approvo", "Rifiuta"]. Solo con attendi_risposta'),
    },
    async (args, extra) => {
      if (d.setupTurn?.() && !args.attendi_risposta) {
        return text('Ora non puoi mostrare schede: l\'utente non può rispondere da un documento. Se ti serve una scelta usa chiedi_utente; altrimenti procedi senza chiedere.');
      }
      let kind = normalizeKind(args.tipo);
      let content = args.contenuto ?? '';
      if (args.percorso) {
        const p = isAbsolute(args.percorso) ? args.percorso : resolve(d.cwd(), args.percorso);
        const st = await stat(p).catch(() => null);
        if (!st || !st.isFile()) return text(`File non trovato: ${p}`);
        if (st.size > MAX_ARTIFACT_BYTES) return text('Il file è troppo grande da mostrare (limite 15 MB).');
        kind = kind ?? kindFromPath(p);
        const ext = extOf(p);
        if (kind === 'immagine' && IMAGE_MIME[ext]) {
          content = `data:${IMAGE_MIME[ext]};base64,${(await readFile(p)).toString('base64')}`;
        } else {
          content = await readFile(p, 'utf8');
        }
      }
      if (!content) return text('Serve un percorso o un contenuto.');
      kind = kind ?? kindFromContent(content);
      if (kind === 'immagine' && !content.startsWith('data:image/')) {
        if (content.trimStart().startsWith('<svg')) content = 'data:image/svg+xml;base64,' + Buffer.from(content).toString('base64');
        else return text('Per un\'immagine indica il percorso del file.');
      }
      const a: Artifact = { id: randomUUID(), title: args.titolo, kind, content, createdAt: Date.now() };
      if (args.attendi_risposta) a.ask = { options: args.scelte_rapide ?? [] };
      const immersive = d.store.snapshot.immersive;
      d.store.addArtifact(a, immersive);
      if (!immersive) d.notifyArtifact(a);
      if (a.ask) {
        const answer = await d.store.awaitAnswer(a.id, (extra as { signal?: AbortSignal } | undefined)?.signal);
        if (answer === CLOSED_ANSWER) return text(`L'utente ha chiuso «${a.title}» senza rispondere.`);
        return text(`Risposta dell'utente su «${a.title}»: ${answer}`);
      }
      return text(immersive ? `Mostrato all'utente: «${a.title}».` : `L'utente ha ricevuto un avviso per «${a.title}»; la scheda si apre quando entra in modalità immersiva.`);
    },
  );

  const concetti = sdk.tool(
    'aggiungi_concetti',
    'Aggiunge concetti al grafo mostrato nella modalità immersiva. Ogni concetto ha un\'etichetta breve e, tranne i macro-temi, il concetto padre. Usa "collegamenti" per legare concetti di rami diversi.',
    {
      concetti: z
        .array(z.object({ concetto: z.string().min(1).max(60), padre: z.string().max(60).optional() }))
        .min(1)
        .max(30),
      collegamenti: z.array(z.tuple([z.string(), z.string()])).max(20).optional(),
    },
    async (args, extra) => {
      const th = d.threadOf(extra);
      const items = args.concetti.map((c) => ({ ...c, thread: th?.id }));
      const applied = d.store.addGraph(conceptsToPatch(d.store.graph, items, args.collegamenti ?? []));
      return text(`Aggiunti ${applied.nodes.length} concetti al grafo (totale ${d.store.graph.nodes.length}).`);
    },
  );

  const immersiva = sdk.tool(
    'richiedi_modalita_immersiva',
    'Chiede all\'utente di passare alla modalità immersiva per mostrare qualcosa o lavorare insieme. Restituisce se l\'utente ha accettato.',
    { motivo: z.string().min(1).max(160).describe('Perché serve, in poche parole') },
    async (args) => {
      if (d.store.snapshot.immersive) return text('L\'utente è già in modalità immersiva.');
      const ok = await d.proposeImmersive(args.motivo);
      return text(ok ? 'L\'utente è entrato in modalità immersiva.' : 'L\'utente ha preferito restare in modalità standard: continua in background.');
    },
  );

  const chiedi = sdk.tool(
    'chiedi_utente',
    'Fa una domanda a scelta multipla all\'utente e aspetta la risposta. Opzioni brevi (massimo 4). Se le opzioni sono meno di 4 l\'utente ha anche "Scrivo io", per rispondere a parole nel messaggio successivo.',
    {
      domanda: z.string().min(1).max(300),
      opzioni: z.array(z.string().min(1).max(40)).min(2).max(4),
    },
    async (args, extra) => {
      const th = d.threadOf(extra);
      const options = args.opzioni.length < 4 ? [...args.opzioni, WRITE_OWN] : args.opzioni;
      const choice = await d.broker.ask('domanda', th ? `${th.name} ha una domanda` : 'Claude ha una domanda', args.domanda, options, th ? { threadId: th.id, threadName: th.name, threadHue: th.hue } : {});
      if (choice === '__annullato__') return text('L\'utente non ha risposto (richiesta annullata).');
      if (choice === WRITE_OWN) {
        if (d.setupTurn?.()) {
          d.toast?.('Scrivi o detta la risposta quando vuoi (per l\'iniziativa: /iniziativa <nome>)');
          return text('L\'utente risponderà più avanti a parole. Per ora procedi senza questa scelta e chiudi il turno con una frase breve.');
        }
        return text('L\'utente preferisce rispondere a parole: chiudi il turno chiedendogli in una frase breve di scrivere o dettare la risposta, senza usare altri strumenti.');
      }
      return text(`L'utente ha scelto: ${choice}`);
    },
  );

  return sdk.createSdkMcpServer({ name: SERVER_NAME, version: '1.0.0', tools: [mostra, concetti, immersiva, chiedi] });
}
