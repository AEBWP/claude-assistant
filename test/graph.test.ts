import { describe, expect, it } from 'vitest';
import { applyPatch, conceptsToPatch, emptyGraph, MAX_NODES } from '../src/core/graph';
import { kindFromContent, kindFromPath } from '../src/core/artifacts';
import { hex2rgb, hueShift } from '../src/core/colors';

describe('graph', () => {
  it('crea i padri mancanti come macro-concetti', () => {
    const g = emptyGraph();
    const p = conceptsToPatch(g, [{ concetto: 'Solfuri', padre: 'Elettroliti' }, { concetto: 'Argirodite', padre: 'Solfuri' }]);
    applyPatch(g, p);
    expect(g.nodes.map((n) => [n.label, n.level])).toEqual([
      ['Elettroliti', 0],
      ['Solfuri', 1],
      ['Argirodite', 2],
    ]);
  });
  it('ignora i duplicati e rispetta il limite', () => {
    const g = emptyGraph();
    applyPatch(g, conceptsToPatch(g, [{ concetto: 'A' }, { concetto: 'A' }]));
    expect(g.nodes).toHaveLength(1);
    const many = Array.from({ length: MAX_NODES + 10 }, (_, i) => ({ concetto: 'n' + i }));
    applyPatch(g, conceptsToPatch(g, many));
    expect(g.nodes.length).toBe(MAX_NODES);
  });
  it('aggiunge collegamenti solo tra nodi esistenti', () => {
    const g = emptyGraph();
    const p = conceptsToPatch(g, [{ concetto: 'A' }, { concetto: 'B' }], [['A', 'B'], ['A', 'Z']]);
    expect(applyPatch(g, p).edges).toEqual([{ from: 'a', to: 'b' }]);
  });
});

describe('artefatti e colori', () => {
  it('riconosce i tipi', () => {
    expect(kindFromPath('C:/x/report.md')).toBe('markdown');
    expect(kindFromPath('foto.JPG')).toBe('immagine');
    expect(kindFromContent('<!DOCTYPE html><html>')).toBe('html');
    expect(kindFromContent('graph TD; A-->B')).toBe('mermaid');
    expect(kindFromContent('# Titolo')).toBe('markdown');
  });
  it('converte e ruota i colori', () => {
    expect(hex2rgb('#38e1ff')).toEqual([56, 225, 255]);
    const c = hueShift([56, 225, 255], 40);
    expect(c).toHaveLength(3);
    expect(c).not.toEqual([56, 225, 255]);
  });
});
