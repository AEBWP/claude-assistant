import { describe, expect, it } from 'vitest';
import { findInitiativeCommand, initiativePrompt, mergeMissing, stripJsonc, vscodeClaudeEnv } from '../src/core/workEnv';

describe('stripJsonc', () => {
  it('toglie commenti e virgole finali ma non tocca le stringhe', () => {
    const t = '{\n // commento\n "url": "https://x.it/a//b", /* blocco */ "a": [1,2,],\n}';
    expect(JSON.parse(stripJsonc(t))).toEqual({ url: 'https://x.it/a//b', a: [1, 2] });
  });
  it('gestisce virgolette con escape', () => {
    expect(JSON.parse(stripJsonc('{"a":"x\\"//y",}'))).toEqual({ a: 'x"//y' });
  });
});

describe('vscodeClaudeEnv', () => {
  it('legge la lista { name, value } del plugin', () => {
    const t = `{
      "editor.fontSize": 14,
      // chiave di lavoro
      "claudeCode.environmentVariables": [
        { "name": "ANTHROPIC_BASE_URL", "value": "https://gw.example/v1" },
        { "name": "ANTHROPIC_AUTH_TOKEN", "value": "tok" },
        { "name": "bad name", "value": "x" },
      ],
    }`;
    expect(vscodeClaudeEnv(t)).toEqual({ ANTHROPIC_BASE_URL: 'https://gw.example/v1', ANTHROPIC_AUTH_TOKEN: 'tok' });
  });
  it('accetta anche un oggetto e ignora file rotti', () => {
    expect(vscodeClaudeEnv('{"claudeCode.environmentVariables": {"A": "1", "B": 2}}')).toEqual({ A: '1' });
    expect(vscodeClaudeEnv('{ rotto')).toEqual({});
  });
});

describe('mergeMissing', () => {
  it('non sovrascrive variabili già presenti', () => {
    const env: Record<string, string | undefined> = { A: 'x', B: '' };
    expect(mergeMissing(env, { A: 'y', B: 'z', C: 'w' })).toEqual(['B', 'C']);
    expect(env).toEqual({ A: 'x', B: 'z', C: 'w' });
  });
});

describe('iniziativa', () => {
  it('trova il comando anche con il prefisso del plugin', () => {
    expect(findInitiativeCommand([{ name: 'help' }, { name: 'lavoro:iniziativa' }])).toBe('lavoro:iniziativa');
    expect(findInitiativeCommand([{ name: 'iniziativa' }])).toBe('iniziativa');
    expect(findInitiativeCommand([{ name: 'iniziative' }])).toBeNull();
  });
  it('compone il comando o lo salta se il valore è vuoto', () => {
    expect(initiativePrompt('iniziativa', ' nessuna ')).toBe('/iniziativa nessuna');
    expect(initiativePrompt('iniziativa', '')).toBeNull();
    expect(initiativePrompt(null, 'nessuna')).toBeNull();
  });
});
