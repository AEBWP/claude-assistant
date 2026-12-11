import { describe, expect, it } from 'vitest';
import { FINISHED_TTL_MS, ThreadTracker } from '../src/core/threads';
import { todoProgress, currentTodo } from '../src/core/todo';

describe('ThreadTracker', () => {
  it('traccia avvio, strumenti, file e fine', () => {
    let now = 1000;
    const t = new ThreadTracker(() => now);
    t.start('t1', 'tu1', 'Ricerca fonti', 'ricerca');
    expect(t.taskForToolUse('tu1')).toBe('t1');
    t.toolUse('t1', 'Read', { file_path: 'C:\\a\\b\\c.md' });
    const th = t.get('t1')!;
    expect(th.model).toBe('Sonnet');
    expect(th.tool).toBe('Read');
    expect(th.files).toEqual(['b/c.md']);
    expect(th.log.at(-1)?.text).toBe('Legge c.md');
    t.finish('t1', 'done');
    expect(t.get('t1')?.progress).toBe(1);
    expect(t.running()).toBe(0);
    now += FINISHED_TTL_MS + 1;
    expect(t.prune()).toBe(true);
    expect(t.list()).toHaveLength(0);
  });
  it('assegna tonalità diverse ai thread attivi', () => {
    const t = new ThreadTracker(() => 0);
    t.start('a', 'x', 'A');
    t.start('b', 'y', 'B');
    const [a, b] = t.list();
    expect(a.hue).not.toBe(b.hue);
  });
});

describe('todo', () => {
  it('calcola l\'avanzamento', () => {
    expect(todoProgress([])).toBeNull();
    expect(todoProgress([{ status: 'completed' }, { status: 'in_progress' }, { status: 'pending' }, { status: 'pending' }])).toBeCloseTo(0.375);
    expect(currentTodo([{ status: 'in_progress', activeForm: 'Scrivo i test' }])).toBe('Scrivo i test');
  });
});
