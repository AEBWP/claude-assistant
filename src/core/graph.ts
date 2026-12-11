// Modello del grafo di concetti: nodi e archi aggiunti da Claude tramite
// lo strumento aggiungi_concetti. La fisica vive nel renderer.
import type { GraphNodeInput, GraphPatch } from '../shared/types';

export const MAX_NODES = 220;
export const MAX_LABEL = 40;

export interface GraphState {
  nodes: GraphNodeInput[];
  edges: { from: string; to: string }[];
}

export const emptyGraph = (): GraphState => ({ nodes: [], edges: [] });

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'n';

export interface ConceptInput {
  concetto: string;
  padre?: string;
  livello?: number;
  thread?: string;
}

/**
 * Converte l'input dello strumento (etichette e padri) in una patch del grafo.
 * Se il padre non esiste ancora viene creato come macro-concetto.
 */
export function conceptsToPatch(g: GraphState, items: ConceptInput[], collegamenti: [string, string][] = []): GraphPatch {
  const known = new Map(g.nodes.map((n) => [n.id, n]));
  const out: GraphNodeInput[] = [];
  const add = (n: GraphNodeInput) => {
    if (!known.has(n.id)) {
      known.set(n.id, n);
      out.push(n);
    }
  };
  for (const it of items) {
    const label = String(it.concetto ?? '').trim().slice(0, MAX_LABEL);
    if (!label) continue;
    let parentId: string | undefined;
    if (it.padre && it.padre.trim()) {
      const pl = it.padre.trim().slice(0, MAX_LABEL);
      parentId = slug(pl);
      if (!known.has(parentId)) add({ id: parentId, label: pl, level: 0, thread: it.thread });
    }
    const parent = parentId ? known.get(parentId) : undefined;
    const level = (parent ? Math.min(2, parent.level + 1) : Math.max(0, Math.min(2, it.livello ?? 0))) as 0 | 1 | 2;
    add({ id: slug(label), label, level, parent: parentId, thread: it.thread });
  }
  const edges = collegamenti
    .map(([a, b]) => ({ from: slug(a), to: slug(b) }))
    .filter((e) => e.from !== e.to && known.has(e.from) && known.has(e.to));
  return { nodes: out, edges };
}

/** Applica una patch rispettando il limite di nodi. Restituisce la patch davvero applicata. */
export function applyPatch(g: GraphState, p: GraphPatch): GraphPatch {
  if (p.reset) {
    g.nodes = [];
    g.edges = [];
  }
  const ids = new Set(g.nodes.map((n) => n.id));
  const nodes: GraphNodeInput[] = [];
  for (const n of p.nodes) {
    if (ids.has(n.id) || g.nodes.length >= MAX_NODES) continue;
    if (n.parent && !ids.has(n.parent)) n.parent = undefined;
    g.nodes.push(n);
    ids.add(n.id);
    nodes.push(n);
  }
  const ek = new Set(g.edges.map((e) => e.from + '>' + e.to));
  const edges = p.edges.filter((e) => {
    const k = e.from + '>' + e.to;
    if (ek.has(k) || !ids.has(e.from) || !ids.has(e.to)) return false;
    ek.add(k);
    return true;
  });
  g.edges.push(...edges);
  return { nodes, edges, reset: p.reset };
}
