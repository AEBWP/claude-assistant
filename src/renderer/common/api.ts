// Accesso tipizzato al ponte esposto dal preload.
import type { IsolaApi } from '../../shared/ipc';

declare global {
  interface Window {
    isola: IsolaApi;
  }
}

export const api = (): IsolaApi => window.isola;
