// Controllo visivo: serve dist/renderer, sostituisce window.isola con un finto
// processo principale e fotografa le interfacce in vari stati.
// Uso: npm run build && npm run test:visual  (immagini in docs/img/)
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

// Playwright non è tra le dipendenze: si usa quello installato nel sistema
// (npm i -g playwright && npx playwright install chromium).
const { chromium } = createRequire(import.meta.url)('playwright');

const root = join(import.meta.dirname, '..', 'dist', 'renderer');
const outDir = join(import.meta.dirname, '..', 'docs', 'img');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  if (p.includes('..')) return res.writeHead(400).end();
  try {
    const body = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const now = Date.now();
const settings = { accent: 'ciano', reducedEffects: false, permissionLevel: 'auto-lettura', workingDir: '', launchAtStartup: false, hotkeyVoice: 'Control+Space', hotkeyImmersive: 'Control+Alt+I', whisperModel: 'base', voiceLanguage: 'italian', immersiveLayer: 'finestra-in-fondo', model: '' };
const usage = { contextPct: 34, limit: { kind: '5h', pct: 62, resetsAt: now + 2 * 3600e3 + 14 * 60e3 }, limitSource: 'abbonamento' };
const snap = (o = {}) => ({ activity: 'attesa', action: '', progress: null, threads: [], usage, immersive: false, lastAnswer: '', error: null, authOk: true, ...o });
const thread = (id, name, model, hue, tool, progress) => ({ id, name, model, tool, status: 'running', progress, startedAt: now - 95e3, hue, files: ['C:\\Progetti\\report\\dati.csv'], log: [{ ts: now - 60e3, text: 'Avviato' }, { ts: now - 20e3, text: tool + ' in corso' }] });

function mockScript(initial) {
  return `(() => {
    const subs = {};
    const initial = ${JSON.stringify(initial)};
    window.__emit = (ev, p) => (subs[ev] || []).forEach((cb) => cb(p));
    const ok = async () => undefined;
    window.isola = {
      platform: 'win32',
      initial: async () => initial,
      sendPrompt: ok, answer: ok, setImmersive: ok, stopThread: ok, newConversation: ok, openLogin: ok, openLog: ok, interrupt: ok, openSettings: ok, closeArtifacts: ok, quit: ok,
      saveSettings: async (p) => ({ ...initial.settings, ...p }),
      setApiKey: async () => ({ hasApiKey: true, encryptionAvailable: true, binaryFound: true, lastError: null }),
      clearApiKey: async () => ({ hasApiKey: false, encryptionAvailable: true, binaryFound: true, lastError: null }),
      authStatus: async () => ({ hasApiKey: false, encryptionAvailable: true, binaryFound: true, lastError: null }),
      pickFolder: async () => null,
      islandMouse: () => {},
      on: (ev, cb) => { (subs[ev] ||= []).push(cb); return () => {}; },
    };
  })();`;
}

const initial = (o = {}) => ({ snapshot: snap(), attention: null, settings, graph: { nodes: [], edges: [] }, artifacts: [], mode: { phase: 'standard', at: 0 }, platform: 'win32', version: '0.1.0', ...o });

const errors = [];
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
await mkdir(outDir, { recursive: true });

async function open(page, w, h, init) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await ctx.addInitScript(mockScript(init));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${page}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/huggingface|Failed to load resource|isola-artefatto/.test(m.text()) && errors.push(`${page}: ${m.text()}`));
  await p.goto(`${base}/${page}/index.html`);
  await p.waitForTimeout(600);
  return p;
}
const wait = (p, ms) => p.waitForTimeout(ms);
const emit = (p, ev, payload) => p.evaluate(([e, x]) => window.__emit(e, x), [ev, payload]);
const shot = async (p, name, clip) => {
  await p.screenshot({ path: join(outDir, name + '.png'), clip });
  console.log('✓', name);
};
const islandClip = { x: 0, y: 0, width: 540, height: 230 };

// --- Isola ---
{
  const p = await open('island', 540, 300, initial());
  await p.evaluate(() => (document.body.style.background = '#1b2333'));
  await wait(p, 800);
  await shot(p, 'isola-compatta', islandClip);
  await emit(p, 'state', snap({ activity: 'lavora', action: 'Analizzo i file del progetto', progress: 0.42 }));
  await wait(p, 900);
  await shot(p, 'isola-lavoro', islandClip);
  await emit(p, 'state', snap({ activity: 'lavora', action: 'Cerco documentazione', progress: null }));
  await wait(p, 900);
  await shot(p, 'isola-lavoro-indeterminato', islandClip);
  const att = { id: 'a1', kind: 'permesso', title: 'Permesso richiesto', body: 'Eseguire `npm install` in C:\\Progetti\\app?', options: ['Consenti', 'Nega', 'Consenti sempre'] };
  await emit(p, 'attention', { current: att, all: [att] });
  await wait(p, 900);
  await shot(p, 'isola-permesso', islandClip);
  const ans = { id: 'a2', kind: 'risposta', title: 'Risposta pronta', body: 'Ho trovato tre opzioni per il volo di venerdì; la più economica parte alle 7:40.', options: ['Apri', 'Modalità immersiva'] };
  await emit(p, 'attention', { current: ans, all: [ans] });
  await emit(p, 'state', snap());
  await wait(p, 900);
  await shot(p, 'isola-risposta', islandClip);
  await emit(p, 'attention', { current: null, all: [] });
  await wait(p, 600);
  await wait(p, 3500);
  // hover: l'isola resta ferma, il bordo ondeggia
  await p.hover('#pill', { position: { x: 8, y: 14 } });
  await wait(p, 120);
  await shot(p, 'isola-hover-1', islandClip);
  await wait(p, 2400);
  await shot(p, 'isola-hover-2', islandClip);
  await p.mouse.move(5, 400);
  await wait(p, 900);
  // modalità standard: un clic apre la scrittura manuale
  await p.click('.peyes');
  await wait(p, 700);
  await p.keyboard.type('Riassumi le mail di oggi');
  await wait(p, 300);
  await shot(p, 'isola-scrittura', islandClip);
  await p.click('.pcan');
  await wait(p, 500);
  await emit(p, 'voiceToggle', {});
  await wait(p, 1200);
  await p.evaluate(() => {
    const ta = document.querySelector('.ptx');
    if (ta) {
      ta.value = 'Cercami i voli per Milano di venerdì mattina e confronta i prezzi';
      ta.dispatchEvent(new window.Event('input'));
      ta.blur();
    }
  });
  await wait(p, 700);
  await shot(p, 'isola-dettatura', islandClip);
  await p.context().close();
}

