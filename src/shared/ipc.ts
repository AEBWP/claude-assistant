// Contratto IPC tra processo principale e interfacce. Ogni canale è in una
// lista chiusa: il preload rifiuta qualsiasi altro nome.
import type { AppSnapshot, Artifact, Attention, GraphPatch, ModeEvent, Settings } from './types';

/** Eventi dal processo principale verso le finestre. */
export const EVENTS = {
  state: 'isola:state',
  attention: 'isola:attention',
  graph: 'isola:graph',
  artifacts: 'isola:artifacts',
  cursor: 'isola:cursor',
  settings: 'isola:settings',
  mode: 'isola:mode',
  voiceToggle: 'isola:voice-toggle',
  toast: 'isola:toast',
} as const;

/** Richieste dalle finestre verso il processo principale. */
export const CALLS = {
  initial: 'isola:initial',
  sendPrompt: 'isola:send-prompt',
  answer: 'isola:answer',
  setImmersive: 'isola:set-immersive',
  saveSettings: 'isola:save-settings',
  setApiKey: 'isola:set-api-key',
  clearApiKey: 'isola:clear-api-key',
  authStatus: 'isola:auth-status',
  islandMouse: 'isola:island-mouse',
  stopThread: 'isola:stop-thread',
  newConversation: 'isola:new-conversation',
  openLogin: 'isola:open-login',
  pickFolder: 'isola:pick-folder',
  openLog: 'isola:open-log',
  interrupt: 'isola:interrupt',
  openSettings: 'isola:open-settings',
  closeArtifacts: 'isola:close-artifacts',
  removeArtifact: 'isola:remove-artifact',
  answerArtifact: 'isola:answer-artifact',
  quit: 'isola:quit',
  checkUpdate: 'isola:check-update',
  installUpdate: 'isola:install-update',
  setGithubToken: 'isola:set-github-token',
  clearGithubToken: 'isola:clear-github-token',
} as const;

export interface UpdateInfo {
  current: string;
  latest: string | null;
  available: boolean;
  url: string | null;
  error: string | null;
}

export interface InitialData {
  snapshot: AppSnapshot;
  attention: Attention | null;
  settings: Settings;
  graph: GraphPatch;
  artifacts: Artifact[];
  mode: ModeEvent;
  platform: string;
  version: string;
}

export interface AuthStatus {
  hasApiKey: boolean;
  encryptionAvailable: boolean;
  binaryFound: boolean;
  lastError: string | null;
  hasGithubToken: boolean;
}

export interface ArtifactsEvent {
  list: Artifact[];
  /** Id dell'artefatto appena aggiunto, da portare in primo piano. */
  focus?: string;
  /** true se le schede vanno mostrate subito. */
  show: boolean;
}

export interface ToastEvent {
  text: string;
}

export interface IsolaApi {
  platform: string;
  initial(): Promise<InitialData>;
  sendPrompt(text: string): Promise<void>;
  answer(id: string, option: string): Promise<void>;
  setImmersive(on: boolean): Promise<void>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
  setApiKey(key: string): Promise<AuthStatus>;
  clearApiKey(): Promise<AuthStatus>;
  authStatus(): Promise<AuthStatus>;
  islandMouse(inside: boolean): void;
  stopThread(id: string): Promise<void>;
  newConversation(): Promise<void>;
  openLogin(): Promise<void>;
  pickFolder(): Promise<string | null>;
  openLog(): Promise<void>;
  interrupt(): Promise<void>;
  openSettings(): Promise<void>;
  closeArtifacts(): Promise<void>;
  removeArtifact(id: string): Promise<void>;
  answerArtifact(id: string, text: string): Promise<void>;
  quit(): Promise<void>;
  checkUpdate(): Promise<UpdateInfo>;
  /** Restituisce un messaggio d'errore, oppure null se l'installer è partito (l'app si chiude). */
  installUpdate(): Promise<string | null>;
  setGithubToken(token: string): Promise<AuthStatus>;
  clearGithubToken(): Promise<AuthStatus>;
  on<K extends keyof typeof EVENTS>(event: K, cb: (payload: never) => void): () => void;
}
