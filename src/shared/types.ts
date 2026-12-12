// Tipi condivisi tra processo principale, preload e interfacce.

export type Accent = 'ciano' | 'arancio' | 'verde' | 'bianco';
export const ACCENTS: Record<Accent, { label: string; hex: string }> = {
  ciano: { label: 'Ciano', hex: '#38e1ff' },
  arancio: { label: 'Arancio Claude', hex: '#ff8a4c' },
  verde: { label: 'Verde acqua', hex: '#3cf0b4' },
  bianco: { label: 'Bianco', hex: '#e8f4ff' },
};

/** Livelli di permesso scelti dall'utente. */
export type PermissionLevel = 'chiedi-sempre' | 'auto-lettura' | 'pieno';
export const PERMISSION_LEVELS: Record<PermissionLevel, string> = {
  'chiedi-sempre': 'Chiedi sempre',
  'auto-lettura': 'Auto per lettura e file, chiedi per i comandi',
  pieno: 'Pieno accesso',
};

/** Dove vive la modalità immersiva. */
export type ImmersiveLayer = 'finestra-in-fondo' | 'sfondo-desktop';

export type WhisperModel = 'base' | 'small';

export interface Settings {
  accent: Accent;
  reducedEffects: boolean;
  permissionLevel: PermissionLevel;
  /** Cartella di lavoro di Claude. Vuota = cartella utente. */
  workingDir: string;
  launchAtStartup: boolean;
  /** Scorciatoia globale per la voce (formato Electron Accelerator). */
  hotkeyVoice: string;
  /** Scorciatoia globale per entrare/uscire dalla modalità immersiva. */
  hotkeyImmersive: string;
  whisperModel: WhisperModel;
  voiceLanguage: string;
  immersiveLayer: ImmersiveLayer;
  /** Modello principale ('' = predefinito di Claude Code). */
  model: string;
  /** Valore per /iniziativa dei plugin di lavoro, inviato a inizio conversazione ('' = non inviarlo). */
  initiative: string;
  /** Modalità immersiva: clic sul nucleo = dettatura (true) o scrittura (false). */
  immersiveVoice: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  accent: 'ciano',
  reducedEffects: false,
  permissionLevel: 'auto-lettura',
  workingDir: '',
  launchAtStartup: false,
  hotkeyVoice: 'Control+Space',
  hotkeyImmersive: 'Control+Alt+I',
  whisperModel: 'base',
  voiceLanguage: 'italian',
  immersiveLayer: 'finestra-in-fondo',
  model: '',
  initiative: 'nessuna',
  immersiveVoice: true,
};

/** Stato dell'attività principale di Claude. */
export type Activity = 'attesa' | 'pensa' | 'lavora' | 'parla' | 'errore';

export type ThreadStatus = 'running' | 'done' | 'failed' | 'stopped';

export interface ThreadLogLine {
  ts: number;
  text: string;
}

export interface ThreadInfo {
  id: string;
  name: string;
  model: string;
  tool: string;
  status: ThreadStatus;
  /** 0..1 oppure null se non noto. */
  progress: number | null;
  startedAt: number;
  log: ThreadLogLine[];
  files: string[];
  /** Spostamento di tonalità per il colore del thread. */
  hue: number;
}

export interface UsageLimit {
  kind: '5h' | 'sett.';
  /** Percentuale usata 0..100. */
  pct: number;
  /** Epoch ms del reset, se noto. */
  resetsAt: number | null;
}

export interface UsageInfo {
  /** Percentuale di contesto usata, null se non nota. */
  contextPct: number | null;
  limit: UsageLimit | null;
  /** Da dove arriva il dato sui limiti. */
  limitSource: 'abbonamento' | 'evento' | 'non-disponibile';
}

export interface AppSnapshot {
  activity: Activity;
  /** Riga breve con l'azione in corso. */
  action: string;
  /** 0..1, oppure null quando l'avanzamento non è noto. */
  progress: number | null;
  /** Passi della richiesta in corso (lista delle attività di Claude), per l'anello di avanzamento. */
  steps: { label: string; status: 'done' | 'doing' | 'todo' }[] | null;
  threads: ThreadInfo[];
  usage: UsageInfo;
  immersive: boolean;
  /** Ultima risposta testuale completa. */
  lastAnswer: string;
  /** Messaggio breve da mostrare sotto il nucleo (modalità immersiva); id cambia a ogni nuovo messaggio. */
  caption: { id: number; text: string } | null;
  error: string | null;
  authOk: boolean;
}

export type AttentionKind = 'permesso' | 'domanda' | 'risposta' | 'completato' | 'immersiva' | 'errore';

export interface Attention {
  id: string;
  kind: AttentionKind;
  title: string;
  body: string;
  /** Pulsanti mostrati. Il primo è quello principale. */
  options: string[];
  threadId?: string;
  threadName?: string;
  threadHue?: number;
  /** Chiusura automatica dopo questi millisecondi (solo informativi). */
  autoCloseMs?: number;
}

export interface GraphNodeInput {
  id: string;
  label: string;
  level: 0 | 1 | 2;
  parent?: string;
  thread?: string;
}

export interface GraphPatch {
  nodes: GraphNodeInput[];
  edges: { from: string; to: string }[];
  reset?: boolean;
}

export type ArtifactKind = 'html' | 'markdown' | 'immagine' | 'mermaid' | 'testo';

export interface Artifact {
  id: string;
  title: string;
  kind: ArtifactKind;
  /** HTML, markdown, sorgente mermaid, testo, o data URL per le immagini. */
  content: string;
  createdAt: number;
  /** Scheda che aspetta una risposta: chat ed eventuali scelte rapide. */
  ask?: { options: string[]; answer?: string };
}

export type TransitionPhase = 'entering' | 'immersive' | 'exiting' | 'standard';

export interface ModeEvent {
  phase: TransitionPhase;
  /** performance.timeOrigin + now nel main, per sincronizzare le finestre. */
  at: number;
}

export interface CursorEvent {
  /** Coordinate relative alla finestra che riceve l'evento. */
  x: number;
  y: number;
}

export interface ActionLogEntry {
  ts: number;
  tool: string;
  summary: string;
  decision: 'consentito' | 'chiesto' | 'negato' | 'bloccato';
  thread?: string;
}
