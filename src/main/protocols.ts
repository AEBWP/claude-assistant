// Protocolli personalizzati:
//  app://isola/...           interfacce dell'app (contesto sicuro, cache per il modello vocale)
//  isola-artefatto://doc/ID  artefatti mostrati da Claude, isolati e senza rete
import { protocol } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { marked } from 'marked';
import { escapeHtml } from '../core/artifacts';
import type { Artifact } from '../shared/types';

export const APP_ORIGIN = 'app://isola';
export const ARTIFACT_SCHEME = 'isola-artefatto';

export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } },
    { scheme: ARTIFACT_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Risolve un percorso dentro una cartella, rifiutando chi prova a uscirne. */
function safeJoin(root: string, urlPath: string): string | null {
  const p = normalize(join(root, decodeURIComponent(urlPath)));
  return p === root || p.startsWith(root.endsWith(sep) ? root : root + sep) ? p : null;
}

async function serveFile(root: string, urlPath: string, extraHeaders: Record<string, string> = {}): Promise<Response> {
  const p = safeJoin(root, urlPath);
  if (!p) return new Response('Vietato', { status: 403 });
  try {
    const body = await readFile(p);
    return new Response(body, { headers: { 'content-type': MIME[extname(p)] ?? 'application/octet-stream', ...extraHeaders } });
  } catch {
    return new Response('Non trovato', { status: 404 });
  }
}

export function handleAppProtocol(rendererDir: string): void {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    if (u.host !== 'isola') return new Response('Vietato', { status: 403 });
    // Isolamento cross-origin (thread multipli per la trascrizione vocale). Non per la
    // modalità immersiva, che incorpora le schede degli artefatti da un altro schema.
    const isolate = !u.pathname.startsWith('/immersive/');
    return serveFile(rendererDir, u.pathname, isolate ? { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin' } : { 'cross-origin-resource-policy': 'same-origin' });
  });
}

const ARTIFACT_CSP = [
  "default-src 'none'",
  `script-src 'unsafe-inline' ${ARTIFACT_SCHEME}:`,
  "style-src 'unsafe-inline'",
  `img-src data: blob: ${ARTIFACT_SCHEME}:`,
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

const BASE_STYLE = `
:root{color-scheme:dark}
body{margin:0;padding:22px 26px;background:#08101e;color:#dff4ff;font:15px/1.6 "Segoe UI",system-ui,sans-serif}
h1,h2,h3{color:#fff;line-height:1.25}h1{font-size:1.6em}a{color:#7fdcff}
code,pre{font-family:Consolas,ui-monospace,monospace;font-size:.92em}
pre{background:rgba(255,255,255,.06);padding:12px;border-radius:8px;overflow:auto;white-space:pre-wrap}
table{border-collapse:collapse}td,th{border:1px solid rgba(255,255,255,.18);padding:4px 8px}
blockquote{margin:0;padding-left:12px;border-left:3px solid #38e1ff;color:#b9d3e4}
img{max-width:100%}`;

function page(title: string, body: string, head = ''): string {
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${BASE_STYLE}</style>${head}</head><body>${body}</body></html>`;
}

export function renderArtifact(a: Artifact): string {
  switch (a.kind) {
    case 'html':
      return a.content;
    case 'markdown':
      return page(a.title, marked.parse(a.content, { async: false, gfm: true }) as string);
    case 'mermaid':
      return page(
        a.title,
        `<pre class="mermaid" style="background:none">${escapeHtml(a.content)}</pre>`,
        `<script src="${ARTIFACT_SCHEME}://lib/mermaid.min.js"></script><script>addEventListener('DOMContentLoaded',()=>{mermaid.initialize({startOnLoad:true,theme:'dark',securityLevel:'strict'})})</script>`,
      );
    case 'immagine':
      return page(a.title, `<div style="display:grid;place-items:center;min-height:90vh"><img alt="${escapeHtml(a.title)}" src="${a.content}"></div>`, '<style>body{padding:8px}</style>');
    default:
      return page(a.title, `<pre>${escapeHtml(a.content)}</pre>`);
  }
}

export function handleArtifactProtocol(libDir: string, find: (id: string) => Artifact | undefined): void {
  protocol.handle(ARTIFACT_SCHEME, async (req) => {
    const u = new URL(req.url);
    if (u.host === 'lib') return serveFile(libDir, u.pathname, { 'content-security-policy': ARTIFACT_CSP });
    if (u.host !== 'doc') return new Response('Vietato', { status: 403 });
    const a = find(u.pathname.replace(/^\//, ''));
    if (!a) return new Response(page('Non disponibile', '<p>Artefatto non più disponibile.</p>'), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    return new Response(renderArtifact(a), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': ARTIFACT_CSP, 'x-content-type-options': 'nosniff' },
    });
  });
}

