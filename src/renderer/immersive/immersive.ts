// Modalità immersiva: nucleo animato, grafo dei concetti, thread paralleli,
// schede degli artefatti, dettatura e transizione "gli occhi diventano il nucleo".
import '../common/fonts.css';
import { api } from '../common/api';
import { applyTheme, type Theme } from '../common/theme';
import { Dictation } from '../common/dictation';
import { coreStateFor, type CoreState } from '../../core/island';
import { clamp, hueShift, mix, rgba, type RGB } from '../../core/colors';
import { formatReset, limitLevel } from '../../core/usage';
import { formatLogTime } from '../../core/threads';
import { escapeHtml, KIND_TAG } from '../../core/artifacts';
import type { ArtifactsEvent } from '../../shared/ipc';
import type { AppSnapshot, Artifact, Attention, GraphNodeInput, GraphPatch, ModeEvent, Settings, ThreadInfo } from '../../shared/types';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const cv = $<HTMLCanvasElement>('#core');
const ctx = cv.getContext('2d')!;
const ov = $('#ov');
const under = $('#under');
/** Altezza della barra delle applicazioni di Windows in basso (px). */
let tbB = 0;
const cap = $('#cap');
const askEl = $('#ask');
const orb = $<HTMLButtonElement>('#orb');
const micEl = $('#mic');
const hint = micEl.firstElementChild as HTMLElement;
const vbox = $('#vbox');
const vta = $<HTMLTextAreaElement>('#vta');
const xc = $<HTMLCanvasElement>('#xcv');
const xg = xc.getContext('2d')!;

const AMBER: RGB = [255, 194, 74];
const RED: RGB = [255, 86, 86];

let snap: AppSnapshot;
let settings: Settings;
let theme: Theme;
let userAcc: RGB = [56, 225, 255];
const acc: RGB = [56, 225, 255];
let lastAccStr = '';
let attentions: Attention[] = [];
let W = innerWidth;
let H = innerHeight;
let dpr = 1;
let immersive = false;
let running = false;
let last = 0;
let oh = 0;
let oHov = false;
let hc: Record<number, RGB> = {};

const STATES: Record<CoreState, { speed: number; bright: number; conv: number; speak: number; work: number; breathe: number; listen: number }> = {
  attesa: { speed: 0.5, bright: 0.55, conv: 0, speak: 0, work: 0, breathe: 1, listen: 0 },
  ascolto: { speed: 1.1, bright: 1, conv: 0, speak: 1, work: 0, breathe: 0, listen: 1 },
  pensa: { speed: 2.4, bright: 1, conv: 1, speak: 0, work: 0, breathe: 0.3, listen: 0 },
  lavora: { speed: 1.2, bright: 0.8, conv: 0.15, speak: 0, work: 1, breathe: 0.3, listen: 0 },
  parla: { speed: 0.9, bright: 0.9, conv: 0, speak: 1, work: 0, breathe: 0, listen: 0 },
  domanda: { speed: 0.7, bright: 0.75, conv: 0, speak: 0, work: 0, breathe: 1, listen: 0 },
};
const P = { listen: 0, speed: 0.5, bright: 0.55, conv: 0, speak: 0, work: 0, breathe: 1, flash: 0, amp: 0, bloom: 0, hud: 0, arc: 0, gs: 0, rk: [1, 1, 1, 1, 1, 1, 1] };
const C = { x: W / 2, y: H / 2, s: 1 };
const parts = Array.from({ length: 150 }, () => ({ a: Math.random() * 6.283, d: Math.random() * 1.15, s: 0.5 + Math.random(), w: (Math.random() - 0.5) * 0.6 }));
type Ring = { r: number; w: number; t: 'dash' | 'arc' | 'tick' | 'seg'; d?: number[]; arcs?: number[][]; n?: number; len?: number; f?: number; sp: number };
const RINGS: Ring[] = [
  { r: 0.27, w: 1.5, t: 'dash', d: [3, 7], sp: 0.9 },
  { r: 0.34, w: 2.5, t: 'arc', arcs: [[0, 1.6], [2.4, 3.4], [4.1, 5.4]], sp: -0.6 },
  { r: 0.42, w: 1, t: 'tick', n: 60, len: 0.022, sp: 0.2 },
  { r: 0.5, w: 4, t: 'seg', n: 8, f: 0.6, sp: 0.35 },
  { r: 0.6, w: 1, t: 'dash', d: [18, 9], sp: -0.25 },
  { r: 0.68, w: 2, t: 'arc', arcs: [[0.3, 1.2], [3.4, 4.6]], sp: 0.45 },
  { r: 0.74, w: 1, t: 'tick', n: 120, len: 0.014, sp: -0.08 },
];
const RING_LITE = [0, 1, 3, 5];
const ang = RINGS.map(() => Math.random() * 6.28);
const baseR = () => Math.min(W, H) * 0.32;
const ac = (a: number) => `rgba(${acc[0] | 0},${acc[1] | 0},${acc[2] | 0},${a})`;
const gsOf = (R: number) => clamp(R * 0.05, 13, 18);
const outerOf = (R: number) => R * 0.8 + gsOf(R);
const zoneOf = (R: number) => outerOf(R) + (W < 600 ? 36 : 60);
const hueCol = (dh: number): RGB => hc[dh] || (hc[dh] = hueShift(acc, dh));
const tnow = () => performance.now() / 1000;
/** Variazione lenta e continua intorno a 1 (±amp), con periodi diversi per ogni seme: 40 s – 3 min. */
const drift = (t: number, seed: number, amp: number) =>
  1 + amp * (0.6 * Math.sin(t / (38 + ((seed * 13) % 47)) + seed * 1.7) + 0.4 * Math.sin(t / (95 + ((seed * 29) % 83)) + seed * 0.9));

// ---------- didascalia ----------

let capTimer = 0;
function say(text: string, hold = 0, typed = false): void {
  clearInterval(capTimer);
  clearTimeout(capTimer);
  cap.textContent = '';
  cap.classList.remove('t');
  if (!text) return;
  if (!typed || theme.reduced) {
    cap.textContent = text;
    if (hold) capTimer = window.setTimeout(() => (cap.textContent = ''), hold);
    return;
  }
  let i = 0;
  cap.classList.add('t');
  capTimer = window.setInterval(() => {
    cap.textContent = text.slice(0, ++i);
    if (i >= text.length) {
      clearInterval(capTimer);
      cap.classList.remove('t');
      if (hold) capTimer = window.setTimeout(() => (cap.textContent = ''), hold);
    }
  }, 28);
}

function firstSentences(t: string, max = 200): string {
  const s = t.replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|]/g, '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.{20,}?[.!?])(\s|$)(.*?[.!?])?/);
  const out = m ? (m[1] + (m[3] && (m[1] + m[3]).length <= max ? ' ' + m[3].trim() : '')) : s;
  return out.length > max ? out.slice(0, max - 1) + '…' : out;
}

function toast(text: string, px?: number, py?: number): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  el.style.left = (px ?? C.x) + 'px';
  el.style.top = (py ?? C.y - 6) + document.querySelectorAll('.toast').length * 34 + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

// ---------- thread paralleli ----------

interface Sat {
  info: ThreadInfo;
  born: number;
  ang: number;
  t0: number;
  leaving: boolean;
  x: number;
  y: number;
  lx: number;
  ly: number;
  rs: number;
  lr: number[] | null;
  panel: HTMLElement | null;
  bub: HTMLElement | null;
  cn: HTMLElement | null;
  askId: string;
  last: GNode | null;
}
const sats = new Map<string, Sat>();
let panelZ = 100;

function syncThreads(list: ThreadInfo[]): void {
  const t = tnow();
  const seen = new Set<string>();
  for (const info of list) {
    seen.add(info.id);
    let s = sats.get(info.id);
    if (!s) {
      let best = 0;
      let bd = -1;
      const others = [...sats.values()];
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 6.283;
        const md = Math.min(9, ...others.map((x) => Math.abs(Math.atan2(Math.sin(a - x.ang), Math.cos(a - x.ang)))));
        if (md > bd) {
          bd = md;
          best = a;
        }
      }
      s = { info, born: t, ang: best, t0: 0, leaving: false, x: C.x, y: C.y, lx: C.x, ly: C.y, rs: 14, lr: null, panel: null, bub: null, cn: null, askId: '', last: null };
      sats.set(info.id, s);
    }
    s.info = info;
    if (info.status !== 'running' && !s.leaving) {
      s.leaving = true;
      s.t0 = t;
    }
    if (s.panel) fillPanel(s);
  }
  for (const [id, s] of sats) if (!seen.has(id) && !s.leaving) {
    s.leaving = true;
    s.t0 = t;
  }
}

function finishSat(s: Sat): void {
  sats.delete(s.info.id);
  P.flash = 1;
  toast(`${s.info.name}: ${s.info.status === 'done' ? 'completato' : s.info.status === 'stopped' ? 'interrotto' : 'terminato'}`);
  s.bub?.remove();
  s.cn?.remove();
  if (s.panel) closePanel(s);
}

function placeBox(s: Sat, w: number, h: number): [number, number] {
  const narrow = W < 600;
  let left: number;
  let top: number;
  if (narrow) {
    left = s.x - w / 2;
    top = s.y < H / 2 ? s.y + s.rs + 30 : s.y - s.rs - 30 - h;
  } else {
    left = s.x >= C.x ? s.x + s.rs + 34 : s.x - s.rs - 34 - w;
    if (left + w > W - 8) left = s.x - s.rs - 34 - w;
    if (left < 8) left = s.x + s.rs + 34;
    top = s.y - h / 2;
  }
  return [clamp(left, 8, W - w - 8), clamp(top, 8, H - h - 60)];
}

function fillPanel(s: Sat): void {
  const q = s.panel!;
  const lg = q.querySelector('.plog') as HTMLElement;
  const nb = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 8;
  lg.innerHTML = s.info.log.map((l) => `<div><span class="ts">${formatLogTime(l.ts)}</span>${escapeHtml(l.text)}</div>`).join('');
  if (nb) lg.scrollTop = lg.scrollHeight;
  (q.querySelector('.pf') as HTMLElement).innerHTML = 'File: ' + (s.info.files.slice(-6).map((f) => `<span>${escapeHtml(f)}</span>`).join('') || '—');
}