// --- Modalità immersiva ---
{
  const nodes = [];
  const macro = ['Voli', 'Hotel', 'Budget', 'Meteo'];
  macro.forEach((m, i) => {
    nodes.push({ id: 'm' + i, label: m, level: 0 });
    for (let k = 0; k < 4; k++) nodes.push({ id: `m${i}s${k}`, label: `${m} ${['opzione A', 'opzione B', 'note', 'fonti'][k]}`, level: 1, parent: 'm' + i, thread: k % 2 ? 't1' : undefined });
  });
  const threads = [thread('t1', 'Ricerca voli', 'Sonnet', 40, 'WebSearch', 0.55), thread('t2', 'Confronto hotel', 'Haiku', -45, 'Read', null)];
  const att = { id: 'b1', kind: 'permesso', title: 'Permesso', body: 'Aprire il sito `booking.example` nel browser?', options: ['Consenti', 'Nega'], threadId: 't1', threadName: 'Ricerca voli' };
  const p = await open('immersive', 1440, 900, initial({ snapshot: snap({ activity: 'lavora', action: 'Coordino due ricerche in parallelo', threads, immersive: true }), mode: { phase: 'immersive', at: 0 } }));
  // il desktop vero sta dietro la finestra trasparente: qui si simula uno sfondo scuro
  await p.evaluate(() => (document.documentElement.style.background = 'radial-gradient(ellipse at 30% 20%, #18263d, #070b14 70%)'));
  await emit(p, 'graph', { nodes, edges: [{ from: 'm0s1', to: 'm2s0' }] });
  await wait(p, 11000);
  await emit(p, 'attention', { current: att, all: [att] });
  await wait(p, 1200);
  await shot(p, 'immersiva');
  const arts = [
    { id: 'd1', title: 'Confronto voli', kind: 'markdown', content: '', createdAt: now, ask: { options: ['Approvo', 'Rifiuta'] } },
    { id: 'd2', title: 'Mappa hotel', kind: 'html', content: '', createdAt: now },
    { id: 'd3', title: 'Budget', kind: 'testo', content: '', createdAt: now },
  ];
  await emit(p, 'attention', { current: null, all: [] });
  await emit(p, 'artifacts', { list: arts, focus: 'd1', show: true });
  await wait(p, 2200);
  await shot(p, 'immersiva-documenti');
  // passaggio del mouse: la scheda corrente si ingrandisce e le altre si aprono ai lati
  const box = await p.locator('.card.front').boundingBox();
  if (box) await p.mouse.move(box.x + box.width / 2, box.y + 30);
  await wait(p, 1200);
  await shot(p, 'immersiva-hover');
  // schermo intero: la chat resta sotto il documento
  await p.locator('.card.front .cx').first().click();
  await wait(p, 1200);
  await shot(p, 'immersiva-schermo-intero');
  await p.context().close();
}

// --- Domanda sotto il nucleo su uno schermo basso: deve restare visibile sopra la barra ---
{
  const p = await open('immersive', 990, 900, initial({ snapshot: snap({ immersive: true }), mode: { phase: 'immersive', at: 0 } }));
  await wait(p, 1500);
  const q = { id: 'q1', kind: 'permesso', title: 'Claude chiede un permesso', body: "$d = [Environment]::GetFolderPath('Desktop'); $p = Join-Path $d 'prova.txt'", options: ['Consenti', 'Nega', 'Consenti sempre'] };
  await emit(p, 'attention', { current: q, all: [q] });
  await wait(p, 1200);
  await shot(p, 'immersiva-domanda');
  // anello di avanzamento: 2 passi fatti, 1 in corso, 2 da fare
  await emit(p, 'attention', { current: null, all: [] });
  const steps = [{ label: 'a', status: 'done' }, { label: 'b', status: 'done' }, { label: 'c', status: 'doing' }, { label: 'd', status: 'todo' }, { label: 'e', status: 'todo' }];
  await emit(p, 'state', snap({ immersive: true, activity: 'lavora', action: 'Scrivo il riassunto', steps }));
  await wait(p, 1500);
  await shot(p, 'immersiva-passi');
  await p.context().close();
}

// --- Impostazioni ---
{
  const p = await open('settings', 760, 1500, initial());
  await wait(p, 500);
  await shot(p, 'impostazioni');
  await p.context().close();
}

await browser.close();
server.close();
if (errors.length) {
  console.error('Errori nelle pagine:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('Controllo visivo completato senza errori.');
