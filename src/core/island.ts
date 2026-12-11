// Vista dell'isola: dall'attività e dall'attenzione ricava espressione,
// dimensione e bagliore. Logica pura e testata.
import type { Activity, AttentionKind } from '../shared/types';

export type Expression = 'idle' | 'think' | 'work' | 'happy' | 'done' | 'ask' | 'listen' | 'err' | 'sleep';
export type IslandSize = 's' | 'm' | 'l';
export type Glow = '' | 'think' | 'ask' | 'err' | 'listen';

export interface IslandInput {
  activity: Activity;
  attention: AttentionKind | null;
  listening: boolean;
  transitioning: boolean;
  errorActive: boolean;
  doneActive: boolean;
  sleeping: boolean;
  hovered: boolean;
}

export function expressionFor(i: IslandInput): Expression {
  if (i.transitioning) return 'happy';
  if (i.errorActive) return 'err';
  if (i.listening) return 'listen';
  if (i.attention) {
    if (i.attention === 'risposta' || i.attention === 'immersiva') return 'happy';
    if (i.attention === 'completato') return 'done';
    if (i.attention === 'errore') return 'err';
    return 'ask';
  }
  if (i.doneActive) return 'done';
  if (i.sleeping) return 'sleep';
  switch (i.activity) {
    case 'pensa':
      return 'think';
    case 'lavora':
      return 'work';
    case 'parla':
      return 'happy';
    case 'errore':
      return 'err';
    default:
      return 'idle';
  }
}

export function sizeFor(i: IslandInput, expr: Expression): IslandSize {
  if (i.transitioning) return 's';
  if (i.attention) return 'l';
  if (i.activity === 'lavora' || i.activity === 'parla' || i.hovered || expr === 'err' || (expr === 'done' && i.doneActive)) return 'm';
  return 's';
}

/** Bagliore del bordo: pensa = luce che gira, ascolto = pulsa con la voce, domanda = ambra, errore = lampo rosso. Lavora: nessuno. */
export function glowFor(expr: Expression, errorAge: number): Glow {
  if (expr === 'listen') return 'listen';
  if (expr === 'err') return errorAge < 1.5 ? 'err' : '';
  if (expr === 'ask') return 'ask';
  if (expr === 'think') return 'think';
  return '';
}

/** L'isola si addormenta dopo 30 s di inattività completa. */
export const SLEEP_AFTER_S = 30;

export function shouldSleep(activity: Activity, attention: AttentionKind | null, listening: boolean, idleFor: number): boolean {
  return activity === 'attesa' && !attention && !listening && idleFor > SLEEP_AFTER_S;
}

/** Stato del nucleo nella modalità immersiva. */
export type CoreState = 'attesa' | 'ascolto' | 'pensa' | 'lavora' | 'parla' | 'domanda';

export function coreStateFor(activity: Activity, attention: AttentionKind | null, listening: boolean): CoreState {
  if (listening) return 'ascolto';
  if (attention === 'permesso' || attention === 'domanda') return 'domanda';
  if (activity === 'errore') return 'attesa';
  return activity;
}

/** Testo per la riga d'azione dell'isola. */
export function actionText(activity: Activity, action: string, expr: Expression, threads: number): string {
  if (expr === 'err') return action || 'Qualcosa è andato storto';
  if (expr === 'listen') return 'In ascolto della tua voce';
  if (expr === 'done') return threads > 1 ? 'Tutti i thread hanno finito' : 'Fatto';
  if (expr === 'sleep') return 'In pausa · muovi il mouse per riattivare';
  if (activity === 'lavora') return action || 'Lavoro…';
  if (activity === 'pensa') return 'Elaboro la richiesta…';
  if (activity === 'parla') return action || 'Scrivo la risposta…';
  return 'Pronto · clic per parlare';
}