function closePanel(s: Sat): void {
  s.panel?.remove();
  s.panel = null;
  updateHi();
}

function togglePanel(s: Sat): void {
  if (s.panel) {
    closePanel(s);
    return;
  }
  const q = document.createElement('div');
  q.className = 'panel';
  q.setAttribute('role', 'dialog');
  q.setAttribute('aria-label', 'Dettaglio thread ' + s.info.name);
  q.innerHTML = `<div class="phd"><b>${escapeHtml(s.info.name)}</b><span class="pm">${escapeHtml(s.info.model)}</span><button class="px" type="button" aria-label="Chiudi">×</button></div><div class="pst"><span>Tempo <i class="pe">00:00</i></span><span>Avanz. <i class="pp">—</i></span><span>Strumento <i class="pt">—</i></span></div><div class="plog" aria-label="Registro attività"></div><div class="pf"></div><div class="pbt"><button type="button" data-k="s">Ferma</button><button type="button" data-k="f">Apri a schermo intero</button></div>`;
  document.body.appendChild(q);
  s.panel = q;
  q.style.zIndex = String(Math.min(199, ++panelZ));
  fillPanel(s);
  const [l, tp] = placeBox(s, 340, 390);
  q.style.left = l + 'px';
  q.style.top = tp + 'px';
  q.addEventListener('pointerdown', () => (q.style.zIndex = String(Math.min(199, ++panelZ))));
  q.querySelector('.px')!.addEventListener('click', () => closePanel(s));
  q.querySelector('[data-k=s]')!.addEventListener('click', () => void api().stopThread(s.info.id));
  q.querySelector('[data-k=f]')!.addEventListener('click', (e) => {
    const f = q.classList.toggle('full');
    (e.target as HTMLElement).textContent = f ? 'Riduci' : 'Apri a schermo intero';
  });
  const hd = q.querySelector('.phd') as HTMLElement;
  let dr: { dx: number; dy: number } | null = null;
  hd.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button') || q.classList.contains('full')) return;
    const r = q.getBoundingClientRect();
    dr = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    hd.setPointerCapture(e.pointerId);
  });
  hd.addEventListener('pointermove', (e) => {
    if (dr) {
      q.style.left = clamp(e.clientX - dr.dx, 0, W - 120) + 'px';
      q.style.top = clamp(e.clientY - dr.dy, 0, H - 80) + 'px';
    }
  });
  hd.addEventListener('pointerup', () => (dr = null));
  updateHi();
}

function stepThreads(t: number): void {
  for (const s of [...sats.values()]) {
    if (s.leaving) {
      if (t - s.t0 > 1) finishSat(s);
      continue;
    }
    if (!s.askId && !s.panel) s.ang += 0.016 * 0.05;
    if (s.bub) {
      const w = s.bub.offsetWidth;
      const h = s.bub.offsetHeight;
      const [l, tp] = placeBox(s, w, h);
      Object.assign(s.bub.style, { left: l + 'px', top: tp + 'px', transformOrigin: `${s.x - l}px ${s.y - tp}px`, visibility: '' });
      const cx = clamp(s.x, l, l + w);
      const cy = clamp(s.y, tp, tp + h);
      const dx = cx - s.x;
      const dy = cy - s.y;
      Object.assign(s.cn!.style, { left: s.x + 'px', top: s.y + 'px', width: Math.hypot(dx, dy) + 'px', transform: `rotate(${Math.atan2(dy, dx)}rad)` });
    }
    if (s.panel) {
      const q = s.panel;
      const e = Math.floor((Date.now() - s.info.startedAt) / 1000);
      const set = (c: string, v: string) => {
        const el = q.querySelector(c)!;
        if (el.textContent !== v) el.textContent = v;
      };
      set('.pe', String(Math.floor(e / 60)).padStart(2, '0') + ':' + String(e % 60).padStart(2, '0'));
      set('.pp', s.info.progress == null ? '—' : Math.round(s.info.progress * 100) + '%');
      set('.pt', s.info.tool);
    }
  }
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const k = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
  return Math.hypot(ax + dx * k - px, ay + dy * k - py);
}

function drawThreads(t: number, R: number): void {
  if (!sats.size) return;
  const f = 0.4 + 0.6 * clamp((C.s - 0.35) / 0.65, 0, 1);
  const R0 = baseR();
  const lite = theme.reduced;
  const narrow = W < 600;
  const Rs = R0 * C.s;
  const o = outerOf(Rs);
  const zs = zoneOf(Rs);
  const rx = o + (zs - o) * 0.5;
  const rsB = Math.min(clamp(R0 * 0.075, 13, 24) * (0.6 + 0.4 * f), (zs - o) / 2 - 5);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = P.gs;
  ctx.font = `${narrow ? 10 : 11}px "Share Tech Mono",ui-monospace,monospace`;
  for (const s of sats.values()) {
    const ba = clamp((t - s.born) / 1.1, 0, 1);
    const be = 1 - Math.pow(1 - ba, 3);
    let x: number;
    let y: number;
    let sz: number;
    if (s.leaving) {
      const k = clamp((t - s.t0) / 1, 0, 1);
      const e = k * k * (3 - 2 * k);
      x = s.lx + (C.x - s.lx) * e;
      y = s.ly + (C.y - s.ly) * e;
      sz = 1 - e * 0.85;
    } else {
      x = C.x + Math.cos(s.ang) * rx * be;
      y = C.y + Math.sin(s.ang) * rx * be;
      sz = (0.3 + 0.7 * be) * (1 + 0.35 * Math.exp(-(t - s.born) * 5));
      s.lx = x;
      s.ly = y;
    }
    s.x = x;
    s.y = y;
    const r = (s.rs = rsB * sz);
    const asking = !!s.askId;
    const c = asking ? AMBER : hueCol(s.info.hue);
    const bl = asking ? 0.55 + 0.45 * Math.sin(t * 9) : 1;
    const al = bl;
    const p = s.info.progress;
    const dx = x - C.x;
    const dy = y - C.y;
    const dist = Math.hypot(dx, dy) || 1;
    const st = R * 0.78;
    if (dist > st) {
      // linea d'energia verso il nucleo
      ctx.setLineDash([4, 7]);
      ctx.lineDashOffset = -t * 24;
      ctx.strokeStyle = rgba(c, (0.12 + 0.1 * Math.sin(t * 3 + s.ang * 5)) * (lite ? 0.7 : 1));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(C.x + (dx / dist) * st, C.y + (dy / dist) * st);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const tn = s.last;
    if (tn && !s.leaving && gA > 0.05) {
      ctx.strokeStyle = rgba(c, 0.32 * al * Math.min(1, gA));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (segDist(C.x, C.y, x, y, tn.x, tn.y) < o + 8) {
        const mx = (x + tn.x) / 2 - C.x;
        const my = (y + tn.y) / 2 - C.y;
        const ml = Math.hypot(mx, my) || 1;
        const k = zs + 90;
        ctx.quadraticCurveTo(C.x + (mx / ml) * k, C.y + (my / ml) * k, tn.x, tn.y);
      } else ctx.lineTo(tn.x, tn.y);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
    g.addColorStop(0, rgba(c, 0.5 * al));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 3, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.85 * al})`;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.32, 0, 6.283);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgba(c, 0.25 * al);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 6.283);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = rgba(c, 0.95 * al);
    ctx.beginPath();
    if (p == null) {
      // avanzamento ignoto: un arco che gira
      const a0 = t * 2.2;
      ctx.arc(x, y, r, a0, a0 + 1.4);
    } else ctx.arc(x, y, r, -1.5708, -1.5708 + 6.283 * p);
    ctx.stroke();
    if (!lite) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 0.9 * (s.info.hue > 0 ? 1 : -1));
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba(c, 0.55 * al);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, 0, 6.283);
      ctx.stroke();
      ctx.restore();
      ctx.setLineDash([]);
    }
    if (asking) {
      ctx.strokeStyle = rgba(c, bl * 0.8);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r * (1.5 + 0.25 * Math.sin(t * 9)), 0, 6.283);
      ctx.stroke();
    }
    if (s.panel) {
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.6, 0, 6.283);
      ctx.stroke();
    }
    // etichetta: nome · modello · strumento
    s.lr = null;
    if (!s.leaving && ba > 0.6 && !asking && !s.panel) {
      const txt = narrow ? s.info.name : `${s.info.name} · ${s.info.model} · ${s.info.tool}`;
      const w = ctx.measureText(txt).width;
      let dir = dx >= 0 ? 1 : -1;
      if (x + dir * (r + 10 + w) > W - 6 || x + dir * (r + 10 + w) < 6) dir = -dir;
      const lx = dir > 0 ? x + r + 8 : x - r - 8 - w;
      const ly = y + 4;
      s.lr = [lx - 4, ly - 12, lx + w + 4, ly + 6];
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(4,10,22,${0.55 * P.gs})`;
      ctx.fillRect(lx - 4, ly - 11, w + 8, 16);
      ctx.globalCompositeOperation = 'lighter';
      ctx.textAlign = 'left';
      ctx.fillStyle = rgba(c, 0.95 * al);
      ctx.fillText(txt, lx, ly);
    }
  }
  ctx.restore();
}

// ---------- richieste: bolle dai thread e domanda al centro ----------

