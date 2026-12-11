// Artefatti: riconoscimento del tipo e controlli di dimensione.
import type { ArtifactKind } from '../shared/types';

export const MAX_ARTIFACT_BYTES = 15 * 1024 * 1024;
export const MAX_ARTIFACTS = 12;

const EXT: Record<string, ArtifactKind> = {
  html: 'html',
  htm: 'html',
  svg: 'immagine',
  md: 'markdown',
  markdown: 'markdown',
  mmd: 'mermaid',
  mermaid: 'mermaid',
  png: 'immagine',
  jpg: 'immagine',
  jpeg: 'immagine',
  gif: 'immagine',
  webp: 'immagine',
  bmp: 'immagine',
  txt: 'testo',
  log: 'testo',
  json: 'testo',
  csv: 'testo',
};

export const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

export function extOf(path: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(path);
  return m ? m[1].toLowerCase() : '';
}

export function kindFromPath(path: string): ArtifactKind {
  return EXT[extOf(path)] ?? 'testo';
}

/** Indovina il tipo da un contenuto testuale senza percorso. */
export function kindFromContent(content: string): ArtifactKind {
  const s = content.trimStart().slice(0, 400).toLowerCase();
  if (s.startsWith('<!doctype html') || s.startsWith('<html') || /<(body|div|section|table|svg)[\s>]/.test(s)) return 'html';
  if (/^(graph|flowchart|sequencediagram|classdiagram|statediagram|erdiagram|gantt|pie|mindmap|timeline)\b/.test(s)) return 'mermaid';
  return 'markdown';
}

export function normalizeKind(k: string | undefined): ArtifactKind | null {
  const v = (k ?? '').toLowerCase();
  if (['html', 'markdown', 'immagine', 'mermaid', 'testo'].includes(v)) return v as ArtifactKind;
  if (v === 'md') return 'markdown';
  if (v === 'image' || v === 'img') return 'immagine';
  if (v === 'text' || v === 'txt') return 'testo';
  return null;
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/** Etichetta mostrata sulle schede. */
export const KIND_TAG: Record<ArtifactKind, string> = {
  html: 'Pagina',
  markdown: 'Documento',
  immagine: 'Immagine',
  mermaid: 'Diagramma',
  testo: 'Testo',
};
