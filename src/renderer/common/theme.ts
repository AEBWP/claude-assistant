// Colore d'accento ed effetti ridotti condivisi dalle interfacce.
import { ACCENTS, type Settings } from '../../shared/types';
import { hex2rgb, type RGB } from '../../core/colors';

export interface Theme {
  accentHex: string;
  accent: RGB;
  reduced: boolean;
}

const mq = matchMedia('(prefers-reduced-motion: reduce)');

export function applyTheme(s: Settings): Theme {
  const hex = ACCENTS[s.accent]?.hex ?? ACCENTS.ciano.hex;
  const rgb = hex2rgb(hex);
  const reduced = s.reducedEffects || mq.matches;
  const root = document.documentElement;
  root.style.setProperty('--ui', hex);
  root.style.setProperty('--acc', hex);
  root.style.setProperty('--acc-rgb', rgb.join(','));
  root.classList.toggle('reduced', reduced);
  return { accentHex: hex, accent: rgb, reduced };
}