function renderAttentions(): void {
  const relevant = attentions.filter((a) => a.kind === 'permesso' || a.kind === 'domanda');
  // bolle per le richieste dei thread
  for (const s of sats.values()) {
    const a = relevant.find((x) => x.threadId === s.info.id);
    if ((a?.id ?? '') === s.askId) continue;
    s.bub?.remove();
    s.cn?.remove();
    s.bub = s.cn = null;
    s.askId = a?.id ?? '';
    if (!a) continue;
    const el = document.createElement('div');
    el.className = 'bubble';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `<div><b>${escapeHtml(s.info.name)}</b> ${escapeHtml(a.body).replace(/`([^`]+)`/g, '<code>$1</code>')}</div><div class="bb"></div>`;
    a.options.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = o;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        void api().answer(a.id, o);
        toast(`${s.info.name}: ${o === 'Nega' ? '✕ negato' : '✓ ' + o.toLowerCase()}`);
      });
      el.lastElementChild!.appendChild(b);
    });
    s.cn = document.createElement('div');
    s.cn.className = 'cn';
    s.bub = el;
    el.style.visibility = 'hidden';
    document.body.append(s.cn, el);
  }
  // la prima richiesta senza thread visibile va al centro
  const central = relevant.find((a) => !a.threadId || !sats.has(a.threadId));
  const cur = askEl.dataset.id ?? '';
  if ((central?.id ?? '') === cur) return;
  askEl.dataset.id = central?.id ?? '';
  askEl.classList.toggle('on', !!central);
  if (!central) return;
  (askEl.querySelector('.at') as HTMLElement).textContent = central.title;
  (askEl.querySelector('p') as HTMLElement).textContent = central.body;
  const box = askEl.querySelector('.ab') as HTMLElement;
  box.textContent = '';
  central.options.forEach((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o;
    b.addEventListener('click', () => {
      void api().answer(central.id, o);
      say('Ricevuto: ' + o, 2400);
    });
    box.appendChild(b);
  });
}

// ---------- grafo dei concetti ----------

interface GNode {
  id: string;
  l: string;
  lv: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number;
  fy: number;
  par: GNode;
  kids: GNode[];
  born: number;
  ph: number;
  br: number;
  thread?: string;
  root?: boolean;
}
interface GEdge {
  a: GNode;
  b: GNode;
  born: number;
  cross?: boolean;
}
const ROOT = { id: '__root__', l: '', lv: -1, x: W / 2, y: H / 2, vx: 0, vy: 0, fx: 0, fy: 0, kids: [], born: 0, ph: 0, br: 0, root: true } as unknown as GNode;
ROOT.par = ROOT;
const G: GNode[] = [ROOT];
const GE: GEdge[] = [];
const byId = new Map<string, GNode>();
const queue: GraphNodeInput[] = [];
const queueEdges: { from: string; to: string }[] = [];
let macroCount = 0;
let gTimer = 0;
let gSel: GNode | null = null;
let gHi: Set<GNode> | null = null;
let gHover: GNode | null = null;
let gA = 0;
let gMouse: { x: number; y: number } | null = null;
let gZ = 0;
let gRects: number[][] = [];
let toolsRect: number[] | null = null;
let limRect: number[] | null = null;
const AN_W = [[0.15, 0.3], [0.07, 0.62], [0.21, 0.83], [0.4, 0.075], [0.64, 0.085], [0.9, 0.14], [0.86, 0.5], [0.6, 0.9]];
const AN_N = [[0.25, 0.12], [0.2, 0.8], [0.74, 0.78], [0.75, 0.1], [0.5, 0.25], [0.48, 0.9], [0.85, 0.5], [0.15, 0.5]];
const gScale = () => clamp(Math.min(W, H) / 900, 0.45, 1.15);
const nr = (nd: GNode) => [11, 6.5, 4][nd.lv] * clamp(gScale(), 0.7, 1.2);
const colOf = (n: GNode): RGB => {
  const s = n.thread ? sats.get(n.thread) : undefined;
  return s ? hueCol(s.info.hue) : acc;
};

function updateHi(): void {
  const panelSat = [...sats.values()].find((s) => s.panel);
  const sel = gSel || (panelSat?.last ?? null);
  if (!sel) {
    gHi = null;
    return;
  }
  gHi = new Set([ROOT]);
  for (let n: GNode = sel; n && !n.root; n = n.par) gHi.add(n);
  const down = (n: GNode) => {
    gHi!.add(n);
    n.kids.forEach(down);
  };
  down(sel);
}

function applyGraph(p: GraphPatch): void {
  if (p.reset) {
    G.length = 1;
    ROOT.kids = [];
    GE.length = 0;
    byId.clear();
    queue.length = 0;
    queueEdges.length = 0;
    macroCount = 0;
    gSel = null;
    updateHi();
  }
  queue.push(...p.nodes);
  queueEdges.push(...p.edges);
}

function addNode(it: GraphNodeInput, t: number): void {
  if (byId.has(it.id)) return;
  const par = (it.parent && byId.get(it.parent)) || ROOT;
  const lv = par.root ? 0 : Math.min(2, par.lv + 1);
  const br = par.root ? macroCount++ % AN_W.length : par.br;
  let sx = par.root ? C.x : par.x;
  let sy = par.root ? C.y : par.y;
  if (par.root) {
    const an = (W < 600 ? AN_N : AN_W)[br];
    const ux = an[0] * W - W / 2;
    const uy = an[1] * H - H / 2;
    const ul = Math.hypot(ux, uy) || 1;
    const z = zoneOf(baseR()) + 6;
    sx = W / 2 + (ux / ul) * z;
    sy = H / 2 + (uy / ul) * z;
  }
  const n: GNode = { id: it.id, l: it.label, lv, x: sx + (Math.random() - 0.5) * 14, y: sy + (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60, fx: 0, fy: 0, par, kids: [], born: t, ph: Math.random() * 6.28, br, thread: it.thread };
  par.kids.push(n);
  G.push(n);
  byId.set(it.id, n);
  GE.push({ a: par, b: n, born: t });
  if (it.thread) {
    const s = sats.get(it.thread);
    if (s) s.last = n;
  }
  for (let i = queueEdges.length - 1; i >= 0; i--) {
    const e = queueEdges[i];
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (a && b) {
      GE.push({ a, b, born: t, cross: true });
      queueEdges.splice(i, 1);
    }
  }
  updateHi();
}

function growGraph(dt: number, t: number): void {
  if (!queue.length) return;
  if (!immersive || P.bloom < 0.5) {
    // fuori dalla modalità immersiva i nodi entrano subito, senza animazione
    if (!immersive) while (queue.length) addNode(queue.shift()!, t - 5);
    return;
  }
  gTimer -= dt;
  if (gTimer > 0) return;
  gTimer = queue.length > 20 ? 0.08 : 0.35 + Math.random() * 0.3;
  addNode(queue.shift()!, t);
}

function stepGraph(t: number, dt: number): void {
  const n = G.length;
  const s = gScale();
  const lite = theme.reduced;
  const gx = W / 2;
  const gy = H / 2;
  const narrow = W < 600;
  const hz = immersive && !docs;
  const Z = hz ? zoneOf(baseR()) : 0;
  const AN = narrow ? AN_N : AN_W;
  const mx = 40;
  const my0 = 40;
  const my1 = H - 84;
  const rects: number[][] = [];
  if (toolsRect) rects.push(toolsRect);
  if (hz && limRect) rects.push([limRect[0] - 16, limRect[1] - 16, limRect[2] + 16, limRect[3] + 16]);
  ROOT.x = gx;
  ROOT.y = gy;
  for (let i = 1; i < n; i++) {
    G[i].fx = 0;
    G[i].fy = 0;
  }
  for (let i = 1; i < n; i++) {
    const a = G[i];
    for (let j = i + 1; j < n; j++) {
      const b = G[j];
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d2 = dx * dx + dy * dy + 1;
      const rg = (a.lv + b.lv === 0 ? 230 : a.lv * b.lv === 4 ? 120 : 150) * s;
      if (d2 < rg * rg) {
        const d = Math.sqrt(d2);
        const f = (1 - d / rg) * 1500 * s;
        const ux = (dx / d) * f;
        const uy = (dy / d) * f;
        a.fx += ux;
        a.fy += uy;
        b.fx -= ux;
        b.fy -= uy;
      }
    }
    if (a.lv === 0) {
      const an = AN[a.br % AN.length];
      a.fx += (an[0] * W - a.x) * 3;
      a.fy += (an[1] * H - a.y) * 3;
    }
    const dc = Math.hypot(a.x - gx, a.y - gy) + 0.1;
    if (dc < Z + 50) {
      const f = (1 - dc / (Z + 50)) * 2600;
      a.fx += ((a.x - gx) / dc) * f;
      a.fy += ((a.y - gy) / dc) * f;
    }
    for (const th of sats.values()) {
      const d = Math.hypot(a.x - th.x, a.y - th.y) + 0.1;
      if (d < 110) {
        const f = (1 - d / 110) * 1800;
        a.fx += ((a.x - th.x) / d) * f;
        a.fy += ((a.y - th.y) / d) * f;
      }
    }
    a.fx += (Math.max(0, mx + 70 - a.x) - Math.max(0, a.x - (W - mx - 70))) * 6;
    a.fy += (Math.max(0, my0 + 70 - a.y) - Math.max(0, a.y - (my1 - 70))) * 6;
    if (!lite) {
      a.fx += Math.sin(t * 0.4 + a.ph) * 9;
      a.fy += Math.cos(t * 0.35 + a.ph * 1.3) * 9;
    }
  }
  for (const e of GE) {
    const a = e.a;
    const b = e.b;
    if (a.root) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) + 0.1;
    const rest = (e.cross ? 360 : b.lv === 1 ? 150 : 100) * s;
    if (e.cross && d < rest) continue;
    const f = (d - rest) * (e.cross ? 0.6 : 6);
    const ux = (dx / d) * f;
    const uy = (dy / d) * f;
    a.fx += ux;
    a.fy += uy;
    b.fx -= ux;
    b.fy -= uy;
  }
  const damp = Math.exp(-dt * (lite ? 3.6 : 2.2));
  for (let i = 1; i < n; i++) {
    const a = G[i];
    a.vx = (a.vx + a.fx * dt) * damp;
    a.vy = (a.vy + a.fy * dt) * damp;
    const sp = Math.hypot(a.vx, a.vy);
    if (sp > 420) {
      a.vx *= 420 / sp;
      a.vy *= 420 / sp;
    }
    a.x = clamp(a.x + a.vx * dt, mx, W - mx);
    a.y = clamp(a.y + a.vy * dt, my0, my1);
    for (const r of rects) {
      if (a.x > r[0] && a.x < r[2] && a.y > r[1] && a.y < r[3]) {
        const m = Math.min(a.x - r[0], r[2] - a.x, a.y - r[1], r[3] - a.y);
        if (m === a.x - r[0]) a.x = r[0];
        else if (m === r[2] - a.x) a.x = r[2];
        else if (m === a.y - r[1]) a.y = r[1];
        else a.y = r[3];
        a.vx *= 0.5;
        a.vy *= 0.5;
      }
    }
    if (Z) {
      const dc = Math.hypot(a.x - gx, a.y - gy) + 0.01;
      if (dc < Z) {
        const k = Math.min(Z - dc, 900 * dt + 2) / dc;
        a.x += (a.x - gx) * k;
        a.y += (a.y - gy) * k;
      }
    }
    a.x = clamp(a.x, mx, W - mx);
    a.y = clamp(a.y, my0, my1);
  }
  gHover = null;
  gZ = Z;
  gRects = rects;
  if (gMouse && gA > 0.3) {
    let bd = 1e9;
    for (let i = 1; i < n; i++) {
      const d = Math.hypot(G[i].x - gMouse.x, G[i].y - gMouse.y);
      if (d < Math.max(14, nr(G[i]) + 6) && d < bd) {
        bd = d;
        gHover = G[i];
      }
    }
  }
}

function drawGraph(t: number, ga: number): void {
  if (ga < 0.01) return;
  const hi = gHi;
  const n = G.length;
  const nar = W < 600;
  const gx = W / 2;
  const gy = H / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const e of GE) {
    const p = clamp((t - e.born) / 0.9, 0, 1);
    const k = 1 - (1 - p) * (1 - p);
    const b = e.b;
    const inH = !hi || (hi.has(e.a) && hi.has(b));
    let ax = e.a.x;
    let ay = e.a.y;
    if (e.a.root) {
      const dx = b.x - gx;
      const dy = b.y - gy;
      const dl = Math.hypot(dx, dy) || 1;
      ax = gx + (dx / dl) * gZ;
      ay = gy + (dy / dl) * gZ;
    } else if (gZ && segDist(gx, gy, ax, ay, b.x, b.y) < gZ) continue;
    ctx.strokeStyle = rgba(colOf(b), Math.min(0.9, (e.cross ? 0.16 : b.lv === 0 ? 0.26 : 0.3) * (inH ? (hi ? 2.2 : 1) : 0.25) * ga));
    ctx.lineWidth = hi && inH ? 1.8 : b.lv === 0 ? 1.4 : 1;
    ctx.setLineDash(e.cross ? [3, 5] : []);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax + (b.x - ax) * k, ay + (b.y - ay) * k);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (let i = 1; i < n; i++) {
    const nd = G[i];
    const age = t - nd.born;
    const c = colOf(nd);
    const inH = !hi || hi.has(nd);
    const r = nr(nd) * (1 + 1.6 * Math.exp(-age * 5)) * (age < 3 ? 1 + 0.3 * Math.sin(age * 10) * Math.exp(-age * 1.2) : 1) * (1 + 0.06 * Math.sin(t * 1.5 + nd.ph));
    const na = [0.95, 0.8, 0.65][nd.lv] * Math.min(1, age * 3) * (hi ? (inH ? 1.15 : 0.22) : 1) * ga;
    ctx.fillStyle = rgba(c, Math.min(1, 0.15 * na));
    ctx.beginPath();
    ctx.arc(nd.x, nd.y, r * 2.8, 0, 6.283);
    ctx.fill();
    ctx.fillStyle = rgba(c, Math.min(1, na));
    ctx.beginPath();
    ctx.arc(nd.x, nd.y, r, 0, 6.283);
    ctx.fill();
    if (nd.lv === 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.8 * na})`;
      ctx.beginPath();
      ctx.arc(nd.x, nd.y, r * 0.4, 0, 6.283);
      ctx.fill();
    }
    if (age < 1.4 && !theme.reduced) {
      ctx.strokeStyle = rgba(c, (1 - age / 1.4) * 0.7 * ga);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(nd.x, nd.y, r * (1.5 + age * 7), 0, 6.283);
      ctx.stroke();
    }
    if (nd === gSel || nd === gHover) {
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * ga})`;
      ctx.beginPath();
      ctx.arc(nd.x, nd.y, r * 2, 0, 6.283);
      ctx.stroke();
    }
  }
  // etichette con alone scuro e anti-collisione: selezione > macro > sotto-concetti > foglie
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'left';
  const placed = gRects.map((r) => r.slice());
  for (const s of sats.values()) if (s.lr) placed.push(s.lr);
  const cand: [number, GNode, number][] = [];
  for (let i = 1; i < n; i++) {
    const nd = G[i];
    const inH = !hi || hi.has(nd);
    const age = t - nd.born;
    if (age < 0.5) continue;
    const pr = nd === gSel || nd === gHover ? 0 : nd.lv === 0 ? 1 : nd.lv === 1 ? 2 : hi && inH ? 3 : 9;
    if (pr < 9) cand.push([pr, nd, age]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [pr, nd, age] of cand) {
    const sz = nar ? [12, 10, 10][nd.lv] : [15, 12.5, 11.5][nd.lv];
    const hh = sz + 4;
    const r = nr(nd);
    ctx.font = `${nd.lv === 0 || pr === 0 ? 600 : 400} ${sz}px "Chakra Petch",sans-serif`;
    const w = ctx.measureText(nd.l).width;
    const rt = nd.x >= W / 2;
    const box = (x0: number, y0: number) => [x0 - 3, y0 - hh / 2, x0 + w + 3, y0 + hh / 2];
    const opts = [rt ? [nd.x + r + 6, nd.y] : [nd.x - r - 6 - w, nd.y], rt ? [nd.x - r - 6 - w, nd.y] : [nd.x + r + 6, nd.y], [nd.x - w / 2, nd.y - r - hh / 2 - 2], [nd.x - w / 2, nd.y + r + hh / 2 + 2]];
    let pos: number[] | null = null;
    for (const o of opts) {
      const q = box(o[0], o[1]);
      if (q[0] < 4 || q[2] > W - 4 || q[1] < 4 || q[3] > H - 56) continue;
      if (gZ && Math.hypot(clamp(W / 2, q[0], q[2]) - W / 2, clamp(H / 2, q[1], q[3]) - H / 2) < gZ) continue;
      if (placed.some((p) => q[0] < p[2] && q[2] > p[0] && q[1] < p[3] && q[3] > p[1])) continue;
      pos = o;
      break;
    }
    if (!pos && pr > 1) continue;
    if (!pos) pos = opts[0];
    placed.push(box(pos[0], pos[1]));
    const inH = !hi || hi.has(nd);
    const al = Math.min(1, age) * ga * (hi && !inH ? 0.3 : 1);
    const c: RGB = nd.lv === 0 ? [255, 255, 255] : mix(colOf(nd), [255, 255, 255], 0.4);
    ctx.globalAlpha = al;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(4,10,22,.85)';
    ctx.strokeText(nd.l, pos[0], pos[1] + sz * 0.35);
    ctx.fillStyle = rgba(c, 1);
    ctx.fillText(nd.l, pos[0], pos[1] + sz * 0.35);
  }
  ctx.restore();
}

// ---------- schede degli artefatti ----------

let artifacts: Artifact[] = [];
const cards = new Map<string, HTMLElement>();
let order: string[] = [];
let docs = false;
let fan = false;
let zoom = '';
const cw = () => (W < 600 ? 240 : 360);
const ch = () => (W < 600 ? 330 : 460);

/** Chat e scelte rapide per le schede che aspettano una risposta. */
function makeAskFooter(a: Artifact): HTMLElement {
  const f = document.createElement('div');
  f.className = 'cft';
  const opts = document.createElement('div');
  opts.className = 'copts';
  for (const o of a.ask?.options ?? []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      void api().answerArtifact(a.id, o);
    });
    opts.appendChild(b);
  }
  const row = document.createElement('div');
  row.className = 'crow';
  const inp = document.createElement('textarea');
  inp.rows = 1;
  inp.placeholder = 'Scrivi a Claude su questo documento…';
  inp.setAttribute('aria-label', 'Risposta sul documento');
  const send = document.createElement('button');
  send.type = 'button';
  send.className = 'csend';
  send.textContent = 'Invia';
  const submit = () => {
    const v = inp.value.trim();
    if (v) void api().answerArtifact(a.id, v);
  };
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });
  send.addEventListener('click', (e) => {
    e.stopPropagation();
    submit();
  });
  row.append(inp, send);
  const done = document.createElement('div');
  done.className = 'cdone';
  f.append(opts, row, done);
  f.addEventListener('click', (e) => e.stopPropagation());
  f.addEventListener('dblclick', (e) => e.stopPropagation());
  updateAskFooter(f, a);
  return f;
}

function updateAskFooter(f: HTMLElement, a: Artifact): void {
  const ans = a.ask?.answer;
  f.classList.toggle('answered', ans != null);
  (f.querySelector('.cdone') as HTMLElement).textContent = ans != null ? 'Risposta inviata: ' + ans : '';
  f.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button,textarea').forEach((x) => (x.disabled = ans != null));
}

// ---- navigazione al passaggio del mouse (vista a pila) ----
let hovering = false;
let hoverT = 0;
let outT = 0;
let lastSwitch = 0;
function hoverCard(id: string): void {
  if (zoom || fan || !docs) return;
  clearTimeout(outT);
  clearTimeout(hoverT);
  const wasHovering = hovering;
  hovering = true;
  if (order[0] === id) {
    if (!wasHovering) layout();
    return;
  }
  // una breve sosta evita che le schede cambino di continuo mentre si allontanano
  const wait = Math.max(140, 450 - (performance.now() - lastSwitch));
  hoverT = window.setTimeout(() => {
    if (zoom || fan || !docs) return;
    lastSwitch = performance.now();
    bringFront(id);
  }, wasHovering ? wait : 0);
  if (!wasHovering) layout();
}
function hoverOut(): void {
  clearTimeout(hoverT);
  clearTimeout(outT);
  outT = window.setTimeout(() => {
    if (!hovering) return;
    hovering = false;
    layout();
  }, 260);
}

function makeCard(a: Artifact): HTMLElement {
  const el = document.createElement('div');
  el.className = 'card';
  el.innerHTML = `<div class="chd" title="Clic: in primo piano · Doppio clic: schermo intero"><div><div class="tag">${KIND_TAG[a.kind]}</div><h3>${escapeHtml(a.title)}</h3></div><button class="cx" type="button" aria-label="Schermo intero" title="Schermo intero">⤢</button><button class="cx cl" type="button" aria-label="Chiudi documento" title="Chiudi documento">✕</button></div>`;
  const fr = document.createElement('iframe');
  fr.setAttribute('sandbox', 'allow-scripts');
  fr.setAttribute('referrerpolicy', 'no-referrer');
  fr.title = a.title;
  fr.src = `isola-artefatto://doc/${encodeURIComponent(a.id)}`;
  el.appendChild(fr);
  if (a.ask) el.appendChild(makeAskFooter(a));
  el.addEventListener('pointerenter', () => hoverCard(a.id));
  el.addEventListener('pointerleave', () => hoverOut());
  const hd = el.querySelector('.chd') as HTMLElement;
  hd.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!zoom) bringFront(a.id);
  });
  hd.addEventListener('dblclick', (e) => {
    e.stopPropagation();
    zoomCard(a.id);
  });
  el.querySelector('.cl')!.addEventListener('click', (e) => {
    e.stopPropagation();
    if (zoom === a.id) unzoom();
    void api().removeArtifact(a.id);
  });
  el.querySelector('.cx')!.addEventListener('click', (e) => {
    e.stopPropagation();
    if (zoom === a.id) unzoom();
    else zoomCard(a.id);
  });
  document.body.appendChild(el);
  return el;
}

