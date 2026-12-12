// Ponte sicuro: espone alle interfacce solo i canali elencati in shared/ipc.ts.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { CALLS, EVENTS, type IsolaApi } from '../shared/ipc';

const call =
  (ch: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(ch, ...args);

const api: IsolaApi = {
  platform: process.platform,
  initial: call(CALLS.initial) as IsolaApi['initial'],
  sendPrompt: call(CALLS.sendPrompt) as IsolaApi['sendPrompt'],
  answer: call(CALLS.answer) as IsolaApi['answer'],
  setImmersive: call(CALLS.setImmersive) as IsolaApi['setImmersive'],
  saveSettings: call(CALLS.saveSettings) as IsolaApi['saveSettings'],
  setApiKey: call(CALLS.setApiKey) as IsolaApi['setApiKey'],
  clearApiKey: call(CALLS.clearApiKey) as IsolaApi['clearApiKey'],
  authStatus: call(CALLS.authStatus) as IsolaApi['authStatus'],
  islandMouse: (inside: boolean) => ipcRenderer.send(CALLS.islandMouse, !!inside),
  stopThread: call(CALLS.stopThread) as IsolaApi['stopThread'],
  newConversation: call(CALLS.newConversation) as IsolaApi['newConversation'],
  openLogin: call(CALLS.openLogin) as IsolaApi['openLogin'],
  pickFolder: call(CALLS.pickFolder) as IsolaApi['pickFolder'],
  openLog: call(CALLS.openLog) as IsolaApi['openLog'],
  interrupt: call(CALLS.interrupt) as IsolaApi['interrupt'],
  openSettings: call(CALLS.openSettings) as IsolaApi['openSettings'],
  closeArtifacts: call(CALLS.closeArtifacts) as IsolaApi['closeArtifacts'],
  removeArtifact: call(CALLS.removeArtifact) as IsolaApi['removeArtifact'],
  answerArtifact: call(CALLS.answerArtifact) as IsolaApi['answerArtifact'],
  quit: call(CALLS.quit) as IsolaApi['quit'],
  checkUpdate: call(CALLS.checkUpdate) as IsolaApi['checkUpdate'],
  installUpdate: call(CALLS.installUpdate) as IsolaApi['installUpdate'],
  setGithubToken: call(CALLS.setGithubToken) as IsolaApi['setGithubToken'],
  clearGithubToken: call(CALLS.clearGithubToken) as IsolaApi['clearGithubToken'],
  on(event, cb) {
    const ch = EVENTS[event];
    if (!ch) throw new Error('Evento non consentito');
    const h = (_e: IpcRendererEvent, payload: unknown) => (cb as (p: unknown) => void)(payload);
    ipcRenderer.on(ch, h);
    return () => ipcRenderer.removeListener(ch, h);
  },
};

contextBridge.exposeInMainWorld('isola', api);
