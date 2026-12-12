import { describe, expect, it } from 'vitest';
import { shortLabel, stepsFromTodos } from '../src/core/todo';

describe('stepsFromTodos', () => {
  it('traduce la lista delle attività in passi', () => {
    expect(stepsFromTodos([{ content: 'Leggi i file', status: 'completed' }, { content: 'Scrivi il riassunto', status: 'in_progress' }, { content: 'Invia', status: 'pending' }])).toEqual([
      { label: 'Leggi i file', status: 'done' },
      { label: 'Scrivi il riassunto', status: 'doing' },
      { label: 'Invia', status: 'todo' },
    ]);
    expect(stepsFromTodos([])).toBeNull();
  });
});

describe('shortLabel', () => {
  it('accorcia alle prime parole', () => {
    expect(shortLabel('Ciao.')).toBe('Ciao');
    expect(shortLabel('Cercami i voli per Milano di venerdì mattina e confronta i prezzi', 24)).toBe('Cercami i voli per…');
  });
});