function syncCards(list: Artifact[]): void {
  artifacts = list;
  for (const [id, el] of cards) if (!list.some((a) => a.id === id)) {
    el.remove();
    cards.delete(id);
  }
  for (const a of list) {
    const f = cards.get(a.id)?.querySelector('.cft') as HTMLElement | null;
    if (f) updateAskFooter(f, a);
  }
  for (const a of list) if (!cards.has(a.id)) {
    const el = makeCard(a);
    cards.set(a.id, el);
    if (docs) {
      // una nuova scheda nasce dal nucleo
      const w = cw();
      const h = ch();
      el.style.transition = 'none';
      el.style.visibility = 'visible';
      el.style.opacity = '0';
      el.style.transform = `translate(${C.x - w / 2}px,${C.y - h / 2}px) scale(.04)`;
      el.style.width = w + 'px';
      el.style.height = h + 'px';
      void el.offsetWidth;
      el.style.transition = '';
    }
  }
  order = [...list.map((a) => a.id)];
  if (!list.length && docs) hideDocs(false);
  layout();
}

let zTop = 300;
let cardBase = 200;
function layout(): void {
  if (!docs) return;
  const w = cw();
  const h = ch();
  const n = order.length;
  const cx = W / 2;
  const cy = H / 2 + (W < 600 ? 56 : 40);
  const SX = [0, 16, -20, 28, -30, 36];
  const SY = [0, -10, -6, -16, -20, -24];
  const SR = [-1.5, 2.5, -3, 3.5, -4, 4];
  cards.forEach((el, id) => {
    const d = order.indexOf(id);
    const i = artifacts.findIndex((a) => a.id === id);
    let x: number;
    let y: number;
    let r: number;
    let z: number;
    let dim: number;
    let op = 1;
    let cwid = w;
    let chei = h;
    let sc = 1;
    if (fan) {
      const gap = Math.min(w * 0.78, (W - w - 24) / Math.max(1, n - 1));
      const mid = (n - 1) / 2;
      x = (i - mid) * gap;
      y = Math.abs(i - mid) * 16 - (d === 0 ? 28 : 0);
      r = (i - mid) * 5;
      z = d === 0 ? 40 : 10 + i;
      dim = d === 0 ? 0 : 0.12;
    } else {
      const k = Math.min(d, SX.length - 1);
      x = SX[k];
      y = SY[k] + (d === 0 ? 10 : 0);
      r = SR[k];
      z = 30 - d;
      dim = Math.min(0.6, d * 0.16);
      if (d > 5) op = 0;
      if (hovering && !zoom) {
        // la scheda corrente si ingrandisce, le altre si aprono ai lati e restano visibili
        if (d === 0) {
          sc = 1.08;
          r = 0;
          dim = 0;
        } else {
          const side = d % 2 ? 1 : -1;
          const step = Math.ceil(d / 2);
          x = side * (w * 0.3 + (step - 1) * w * 0.14);
          y = 14 + step * 10;
          r = side * (5 + step * 2);
          dim = Math.min(0.45, 0.12 + step * 0.1);
        }
      }
    }
    let tx = cx - w / 2 + x;
    let ty = cy - h / 2 + y;
    if (zoom) {
      if (id === zoom) {
        cwid = Math.min(W * 0.86, 1280);
        chei = H * 0.84;
        tx = W / 2 - cwid / 2;
        ty = H / 2 - chei / 2 - 10;
        r = 0;
        z = 60;
        dim = 0;
      } else op = 0.18;
    }
    el.classList.toggle('front', d === 0 && !zoom);
    el.classList.toggle('zoom', id === zoom);
    el.style.zIndex = String(cardBase + z);
    el.style.setProperty('--dim', String(dim));
    el.style.opacity = String(op);
    el.style.visibility = 'visible';
    el.style.transform = `translate(${tx}px,${ty}px) rotate(${r}deg)${sc !== 1 ? ` scale(${sc})` : ''}`;
    el.style.width = cwid + 'px';
    el.style.height = chei + 'px';
  });
}

