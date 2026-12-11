import { describe, expect, it } from 'vitest';
import { coreStateFor, expressionFor, glowFor, shouldSleep, sizeFor, type IslandInput } from '../src/core/island';

const base: IslandInput = { activity: 'attesa', attention: null, listening: false, transitioning: false, errorActive: false, doneActive: false, sleeping: false, hovered: false };

describe('island', () => {
  it('mappa le attività sulle espressioni', () => {
    expect(expressionFor(base)).toBe('idle');
    expect(expressionFor({ ...base, activity: 'pensa' })).toBe('think');
    expect(expressionFor({ ...base, activity: 'lavora' })).toBe('work');
    expect(expressionFor({ ...base, listening: true, activity: 'lavora' })).toBe('listen');
    expect(expressionFor({ ...base, attention: 'permesso' })).toBe('ask');
    expect(expressionFor({ ...base, attention: 'completato' })).toBe('done');
    expect(expressionFor({ ...base, sleeping: true })).toBe('sleep');
  });
  it('sceglie la dimensione', () => {
    expect(sizeFor(base, 'idle')).toBe('s');
    expect(sizeFor({ ...base, activity: 'lavora' }, 'work')).toBe('m');
    expect(sizeFor({ ...base, attention: 'domanda' }, 'ask')).toBe('l');
    expect(sizeFor({ ...base, hovered: true }, 'idle')).toBe('m');
  });
  it('nessun bagliore mentre lavora', () => {
    expect(glowFor('work', 0)).toBe('');
    expect(glowFor('think', 0)).toBe('think');
    expect(glowFor('err', 0.5)).toBe('err');
    expect(glowFor('err', 2)).toBe('');
  });
  it('dorme solo se tutto è fermo', () => {
    expect(shouldSleep('attesa', null, false, 31)).toBe(true);
    expect(shouldSleep('lavora', null, false, 31)).toBe(false);
    expect(shouldSleep('attesa', 'domanda', false, 31)).toBe(false);
  });
  it('stato del nucleo', () => {
    expect(coreStateFor('lavora', null, true)).toBe('ascolto');
    expect(coreStateFor('lavora', 'permesso', false)).toBe('domanda');
    expect(coreStateFor('pensa', null, false)).toBe('pensa');
  });
});