function bringFront(id: string): void {
  cardBase = zTop + 1;
  zTop = cardBase + 70;
  order = [id, ...order.filter((x) => x !== id)];
  layout();
}
function zoomCard(id: string): void {
  if (!docs) return;
  hovering = false;
  clearTimeout(hoverT);
  bringFront(id);
  zoom = id;
  document.body.classList.add('zoomed');
  layout();
}
function unzoom(): void {
  zoom = '';
  document.body.classList.remove('zoomed');
  layout();
}

function showDocs(focus?: string): void {
  if (!cards.size) return;
  if (focus && cards.has(focus)) order = [focus, ...order.filter((x) => x !== focus)];
  if (docs) {
    layout();
    return;
  }
  docs = true;
  zoom = '';
  document.body.classList.remove('zoomed');
  document.body.classList.add('docs');
  const w = cw();
  const h = ch();
  let i = 0;
  cards.forEach((el) => {
    el.style.transition = 'none';
    el.style.transitionDelay = '0ms';
    el.style.visibility = 'visible';
    el.style.opacity = '0';
    el.style.transform = `translate(${C.x - w / 2}px,${C.y - h / 2}px) scale(.04)`;
    el.style.width = w + 'px';
    el.style.height = h + 'px';
  });
  void ov.offsetWidth;
  cards.forEach((el) => {
    el.style.transition = '';
    el.style.transitionDelay = i++ * 110 + 'ms';
  });
  layout();
  setTimeout(() => cards.forEach((el) => (el.style.transitionDelay = '0ms')), 1100);
  start();
}

function hideDocs(fast: boolean): void {
  if (!docs) return;
  docs = false;
  zoom = '';
  hovering = false;
  document.body.classList.remove('docs', 'zoomed');
  const w = cw();
  const h = ch();
  let i = 0;
  cards.forEach((el) => {
    el.style.transitionDelay = (fast ? 0 : i * 70) + 'ms';
    el.style.opacity = '0';
    el.style.setProperty('--dim', '0');
    el.style.transform = `translate(${W / 2 - w / 2}px,${H / 2 - h / 2}px) scale(.04) rotate(${i * 30}deg)`;
    i++;
  });
  setTimeout(() => {
    if (!docs) cards.forEach((el) => (el.style.visibility = 'hidden'));
    P.flash = Math.max(P.flash, 0.6);
  }, fast ? 700 : 1000);
}

// ---------- dettatura ----------

const dict = new Dictation(
  vta,
  {
    onPause: (p) => {
      vbox.classList.toggle('paused', p);
      sizeTa();
    },
    onChange: () => sizeTa(),
    onStatus: (t) => {
      ($('#vstat') as HTMLElement).textContent = t;
      vbox.classList.toggle('stat', !!t);
    },
    onAmp: () => undefined,
  },
  () => ({ language: settings.voiceLanguage, model: settings.whisperModel }),
);

function sizeTa(): void {
  const max = clamp(H - 118 - vbox.getBoundingClientRect().top, 66, 176);
  vta.style.height = 'auto';
  const sh = vta.scrollHeight;
  vta.style.height = Math.min(sh, max) + 'px';
  if (!dict.paused && vta !== document.activeElement) vta.scrollTop = vta.scrollHeight;
  vta.classList.toggle('fade', sh > max && vta.scrollTop > 2);
}

async function startVoice(): Promise<void> {
  if (dict.on || !immersive) return;
  say('');
  vbox.classList.remove('paused', 'stat', 'typing');
  vbox.classList.add('on');
  orb.setAttribute('aria-pressed', 'true');
  sizeTa();
  if (settings.immersiveVoice === false) {
    // riconoscimento vocale disattivato: si scrive a mano
    vbox.classList.add('typing');
    dict.startTyping();
    sizeTa();
    vta.focus();
    return;
  }
  await dict.start();
}

function renderVoiceBtn(): void {
  const on = settings.immersiveVoice !== false;
  const b = $('#tVoice');
  b.textContent = on ? '🎤 Voce attiva' : '⌨ Solo scrittura';
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'Disattiva il riconoscimento vocale' : 'Attiva il riconoscimento vocale';
}

$('#tVoice').addEventListener('click', async () => {
  const on = settings.immersiveVoice === false;
  settings = await api().saveSettings({ immersiveVoice: on });
  renderVoiceBtn();
  if (!on && dict.on && dict.mic && !dict.paused) dict.pause();
  if (!on && dict.on) vbox.classList.add('typing');
  toast(on ? 'Riconoscimento vocale attivo' : 'Riconoscimento vocale disattivato');
});

function cancelVoice(): void {
  if (!dict.on) return;
  dict.cancel();
  vbox.classList.remove('on', 'paused', 'stat', 'typing');
  vta.blur();
  orb.setAttribute('aria-pressed', 'false');
}

async function sendVoice(): Promise<void> {
  if (!dict.on) return;
  const txt = await dict.finish();
  orb.setAttribute('aria-pressed', 'false');
  if (!txt) {
    cancelVoice();
    return;
  }
  const r = vta.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'fly';
  f.textContent = txt;
  Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', maxHeight: r.height + 'px' });
  document.body.appendChild(f);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      f.style.transform = `translate(${C.x - (r.left + r.width / 2)}px,${C.y - (r.top + r.height / 2)}px) scale(.04)`;
      f.style.opacity = '0';
    }),
  );
  setTimeout(() => f.remove(), 760);
  vbox.classList.remove('on', 'paused', 'stat', 'typing');
  vta.blur();
  vta.value = '';
  setTimeout(() => {
    P.flash = 1;
    toast('Inviato');
  }, 720);
  snap = { ...snap, activity: 'pensa' };
  await api().sendPrompt(txt);
}

const toggleVoice = () => (dict.on ? (!dict.mic || settings.immersiveVoice === false ? void sendVoice() : dict.paused ? dict.resume() : void sendVoice()) : void startVoice());

vta.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void sendVoice();
  }
});
orb.addEventListener('click', toggleVoice);
orb.addEventListener('pointerenter', () => (oHov = true));
orb.addEventListener('pointerleave', () => (oHov = false));

addEventListener('keydown', (e) => {
  if (!immersive) return;
  const tgt = e.target as HTMLElement;
  if (e.key === 'Escape') {
    if (dict.on) cancelVoice();
    else if (zoom) unzoom();
    else void api().setImmersive(false);
    return;
  }
  if (dict.on && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !tgt.closest?.('input,textarea,select') && e.key !== ' ') vta.focus();
  if ((e.code !== 'Space' && e.key !== ' ') || e.repeat) return;
  if (tgt.closest?.('input,textarea,select,[contenteditable],.panel,.bubble,#orb,#tools,#ask,iframe')) return;
  e.preventDefault();
  toggleVoice();
});

// ---------- interazione col grafo e con i satelliti ----------

ov.addEventListener('pointermove', (e) => {
  gMouse = { x: e.clientX, y: e.clientY };
  ov.style.cursor = gHover || [...sats.values()].some((s) => Math.hypot(s.x - e.clientX, s.y - e.clientY) < s.rs * 1.9 + 6) ? 'pointer' : '';
});
ov.addEventListener('pointerleave', () => (gMouse = null));
ov.addEventListener('click', (e) => {
  if (zoom) {
    unzoom();
    return;
  }
  const x = e.clientX;
  const y = e.clientY;
  const sat = [...sats.values()].find((s) => !s.leaving && Math.hypot(s.x - x, s.y - y) < s.rs * 1.9 + 6);
  if (sat) {
    togglePanel(sat);
    return;
  }
  let hit: GNode | null = null;
  let bd = 1e9;
  if (gA > 0.3)
    for (let i = 1; i < G.length; i++) {
      const d = Math.hypot(G[i].x - x, G[i].y - y);
      if (d < Math.max(14, nr(G[i]) + 8) && d < bd) {
        bd = d;
        hit = G[i];
      }
    }
  gSel = hit && hit !== gSel ? hit : null;
  updateHi();
});

/** La finestra copre tutto il monitor: i pulsanti vanno tenuti sopra la barra delle applicazioni. */
function taskbarInset(): void {
  const sc = screen as Screen & { availTop?: number; availLeft?: number };
  const b = Math.max(0, screen.height - (sc.availTop ?? 0) - screen.availHeight);
  tbB = b;
  const r = Math.max(0, screen.width - (sc.availLeft ?? 0) - screen.availWidth);
  document.documentElement.style.setProperty('--tb-b', b + 'px');
  document.documentElement.style.setProperty('--tb-r', r + 'px');
}
taskbarInset();
addEventListener('resize', taskbarInset);

$('#tFan').addEventListener('click', () => {
  fan = !fan;
  $('#tFan').textContent = fan ? 'Pila' : 'Ventaglio';
  layout();
});
$('#tClose').addEventListener('click', () => hideDocs(false));
$('#tClear').addEventListener('click', () => void api().closeArtifacts());
$('#tExit').addEventListener('click', () => void api().setImmersive(false));

// ---------- transizione coreografata: gli occhi dell'isola diventano il nucleo ----------

const X = { x: 0, dir: 0, raf: 0, last: 0, xs: '' };
const xss = (v: number) => {
  v = clamp(v, 0, 1);
  return v * v * (3 - 2 * v);
};
const xBack = (u: number, c1: number) => {
  u = clamp(u, 0, 1) - 1;
  return 1 + (c1 + 1) * u * u * u + c1 * u * u;
};

function xGo(d: number): void {
  X.dir = d;
  if (!X.raf) {
    X.last = performance.now();
    X.raf = requestAnimationFrame(xLoop);
  }
  start();
}

function xLoop(ts: number): void {
  const dt = Math.min(0.05, (ts - X.last) / 1000 || 0.016);
  X.last = ts;
  const dur = theme.reduced ? 0.25 : X.dir > 0 ? 1.15 : 0.82;
  const prev = X.x;
  X.x = clamp(X.x + (X.dir * dt) / dur, 0, 1);
  xApply(prev);
  if ((X.dir > 0 && X.x >= 1) || (X.dir < 0 && X.x <= 0)) {
    X.raf = 0;
    xc.style.display = 'none';
    X.xs = '';
    return;
  }
  X.raf = requestAnimationFrame(xLoop);
}

function xApply(prev: number): void {
  const x = X.x;
  if (theme.reduced) {
    P.bloom = P.hud = P.arc = P.gs = x;
    P.rk = [1, 1, 1, 1, 1, 1, 1];
    return;
  }
  P.bloom = xss((x - 0.5) / 0.18);
  P.hud = xss((x - 0.7) / 0.2);
  P.arc = 1 - Math.pow(1 - clamp((x - 0.72) / 0.26, 0, 1), 3);
  P.gs = xss((x - 0.8) / 0.2);
  for (let i = 0; i < 7; i++) P.rk[i] = xBack((x - 0.56 - i * 0.035) / 0.22, 1.5);
  if (X.dir > 0 && prev < 0.58 && x >= 0.58) P.flash = 1;
  xEyes(x);
}

function xEyes(x: number): void {
  const on = x > 0.14 && x < 0.76;
  if (!on) {
    if (X.xs !== 'off') {
      xg.setTransform(1, 0, 0, 1, 0, 0);
      xg.clearRect(0, 0, xc.width, xc.height);
      xc.style.display = 'none';
      X.xs = 'off';
    }
    return;
  }
  if (X.xs === 'off' || X.xs === '') xc.style.display = 'block';
  const sz = W + 'x' + H + 'x' + dpr;
  if (X.xs !== sz) {
    xc.width = Math.round(W * dpr);
    xc.height = Math.round(H * dpr);
    X.xs = sz;
  }
  xg.setTransform(dpr, 0, 0, dpr, 0, 0);
  xg.clearRect(0, 0, W, H);
  const u = clamp((x - 0.14) / 0.46, 0, 1);
  const p = u * u * (3 - 2 * u);
  const R0 = baseR();
  const sEnd = (R0 * 0.19 * 1.6) / 11;
  const s = 1 + (sEnd - 1) * Math.pow(p, 1.4);
  const hap = clamp(1 - u * 5, 0, 1);
  const m = xss((x - 0.5) / 0.14);
  const al = 1 - xss((x - 0.54) / 0.14);
  const cc = userAcc;
  const col = `rgb(${cc[0]},${cc[1]},${cc[2]})`;
  xg.globalCompositeOperation = 'lighter';
  for (const sd of [-1, 1]) {
    // partenza: gli occhi dell'isola in alto al centro; arrivo: il nucleo
    const x0 = W / 2 + sd * 8.5;
    const y0 = 17.5;
    const x1 = C.x + sd * 2;
    const y1 = C.y;
    const cx = W / 2 + sd * (Math.min(W, H) * 0.15 + 30);
    const cy = y0 + (y1 - y0) * 0.18;
    const q = 1 - p;
    const px = q * q * x0 + 2 * q * p * cx + p * p * x1;
    const py = q * q * y0 + 2 * q * p * cy + p * p * y1;
    xg.save();
    xg.translate(px, py);
    xg.scale(s * (1 - 0.35 * m), s * (1 + 0.1 * m));
    xg.globalAlpha = al;
    xg.shadowColor = col;
    xg.shadowBlur = 8 + 10 * p;
    xg.fillStyle = col;
    xg.strokeStyle = col;
    xg.lineCap = 'round';
    if (hap < 0.98) {
      xg.globalAlpha = al * (1 - hap);
      const w = 4.25 * (1 + 0.3 * p);
      const h = 5.5;
      const r = Math.min(w, h) * (0.75 + 0.25 * p);
      xg.beginPath();
      xg.moveTo(-w + r, -h);
      xg.arcTo(w, -h, w, h, r);
      xg.arcTo(w, h, -w, h, r);
      xg.arcTo(-w, h, -w, -h, r);
      xg.arcTo(-w, -h, w, -h, r);
      xg.closePath();
      xg.fill();
    }
    if (hap > 0.02) {
      xg.globalAlpha = al * hap;
      xg.lineWidth = 1.8;
      xg.beginPath();
      xg.moveTo(-4, 2.5);
      xg.lineTo(0, -2);
      xg.lineTo(4, 2.5);
      xg.stroke();
    }
    if (m > 0.02) {
      xg.shadowBlur = 0;
      xg.globalAlpha = al * m * 0.8;
      xg.fillStyle = '#fff';
      xg.beginPath();
      xg.arc(0, 0, 2.6, 0, 6.283);
      xg.fill();
    }
    xg.restore();
  }
  // lampo di luce alla fusione
  const bu = clamp((x - 0.54) / 0.2, 0, 1);
  if (bu > 0 && bu < 1) {
    const br = Math.sin(bu * Math.PI);
    const rr = R0 * (0.15 + 0.5 * bu);
    const g = xg.createRadialGradient(C.x, C.y, 0, C.x, C.y, rr);
    g.addColorStop(0, `rgba(255,255,255,${0.7 * br})`);
    g.addColorStop(0.3, `rgba(${cc[0]},${cc[1]},${cc[2]},${0.35 * br})`);
    g.addColorStop(1, `rgba(${cc[0]},${cc[1]},${cc[2]},0)`);
    xg.globalAlpha = 1;
    xg.shadowBlur = 0;
    xg.fillStyle = g;
    xg.beginPath();
    xg.arc(C.x, C.y, rr, 0, 6.283);
    xg.fill();
  }
  xg.globalCompositeOperation = 'source-over';
}

function onMode(m: ModeEvent): void {
  if (m.phase === 'entering' || m.phase === 'immersive') {
    if (!immersive) {
      immersive = true;
      ov.classList.add('on');
      document.body.classList.add('imm');
      if (snap?.caption) lastCaption = snap.caption.id;
    }
    if (m.phase === 'immersive' && !X.raf) {
      X.x = 1;
      xApply(1);
      start();
    } else xGo(1);
  } else {
    if (immersive) {
      immersive = false;
      cancelVoice();
      zoom = '';
      hideDocs(true);
      ov.classList.remove('on');
      document.body.classList.remove('imm');
      say('');
      for (const s of sats.values()) if (s.panel) closePanel(s);
    }
    if (m.phase === 'standard' && !X.raf) {
      X.x = 0;
      xApply(0);
    } else xGo(-1);
  }
}

// ---------- disegno del nucleo e degli indicatori ----------

function label(txt: string, px: number, py: number, alpha: number): void {
  const w = ctx.measureText(txt).width;
  const x = clamp(C.x + px, w / 2 + 6, W - w / 2 - 6) - C.x;
  ctx.fillStyle = ac(alpha);
  ctx.fillText(txt, x, py);
  ctx.fillStyle = ac(alpha * 0.5);
  ctx.fillRect(x - w / 2, py + 4, w, 1);
}

function workLines(): string[] {
  const out: string[] = [];
  if (snap.action) out.push(snap.action);
  for (const t of snap.threads) if (t.status === 'running') out.push(`${t.name}: ${t.log.at(-1)?.text ?? t.tool}`);
  return out.length ? out : ['Lavoro…'];
}

function drawHud(t: number, R: number, va: number): void {
  const narrow = W < 900;
  const fs = narrow ? 10 : 11;
  const gs = gsOf(R);
  const outer = outerOf(R);
  const u = snap.usage;
  const ctxPct = u.contextPct;
  const lim = u.limit;
  const lp = lim?.pct ?? 0;
  const SW = 4.19;
  const lcol = mix(mix(acc, AMBER, clamp((lp - 78) / 4, 0, 1)), RED, clamp((lp - 93) / 3, 0, 1));
  const lt = lim ? formatReset(lim.resetsAt) : '';
  const approx = u.limitSource === 'evento' ? '≈ ' : '';
  const llab = !lim
    ? 'Limite d\'uso n/d'
    : narrow
      ? `${approx}Limite ${lim.kind} ${Math.round(lp)}%${lt ? ' · ' + lt : ''}`
      : `${approx}Limite ${lim.kind} · ${Math.round(lp)}%${lt ? ' · reset tra ' + lt : ''}`;
  ctx.font = `${fs}px "Share Tech Mono",ui-monospace,monospace`;
  ctx.lineCap = 'round';
  // Contesto: dall'alto in senso orario
  const r0 = R * 0.8;
  const r1 = R * 0.8 + gs;
  ctx.lineWidth = 3;
  ctx.strokeStyle = ac(0.14 * P.arc);
  ctx.beginPath();
  ctx.arc(0, 0, r0, -1.5708, -1.5708 + SW);
  ctx.stroke();
  if (ctxPct != null) {
    ctx.strokeStyle = ac(0.9);
    ctx.beginPath();
    ctx.arc(0, 0, r0, -1.5708, -1.5708 + ((SW * ctxPct) / 100) * P.arc);
    ctx.stroke();
  }
  // Limite d'uso: dal basso in senso antiorario
  ctx.strokeStyle = rgba(lcol, 0.14 * P.arc);
  ctx.beginPath();
  ctx.arc(0, 0, r1, 1.5708, 1.5708 - SW, true);
  ctx.stroke();
  if (lim) {
    ctx.strokeStyle = rgba(lcol, 0.9);
    ctx.beginPath();
    ctx.arc(0, 0, r1, 1.5708, 1.5708 - ((SW * clamp(lp, 0, 100)) / 100) * P.arc, true);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  limRect = null;
  if (va > 0.02) {
    ctx.textAlign = 'right';
    ctx.fillStyle = ac(0.92 * va);
    ctx.fillText(ctxPct == null ? 'Contesto n/d' : `Contesto ${Math.round(ctxPct)}%`, -7, -r0 + 4);
    ctx.fillStyle = rgba(lcol, (lim && limitLevel(lp) !== 'ok' ? 1 : 0.92) * va);
    ctx.fillText(llab, -7, r1 + 4);
    if (C.s > 0.9) {
      const w = llab.length * fs * 0.62;
      limRect = [C.x - w - 14, C.y + r1 - 12, C.x + 6, C.y + r1 + 12];
    }
  }
  // righe di lavoro che orbitano (solo mentre lavora)
  if (va > 0.02 && P.work > 0.03) {
    const lines = workLines();
    ctx.textAlign = 'center';
    ctx.font = `${clamp(R * 0.045, 10, 15)}px "Share Tech Mono",ui-monospace,monospace`;
    const ph = (t / 2.4) % 1;
    const base = Math.floor(t / 2.4);
    const yo = outer + 22;
    const xo = narrow ? 0 : R * 0.5;
    [[1, -1], [-1, 1], [-1, -1], [1, 1]].slice(0, narrow ? 2 : Math.min(4, lines.length)).forEach((sg, s) => {
      const px = sg[0] * xo + Math.sin(t * 0.4 + s * 2) * R * 0.08 * (narrow ? 0 : 1);
      const txt = lines[(base + s) % lines.length];
      label((s ? '› ' : '▸ ') + (txt.length > 48 ? txt.slice(0, 47) + '…' : txt), px, sg[1] * yo, P.work * Math.min(1, ph * 5, (1 - ph) * 5) * (s ? 0.6 : 1) * va);
    });
  }
}

function drawCore(t: number, dt: number, R: number): void {
  const bl = P.bloom;
  const lite = theme.reduced;
  const listening = dict.on && !dict.paused;
  const nowAmp = listening ? dict.amp : Math.abs(Math.sin(t * 6.1) * 0.5 + Math.sin(t * 9.7 + 1.3) * 0.3 + (Math.random() - 0.5) * 0.35);
  P.amp += (nowAmp * P.speak - P.amp) * Math.min(1, dt * 14);
  const pulse = 1 + P.breathe * Math.sin(t * 1.3) * 0.04 + P.amp * 0.1 + P.flash * 0.2;
  const br = Math.min(1.4, P.bright + P.flash * 0.6 + P.amp * 0.3 + P.listen * 0.25 + oh * 0.3);
  ctx.save();
  ctx.translate(C.x, C.y);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(bl * 1.4, 0, 1);
  let g: CanvasGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.8 * pulse);
  g.addColorStop(0, ac(0.22 * br));
  g.addColorStop(0.5, ac(0.06 * br));
  g.addColorStop(1, ac(0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.8 * pulse, 0, 6.283);
  ctx.fill();
  const list = lite ? RING_LITE.map((i) => RINGS[i]) : RINGS;
  // deriva lenta (periodi di minuti): velocità, raggio e intensità degli anelli cambiano un po' nel tempo
  RINGS.forEach((rg, i) => (ang[i] += rg.sp * P.speed * dt * drift(t, i, 0.45)));
  for (const rg of list) {
    const i = RINGS.indexOf(rg);
    const wob = drift(t, i + 17, 0.03);
    const rr = R * rg.r * wob * Math.max(0.001, P.rk[i]) * (1 + P.amp * 0.035 * (1 + (i % 2)) + P.flash * 0.02);
    ctx.save();
    ctx.globalAlpha *= clamp(P.rk[i], 0, 1) * clamp(drift(t, i + 31, 0.3), 0.55, 1);
    ctx.rotate(ang[i] + (1 - P.rk[i]) * (i % 2 ? 1.3 : -1.3));
    ctx.strokeStyle = ac(0.55 * Math.min(1, br + 0.2));
    ctx.lineWidth = rg.w;
    ctx.lineCap = 'butt';
    if (rg.t === 'dash') {
      ctx.setLineDash(rg.d!.map((v) => v * (R / 300)));
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, 6.283);
      ctx.stroke();
    } else if (rg.t === 'arc') {
      ctx.beginPath();
      for (const a of rg.arcs!) {
        ctx.moveTo(rr * Math.cos(a[0]), rr * Math.sin(a[0]));
        ctx.arc(0, 0, rr, a[0], a[1]);
      }
      ctx.stroke();
      ctx.lineWidth = rg.w * 4;
      ctx.strokeStyle = ac(0.12);
      ctx.stroke();
    } else if (rg.t === 'seg') {
      const step = 6.283 / rg.n!;
      ctx.beginPath();
      for (let k = 0; k < rg.n!; k++) {
        ctx.moveTo(rr * Math.cos(k * step), rr * Math.sin(k * step));
        ctx.arc(0, 0, rr, k * step, k * step + step * rg.f!);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      const L = R * rg.len!;
      for (let k = 0; k < rg.n!; k++) {
        const a = (k / rg.n!) * 6.283;
        const l = k % 5 === 0 ? L * 2 : L;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(c * rr, s * rr);
        ctx.lineTo(c * (rr + l), s * (rr + l));
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  drawSteps(R, t);
  if (P.flash > 0.02) {
    ctx.strokeStyle = ac(P.flash * 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, R * (0.3 + (1 - P.flash) * 0.7), 0, 6.283);
    ctx.stroke();
  }
  if (P.listen > 0.03)
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.8 + k / 3) % 1;
      ctx.strokeStyle = ac((1 - ph) * 0.4 * P.listen * (0.4 + P.amp));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, R * (0.25 + ph * 0.6), 0, 6.283);
      ctx.stroke();
    }
  const n = lite ? 36 : 150;
  for (let i = 0; i < n; i++) {
    const p = parts[i];
    const v = 0.03 * (1 - P.conv) - 0.35 * P.conv * (0.4 + p.s);
    p.d += v * dt * (0.5 + P.speed * 0.4);
    p.a += p.w * dt * (1 + P.conv * 2.5) * drift(t, 61, 0.5);
    if (p.d < 0.05) {
      p.d = 1.05 + Math.random() * 0.2;
      p.a = Math.random() * 6.283;
    } else if (p.d > 1.25) p.d = 0.12;
    const x = Math.cos(p.a) * p.d * R;
    const y = Math.sin(p.a) * p.d * R;
    const sz = 1 + p.s * 1.2;
    ctx.fillStyle = ac(clamp(0.2 + (1 - p.d) * 0.5 + P.conv * 0.25, 0, 0.9) * Math.min(1, p.d * 4));
    ctx.fillRect(x, y, sz, sz);
  }
  const orR = R * 0.19 * pulse * (0.8 + 0.35 * br);
  g = ctx.createRadialGradient(0, 0, 0, 0, 0, orR * 1.6);
  g.addColorStop(0, `rgba(255,255,255,${Math.min(1, br)})`);
  g.addColorStop(0.25, ac(0.9 * Math.min(1, br + 0.1)));
  g.addColorStop(0.6, ac(0.28 * br));
  g.addColorStop(1, ac(0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, orR * 1.6, 0, 6.283);
  ctx.fill();
  if (R > 50) drawHud(t, R, clamp((C.s - 0.5) * 4, 0, 1) * P.hud);
  ctx.restore();
}

// ---------- ciclo principale ----------

let frames = 0;
/**
 * Anello di avanzamento: un segmento per ogni passo della richiesta (lista delle attività),
 * oppure per ogni thread parallelo se non c'è una lista. Pieno = fatto, pulsante = in corso.
 */
let stepsK = 0;
let monoFont = '';
function drawSteps(R: number, t: number): void {
  type S = { status: 'done' | 'doing' | 'todo' | 'failed' };
  let steps: S[] | null = snap?.steps ?? null;
  if (!steps?.length && snap?.threads?.length) {
    steps = snap.threads.map((th) => ({ status: th.status === 'running' ? 'doing' : th.status === 'done' ? 'done' : 'failed' }));
  }
  stepsK += ((steps?.length ? 1 : 0) - stepsK) * 0.08;
  if (!steps?.length || stepsK < 0.02) return;
  const n = steps.length;
  const rr = R * 0.555;
  const gap = Math.min(0.12, 1.2 / n);
  const seg = 6.283 / n;
  ctx.save();
  ctx.globalAlpha *= stepsK;
  ctx.lineCap = 'round';
  // il primo passo parte in alto e si procede in senso orario
  for (let k = 0; k < n; k++) {
    const a0 = -1.5708 + k * seg + gap / 2;
    const a1 = a0 + seg - gap;
    const st = steps[k].status;
    ctx.beginPath();
    ctx.arc(0, 0, rr, a0, a1);
    ctx.shadowBlur = 0;
    if (st === 'done') {
      ctx.strokeStyle = ac(0.95);
      ctx.lineWidth = 8;
      ctx.shadowColor = ac(0.9);
      ctx.shadowBlur = 14;
    } else if (st === 'doing') {
      ctx.strokeStyle = ac(0.22);
      ctx.lineWidth = 8;
    } else if (st === 'failed') {
      ctx.strokeStyle = 'rgba(255,107,107,.7)';
      ctx.lineWidth = 6;
    } else {
      ctx.strokeStyle = ac(0.3);
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 6]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (st === 'doing') {
      // la parte già fatta del passo in corso avanza piano e pulsa, per dare il senso del lavoro
      const f = 0.15 + 0.7 * ((t * 0.12) % 1);
      ctx.beginPath();
      ctx.arc(0, 0, rr, a0, a0 + (a1 - a0) * f);
      ctx.strokeStyle = ac(0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * 4)));
      ctx.lineWidth = 8;
      ctx.shadowColor = ac(0.9);
      ctx.shadowBlur = 18;
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
  const done = steps.filter((s) => s.status === 'done').length;
  ctx.fillStyle = ac(0.95);
  monoFont ||= getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace';
  ctx.font = `${Math.round(clamp(R * 0.06, 12, 18))}px ${monoFont}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${done}/${n}`, 0, -rr - 14);
  ctx.restore();
}

function loop(ts: number): void {
  frames++;
  const dt = Math.min(0.05, (ts - last) / 1000 || 0.016);
  const t = ts / 1000;
  last = ts;
  const askAtt = attentions.find((a) => a.kind === 'permesso' || a.kind === 'domanda');
  const cs = coreStateFor(snap.activity, askAtt ? askAtt.kind : null, dict.on && immersive);
  const T = STATES[cs];
  const k = 1 - Math.exp(-dt * 3);
  for (const key of Object.keys(T) as (keyof typeof T)[]) P[key] += (T[key] - P[key]) * k;
  P.flash = Math.max(0, P.flash - dt * 1.6);
  const aT = cs === 'domanda' ? AMBER : userAcc;
  const ka = 1 - Math.exp(-dt * 4);
  for (let i = 0; i < 3; i++) acc[i] += (aT[i] - acc[i]) * ka;
  const as = acc.map((v) => Math.round(v)).join(',');
  if (as !== lastAccStr) {
    lastAccStr = as;
    hc = {};
    document.documentElement.style.setProperty('--acc-rgb', as);
    document.documentElement.style.setProperty('--acc', `rgb(${as})`);
  }
  const R0 = baseR();
  const tg = docs ? { x: Math.max(R0 * 0.4, W * 0.13), y: Math.max(R0 * 0.42, H * 0.2), s: 0.35 } : { x: W / 2, y: H / 2, s: 1 };
  const kc = 1 - Math.exp(-dt * 3.2);
  C.x += (tg.x - C.x) * kc;
  C.y += (tg.y - C.y) * kc;
  C.s += (tg.s - C.s) * kc;
  const R = R0 * C.s;
  const uw = Math.min(dict.on ? 520 : 460, W - 16);
  under.style.width = uw + 'px';
  // resta sopra la barra delle applicazioni e la barra degli strumenti in basso
  const uy = Math.min(C.y + R0 * C.s * 0.95 + 8, H - tbB - 72 - under.offsetHeight);
  under.style.transform = `translate(${clamp(C.x - uw / 2, 8, W - uw - 8)}px,${Math.max(8, uy)}px)`;
  growGraph(dt, t);
  stepGraph(t, dt);
  stepThreads(t);
  gA += ((docs ? 0.42 : 1) - gA) * (1 - Math.exp(-dt * 3));
  const mo = R0 * C.s * 0.95 + 8 + (askEl.classList.contains('on') ? 130 : dict.on ? Math.max(72, vbox.offsetHeight + 70) : 46);
  micEl.style.transform = `translate(${C.x}px,${C.y + mo - 22}px)`;
  const lis = dict.on;
  const ht = lis ? (dict.paused ? 'Clic per riprendere · Invio invia · Esc annulla' : 'Clic o Spazio per inviare · Esc annulla') : 'Clic o Spazio per parlare';
  if (hint.textContent !== ht) hint.textContent = ht;
  hint.classList.toggle('on', immersive && (oHov || lis));
  oh += ((oHov ? 1 : 0) - oh) * (1 - Math.exp(-dt * 10));
  const hr = Math.max(20, R * 0.2 + 8);
  orb.style.transform = `translate(${C.x - hr}px,${C.y - hr}px)`;
  orb.style.width = orb.style.height = hr * 2 + 'px';
  ctx.clearRect(0, 0, W, H);
  if (!immersive && X.x <= 0) {
    running = false;
    return;
  }
  const gk = 0.8 + 0.2 * P.gs;
  ctx.save();
  ctx.translate(C.x, C.y);
  ctx.scale(gk, gk);
  ctx.translate(-C.x, -C.y);
  drawGraph(t, gA * P.gs);
  ctx.restore();
  drawCore(t, dt, R);
  ctx.save();
  ctx.translate(C.x, C.y);
  ctx.scale(gk, gk);
  ctx.translate(-C.x, -C.y);
  drawThreads(t, R);
  ctx.restore();
  requestAnimationFrame(loop);
}

function start(): void {
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }
}

function resize(): void {
  W = innerWidth;
  H = innerHeight;
  dpr = Math.min(devicePixelRatio || 1, theme?.reduced ? 1.25 : 2);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const r = $('#tools').getBoundingClientRect();
  toolsRect = r.width ? [r.left - 26, r.top - 26, r.right + 26, r.bottom + 26] : null;
  layout();
  start();
}

// ---------- avvio ----------

let lastCaption = 0;

function applySettings(s: Settings): void {
  settings = s;
  renderVoiceBtn();
  theme = applyTheme(s);
  userAcc = [...theme.accent] as RGB;
  resize();
}

async function init(): Promise<void> {
  const d = await api().initial();
  snap = d.snapshot;
  attentions = d.attention ? [d.attention] : [];
  applySettings(d.settings);
  lastCaption = snap.caption?.id ?? 0;
  syncThreads(snap.threads);
  applyGraph(d.graph);
  syncCards(d.artifacts);
  onMode(d.mode);
  new ResizeObserver(resize).observe(document.body);
  api().on('state', ((s: AppSnapshot) => {
    snap = s;
    syncThreads(s.threads);
    renderAttentions();
    if (immersive && s.caption && s.caption.id !== lastCaption) {
      lastCaption = s.caption.id;
      say(firstSentences(s.caption.text), 8000, true);
    }
    if (immersive && s.activity === 'errore' && s.error) say(s.error, 6000);
  }) as never);
  api().on('attention', ((p: { all: Attention[] }) => {
    attentions = p.all;
    renderAttentions();
  }) as never);
  api().on('graph', ((p: GraphPatch) => applyGraph(p)) as never);
  api().on('artifacts', ((ev: ArtifactsEvent) => {
    syncCards(ev.list);
    if (ev.show && immersive) showDocs(ev.focus);
  }) as never);
  api().on('settings', applySettings as never);
  api().on('mode', onMode as never);
  api().on('voiceToggle', (() => {
    if (immersive) toggleVoice();
  }) as never);
  api().on('toast', ((p: { text: string }) => toast(p.text)) as never);
}

// Stato interno letto dall'autodiagnosi.
(window as unknown as { __isolaDiag: () => unknown }).__isolaDiag = () => ({ immersive, x: X.x, running, frames, W, H, canvas: [cv.width, cv.height], ovOn: ov.classList.contains('on'), reduced: theme?.reduced, bloom: P.bloom, hud: P.hud });

void init();
