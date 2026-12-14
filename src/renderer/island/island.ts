// Isola (modalità standard): occhi animati, tre dimensioni, dettatura,
// richieste di attenzione e metà della transizione verso la modalità immersiva.
import '../common/fonts.css';
import { api } from '../common/api';
import { applyTheme, type Theme } from '../common/theme';
import { Dictation } from '../common/dictation';
import { actionText, expressionFor, glowFor, shouldSleep, sizeFor, type Expression } from '../../core/island';
import { clamp, hueShift, rgba, type RGB } from '../../core/colors';
import type { AppSnapshot, Attention, ModeEvent, Settings } from '../../shared/types';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;

const pill = $('#pill');
const eyeBtn = $<HTMLButtonElement>('.peyes');
const eyeCv = $<HTMLCanvasElement>('.peyes canvas');
const eg = eyeCv.getContext('2d')!;
const pst = $('.isst');
const pact = $('.pact');
const pbar = $('.pbar');
const pbarI = $<HTMLElement>('.pbar i');
const pbt = $('.isbt');
const pbd = $('.pbd');
const pbb = $('.pbb');
const ptx = $<HTMLTextAreaElement>('.ptx');
const pstat = $('.pstat');
const ptm = $('.ptm');
const pwL = $<HTMLCanvasElement>('.pwL').getContext('2d')!;
const pwR = $<HTMLCanvasElement>('.pwR').getContext('2d')!;

const AMBER: RGB = [255, 194, 74];
const RED: RGB = [255, 86, 86];

let snap: AppSnapshot;
let settings: Settings;
let theme: Theme;
let attention: Attention | null = null;
let shownAttention = '';

// ---------- espressioni degli occhi ----------

interface ExprParams {
  w: number;
  h: number;
  trk: number;
  ox: number;
  oy: number;
  tilt: number;
  hap: number;
  tint: 0 | 1 | 2;
}
const EX: Record<Expression, ExprParams> = {
  idle: { w: 1, h: 1, trk: 1, ox: 0, oy: 0, tilt: 0, hap: 0, tint: 0 },
  think: { w: 1, h: 0.66, trk: 0, ox: -0.7, oy: -0.85, tilt: 0, hap: 0, tint: 0 },
  work: { w: 1.05, h: 0.6, trk: 0, ox: 0, oy: 0.1, tilt: 0, hap: 0, tint: 0 },
  happy: { w: 1, h: 1, trk: 0.3, ox: 0, oy: 0, tilt: 0, hap: 1, tint: 0 },
  done: { w: 1, h: 1, trk: 0, ox: 0, oy: 0, tilt: 0, hap: 1, tint: 0 },
  ask: { w: 1.2, h: 1.38, trk: 0, ox: 0, oy: 0, tilt: 0, hap: 0, tint: 1 },
  listen: { w: 1.15, h: 1.25, trk: 0.25, ox: 0, oy: 0, tilt: 0, hap: 0, tint: 0 },
  err: { w: 1, h: 0.9, trk: 0, ox: 0, oy: 0.25, tilt: 0.5, hap: 0, tint: 2 },
  sleep: { w: 1.05, h: 0.1, trk: 0, ox: 0, oy: 0.5, tilt: 0, hap: 0, tint: 0 },
};

type Beh = { k: 'lr' | 'tilt' | 'around' | 'down'; t0: number; d: number };
const BEHD = { lr: 2.4, tilt: 2.2, around: 3.6, down: 1.5 };

const E = {
  ex: 'idle' as Expression,
  x0: 0,
  ox: 0,
  oy: 0,
  amp: 0,
  w: 1,
  h: 1,
  trk: 1,
  tilt: 0,
  tintK: [56, 225, 255] as RGB,
  hapL: 0,
  hapR: 0,
  rot: 0,
  big: 0,
  bq: [] as { t: number; d: number }[],
  nextBlink: 3,
  bs: -9,
  bd: 0.17,
  bh: 1,
  bw: 1,
  nextSac: 0,
  sx: 0,
  sy: 0,
  nextIdle: 0,
  beh: null as Beh | null,
  bk: 0,
  popT: -9,
  gl: 0,
  lastAct: '',
  lid: 0,
  s1: 0,
  s2: 0,
  fw: 1,
  fh: 1,
  shx: 0,
  bnc: 0,
};

const now = () => performance.now() / 1000;
const ist = {
  sleeping: false,
  lastAct: now(),
  doneUntil: 0,
  errStart: 0,
  okUntil: 0,
  hov: 0,
  lastMove: 0,
  mx: -1,
  my: -1,
  size: 's',
  last: 0,
};

/** Transizione verso la modalità immersiva: 0 = isola, 1 = immersiva. */
const X = { x: 0, dir: 0, raf: 0, last: 0 };

function wake(): void {
  const n = now();
  ist.lastAct = n;
  if (ist.sleeping) {
    ist.sleeping = false;
    E.bq = [
      { t: n, d: 0.13 },
      { t: n + 0.26, d: 0.13 },
      { t: n + 0.52, d: 0.13 },
    ];
  }
}

function beh(k: Beh['k']): void {
  E.beh = { k, t0: now(), d: BEHD[k] };
}

// ---------- dettatura ----------

const amps: number[] = Array(40).fill(0);
const dict = new Dictation(
  ptx,
  {
    onPause: (p) => {
      pill.classList.toggle('paused', p);
      sizeTa();
    },
    onChange: () => sizeTa(),
    onStatus: (t) => {
      pstat.textContent = t;
      pill.classList.toggle('stat', !!t);
      sizeTa();
    },
    onAmp: () => undefined,
  },
  () => ({ language: settings.voiceLanguage, model: settings.whisperModel }),
);

function sizeTa(): void {
  const max = 160;
  ptx.style.height = 'auto';
  const sh = ptx.scrollHeight;
  const h = Math.min(sh, max);
  ptx.style.height = h + 'px';
  if (!dict.paused && ptx !== document.activeElement) ptx.scrollTop = ptx.scrollHeight;
  ptx.classList.toggle('fade', sh > max && ptx.scrollTop > 2);
  const extra = (dict.paused && dict.mic) || pill.classList.contains('stat') ? 16 : 0;
  pill.style.setProperty('--rh', 40 + h + 12 + extra + 'px');
}

async function startVoice(): Promise<void> {
  if (dict.on) return;
  wake();
  E.popT = now();
  pill.classList.remove('paused', 'stat', 'typing');
  pill.classList.add('rec');
  sizeTa();
  await dict.start();
}

/** Modalità standard: si scrive a mano; il microfono si accende con il suo pulsante. */
function startTyping(): void {
  if (dict.on) {
    ptx.focus();
    return;
  }
  wake();
  E.popT = now();
  pill.classList.remove('paused', 'stat');
  pill.classList.add('rec', 'typing');
  dict.startTyping();
  sizeTa();
  ptx.focus();
}

async function micToggle(): Promise<void> {
  if (!dict.on) return void startVoice();
  if (!dict.mic) {
    pill.classList.remove('typing');
    sizeTa();
    await dict.startMic();
  } else if (dict.paused) dict.resume();
  else dict.pause();
}

function cancelVoice(): void {
  if (!dict.on) return;
  dict.cancel();
  pill.classList.remove('rec', 'paused', 'stat', 'typing');
  ptx.blur();
}

function fly(el: HTMLElement, txt: string, to: [number, number]): void {
  const r = el.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'fly';
  f.textContent = txt;
  Object.assign(f.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', maxHeight: r.height + 'px', overflow: 'hidden', textAlign: 'left', font: '400 13px/20px var(--font)' });
  document.body.appendChild(f);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      f.style.transform = `translate(${to[0] - (r.left + r.width / 2)}px,${to[1] - (r.top + r.height / 2)}px) scale(.04)`;
      f.style.opacity = '0';
    }),
  );
  setTimeout(() => f.remove(), 760);
}

function toast(text: string, x = innerWidth / 2, y = 96): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

async function sendVoice(): Promise<void> {
  if (!dict.on) return;
  pstat.textContent = '';
  const txt = await dict.finish();
  if (!txt) {
    cancelVoice();
    return;
  }
  const er = eyeBtn.getBoundingClientRect();
  fly(ptx, txt, [er.left + er.width / 2, er.top + er.height / 2]);
  pill.classList.remove('rec', 'paused', 'stat', 'typing');
  ptx.blur();
  ptx.value = '';
  setTimeout(() => toast('Inviato · Claude ci lavora'), 600);
  snap = { ...snap, activity: 'pensa' };
  await api().sendPrompt(txt);
}

const toggleVoice = () => (dict.on ? (!dict.mic ? void micToggle() : dict.paused ? dict.resume() : void sendVoice()) : void startVoice());

ptx.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void sendVoice();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancelVoice();
  }
});
$('.psend').addEventListener('click', (e) => {
  e.stopPropagation();
  void sendVoice();
});
$('.pmic').addEventListener('click', (e) => {
  e.stopPropagation();
  void micToggle();
});
$('.pcan').addEventListener('click', (e) => {
  e.stopPropagation();
  cancelVoice();
});
addEventListener('keydown', (e) => {
  if (!dict.on || (e.target as HTMLElement).closest?.('textarea')) return;
  if (e.key === 'Escape') cancelVoice();
  else if (e.key === 'Enter') {
    e.preventDefault();
    void sendVoice();
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) ptx.focus();
});

// ---------- richieste di attenzione (dimensione grande) ----------

function threadColor(hue: number | undefined): string {
  return rgba(hue == null ? theme.accent : hueShift(theme.accent, hue), 1);
}

function renderAttention(): void {
  const a = attention && !snap.immersive && X.x === 0 ? attention : null;
  const key = a ? a.id : '';
  if (key === shownAttention) return;
  shownAttention = key;
  if (!a) return;
  wake();
  pbb.textContent = '';
  pbt.textContent = '';
  const dot = document.createElement('i');
  const ttl = document.createElement('span');
  pbt.append(dot, ttl);
  ttl.textContent = a.title;
  const amber = a.kind === 'permesso' || a.kind === 'domanda';
  dot.style.setProperty('--c', a.threadHue != null ? threadColor(a.threadHue) : amber ? rgba(AMBER, 1) : a.kind === 'errore' ? rgba(RED, 1) : threadColor(undefined));
  pbd.textContent = a.body;
  a.options.forEach((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = o;
    if (i === 0) b.className = 'pri';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      void api().answer(a.id, o);
      if (o !== 'Nega' && o !== 'Non ora' && o !== 'Dopo' && o !== 'Chiudi') ist.okUntil = now() + 1.3;
    });
    pbb.appendChild(b);
  });
  pill.classList.remove('rec');
  // altezza: titolo + testo (fino a 3 righe) + pulsanti
  requestAnimationFrame(() => {
    const lines = Math.min(3, Math.max(1, Math.round(pbd.scrollHeight / 18)));
    pill.style.setProperty('--lh', Math.min(176, 118 + lines * 18) + 'px');
  });
}

// ---------- ciclo di animazione ----------

function expr(t: number): Expression {
  const activity = snap.activity;
  return expressionFor({
    activity,
    attention: attention && !snap.immersive ? attention.kind : null,
    listening: dict.on,
    transitioning: X.x > 0 && X.x < 1,
    errorActive: activity === 'errore',
    doneActive: ist.doneUntil > t || ist.okUntil > t,
    sleeping: ist.sleeping,
    hovered: ist.hov > t,
  });
}

// ---------- bordo gommoso all'hover ----------
const pin = $<HTMLElement>('.pin');
const G = { inT: -9, x: 0.5, live: false };
const BR: Record<string, number> = { s: 14, m: 26, l: 28 };
const GOO_END = 4;
/**
 * Un'onda che parte dal punto in cui entra il mouse e corre lungo il bordo:
 * ampia e lenta, rallenta e si smorza fino a fermarsi. L'isola non si sposta.
 */
function wave(u: number, t: number): number {
  const d = Math.abs(G.x - u);
  const tau = t - G.inT - d * 0.45;
  if (tau < 0) return 0;
  const a = (1 - 0.35 * d) * Math.exp(-tau * 1.15) * Math.min(1, tau / 0.08);
  const ph = 2 * Math.PI * (0.45 * tau + (1.6 * (1 - Math.exp(-1.2 * tau))) / 1.2);
  return a * Math.sin(ph);
}
function gooTick(t: number): void {
  const age = t - G.inT;
  if (theme.reduced || X.x > 0 || age > GOO_END) {
    if (G.live) {
      G.live = false;
      pill.classList.remove('goo');
      pin.style.clipPath = '';
    }
    return;
  }
  const w = pin.clientWidth;
  const h = pin.clientHeight;
  if (w < 4 || h < 4) return;
  if (!G.live) {
    G.live = true;
    pill.classList.add('goo');
  }
  const br = Math.min(h, pill.classList.contains('rec') ? 26 : pill.classList.contains('sent') ? 24 : BR[ist.size] ?? 14);
  const A = Math.min(6, Math.max(3.5, h * 0.14)); // escursione del bordo basso, in px
  const l = wave(0, t);
  const r = wave(1, t);
  const rxL = Math.max(4, br * (1 + 0.9 * l));
  const rxR = Math.max(4, br * (1 + 0.9 * r));
  const ryL = br;
  const ryR = br;
  // il bordo basso: solo verso l'interno, così non serve spazio fuori dall'isola
  const dy = (u: number) => A * (wave(u, t) - 1) * 0.5 * Math.min(1, (t - G.inT) / 0.15) * Math.exp(-Math.max(0, age - 3) * 2);
  const pts: string[] = [];
  const P = (x: number, y: number) => pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  P(0, 0);
  P(w, 0);
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * (Math.PI / 2);
    const x = w - rxR + rxR * Math.cos(th);
    const y = h - ryR + ryR * Math.sin(th);
    P(x, y + dy(x / w) * Math.sin(th));
  }
  const M = 24;
  for (let i = 1; i < M; i++) {
    const x = w - rxR - ((w - rxR - rxL) * i) / M;
    P(x, h + dy(x / w));
  }
  for (let i = 0; i <= N; i++) {
    const th = Math.PI / 2 + (i / N) * (Math.PI / 2);
    const x = rxL + rxL * Math.cos(th);
    const y = h - ryL + ryL * Math.sin(th);
    P(x, y + dy(x / w) * Math.sin(th));
  }
  pin.style.clipPath = `polygon(${pts.join(',')})`;
}

function loop(ts: number): void {
  const dt = Math.min(0.05, (ts - ist.last) / 1000 || 0.016);
  ist.last = ts;
  const t = now();
  const rd = theme.reduced;
  renderAttention();
  const idleFor = t - ist.lastAct;
  if (!ist.sleeping && shouldSleep(snap.activity, attention?.kind ?? null, dict.on, idleFor)) ist.sleeping = true;
  if (snap.activity !== 'attesa') ist.lastAct = t;
  const ex = expr(t);
  if (ex !== E.ex) {
    E.ex = ex;
    E.x0 = t;
    if (ex !== 'idle') E.beh = null;
  }
  const age = t - E.x0;
  const att = attention && !snap.immersive ? attention : null;
  const sz = X.x > 0 ? 's' : att ? 'l' : sizeFor({ activity: snap.activity, attention: null, listening: dict.on, transitioning: false, errorActive: ex === 'err', doneActive: ist.doneUntil > t, sleeping: ist.sleeping, hovered: ist.hov > t }, ex);
  if (sz !== ist.size) {
    ist.size = sz;
    pill.dataset.size = sz;
  }
  const st = att ? att.title : ex === 'listen' ? 'Ascolto…' : ex === 'err' ? 'Errore' : ex === 'sleep' ? 'In pausa' : { attesa: 'In attesa', pensa: 'Penso…', lavora: 'Lavoro', parla: 'Rispondo', errore: 'Errore' }[snap.activity];
  if (pst.textContent !== st) pst.textContent = st;
  const running = snap.threads.filter((x) => x.status === 'running').length;
  const ac2 = actionText(snap.activity, snap.action || (snap.activity === 'lavora' && running ? `${running} thread al lavoro` : ''), ex, snap.threads.length);
  if (pact.textContent !== ac2) pact.textContent = ac2;
  const ind = snap.progress == null && (snap.activity === 'lavora' || snap.activity === 'pensa' || snap.activity === 'parla');
  pbar.classList.toggle('ind', ind);
  pbarI.style.width = (snap.progress ?? (ex === 'done' ? 1 : 0)) * 100 + '%';
  pill.dataset.x = ex;
  const gl = glowFor(ex, ex === 'err' ? t - ist.errStart : 0);
  if ((pill.dataset.gl ?? '') !== gl) {
    if (gl) pill.dataset.gl = gl;
    else delete pill.dataset.gl;
  }
  // parametri degli occhi con smorzamento esponenziale
  const T = EX[ex];
  const k = rd ? 1 - Math.exp(-dt * 40) : 1 - Math.exp(-dt * 9);
  E.w += (T.w - E.w) * k;
  E.h += (T.h - E.h) * k;
  E.trk += (T.trk - E.trk) * k;
  E.tilt += (T.tilt - E.tilt) * k;
  E.hapR += (T.hap - E.hapR) * k;
  E.hapL += ((ex === 'done' && !rd && age < 0.9 ? 0 : T.hap) - E.hapL) * k;
  const tint = [theme.accent, AMBER, RED][T.tint];
  for (let i = 0; i < 3; i++) E.tintK[i] += (tint[i] - E.tintK[i]) * k;
  // micro-saccadi e comportamenti spontanei
  const lively = ex === 'idle' || ex === 'listen' || ex === 'ask' || ex === 'happy';
  if (!rd && lively && t > E.nextSac) {
    E.nextSac = t + 0.5 + Math.random() * 1.2;
    E.sx = (Math.random() - 0.5) * 0.3;
    E.sy = (Math.random() - 0.5) * 0.22;
  } else if (rd || !lively) E.sx = E.sy = 0;
  if (!E.nextIdle) E.nextIdle = t + 6 + Math.random() * 9;
  if (!rd && ex === 'idle' && !E.beh && t > E.nextIdle && t - ist.lastMove > 2.5 && !dict.on) beh((['lr', 'tilt', 'around', 'down'] as const)[(Math.random() * 4) | 0]);
  let bx = 0;
  let by = 0;
  let brot = 0;
  let bbig = 0;
  let bsq = 0;
  let bk = 0;
  if (E.beh) {
    const u = (t - E.beh.t0) / E.beh.d;
    if (u >= 1 || rd) {
      E.beh = null;
      E.nextIdle = t + 6 + Math.random() * 9;
    } else {
      const env = Math.min(1, u * 6, (1 - u) * 6);
      const s = Math.sin(u * Math.PI);
      bk = 1;
      if (E.beh.k === 'lr') bx = u < 0.12 ? 0 : u < 0.5 ? -1 : u < 0.88 ? 1 : 0;
      else if (E.beh.k === 'tilt') {
        brot = 0.13 * s;
        bbig = 0.28 * s;
        by = -0.15 * s;
      } else if (E.beh.k === 'around') {
        const a = u * 6.283;
        bx = 0.95 * Math.sin(a) * env;
        by = (-0.45 * Math.cos(a) + 0.1) * env;
      } else {
        by = 0.95 * env;
        bsq = 0.15 * env;
      }
    }
  }
  E.bk += (bk - E.bk) * k;
  E.rot += ((ex === 'ask' && !rd ? 0.09 * Math.sin(t * 1.7) : 0) + brot - E.rot) * k;
  E.big += (bbig - E.big) * k;
  // sguardo: segue il cursore in tutto lo schermo
  let tx = T.ox + bx + E.sx;
  let ty = T.oy + by + E.sy;
  const r = eyeCv.getBoundingClientRect();
  const ecx = r.left + r.width / 2;
  const ecy = r.top + r.height / 2;
  if (ist.mx > -9999 && !rd) {
    const w = E.trk * (1 - E.bk);
    tx += clamp((ist.mx - ecx) / 260, -1, 1) * w;
    ty += clamp((ist.my - ecy) / 180, -1, 1) * w;
  }
  let kl = rd ? 1 - Math.exp(-dt * 40) : 1 - Math.exp(-dt * 7);
  if (ex === 'think' && !rd) {
    tx = -0.7 + 0.4 * Math.sin(t * 0.55) + 0.15 * Math.sin(t * 1.3);
    ty = -0.85 + 0.18 * Math.sin(t * 0.8 + 1);
    kl = 1 - Math.exp(-dt * 3);
  }
  if (ex === 'work' && !rd) {
    // lettura: lo sguardo scorre come su una riga di testo
    const p = (t * 0.85) % 1;
    tx = (p < 0.78 ? -1 + 2 * (p / 0.78) : 1 - 2 * ((p - 0.78) / 0.22)) * 0.85;
    ty = 0.08 + 0.12 * Math.sin(Math.floor(t * 0.85) * 2.3);
    kl = 1 - Math.exp(-dt * 16);
    if (ac2 !== E.lastAct) {
      E.gl = 1;
      E.bq.push({ t: t + 0.05, d: 0.15 });
    }
  }
  E.lastAct = ac2;
  E.gl = Math.max(0, E.gl - dt * 2.2);
  ty -= E.gl * 0.9;
  E.ox += (tx - E.ox) * kl;
  E.oy += (ty - E.oy) * kl;
  // palpebre pesanti prima di dormire
  const eligible = ex === 'idle' && !E.beh;
  const lidT = eligible && !rd ? clamp((idleFor - 20) / 9, 0, 1) : 0;
  E.lid += (lidT - E.lid) * (1 - Math.exp(-dt * 2));
  if (idleFor < 20) E.s1 = E.s2 = 0;
  if (eligible && !rd) {
    if (idleFor > 23 && !E.s1) {
      E.s1 = 1;
      E.bq.push({ t, d: 0.9 });
    }
    if (idleFor > 27 && !E.s2) {
      E.s2 = 1;
      E.bq.push({ t, d: 0.9 });
    }
  }
  // battito di ciglia (a volte doppio)
  if (ex === 'sleep') E.bq.length = 0;
  else if (t > E.nextBlink) {
    E.nextBlink = t + 3 + Math.random() * 3;
    E.bq.push({ t, d: 0.17 });
    if (!rd && Math.random() < 0.22) E.bq.push({ t: t + 0.27, d: 0.15 });
  }
  if (E.bq.length && t >= E.bq[0].t) {
    const b = E.bq.shift()!;
    E.bs = t;
    E.bd = rd ? 0.17 : b.d;
  }
  const bu = (t - E.bs) / E.bd;
  const bl = bu >= 0 && bu < 1 ? Math.sin(bu * Math.PI) : 0;
  E.bh = (1 - bl * 0.93) * (bu > 0.55 && bu < 1 && !rd ? 1 + 0.07 * Math.sin(((bu - 0.55) / 0.45) * Math.PI) : 1);
  E.bw = rd ? 1 : 1 + bl * 0.22;
  // reazioni: passaggio del mouse, sorpresa all'ascolto, scossa d'errore, rimbalzo della domanda
    const pa = t - E.popT;
  const pop = rd || pa > 0.8 ? 0 : Math.exp(-pa * 5.5) * Math.cos(pa * 12);
  E.fw = 1 + 0.35 * pop;
  E.fh = (1 + 0.42 * pop) * (1 - bsq);
  E.shx = ex === 'err' && !rd && age < 1.3 ? Math.sin(age * 55) * 3.5 * Math.exp(-age * 3.2) : 0;
  const ph = (t - E.x0) % 2.2;
  E.bnc = ex === 'ask' && !rd && ph < 0.5 ? Math.sin((ph / 0.5) * Math.PI) * 3.5 : 0;
  E.amp += ((ex === 'listen' && !dict.paused ? dict.amp : 0) - E.amp) * (1 - Math.exp(-dt * 18));
  if (gl === 'listen') pill.style.setProperty('--gamp', E.amp.toFixed(3));
  gooTick(t);
  drawEyes(t, ex, age);
  if (dict.on) drawWave(t);
  requestAnimationFrame(loop);
}

function drawEyes(t: number, ex: Expression, age: number): void {
  const g = eg;
  const c = E.tintK;
  const col = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  g.clearRect(0, 0, 96, 48);
  g.fillStyle = col;
  g.strokeStyle = col;
  g.lineCap = 'round';
  g.shadowColor = col;
  g.shadowBlur = 10;
  const amp = E.amp;
  g.save();
  g.translate(48 + E.shx, 25);
  g.rotate(E.rot);
  g.translate(-48, -25);
  for (const sd of [-1, 1]) {
    const hap = sd < 0 ? E.hapL : E.hapR;
    const bg = sd > 0 ? 1 + E.big : 1 - E.big * 0.35;
    const hb = 22 * E.h * (1 + amp * 0.35) * bg * E.fh * E.bh;
    const lid = E.lid * 0.5;
    const ew = 17 * E.w * E.bw * E.fw * bg;
    const eh = hb * (1 - lid);
    const x = 48 + sd * 17 + E.ox * 6;
    const y = 25 + E.oy * 5 - E.bnc - amp * 2 + (hb * lid) / 2;
    g.save();
    g.translate(x, y);
    g.rotate(sd * E.tilt);
    if (hap < 0.98) {
      g.globalAlpha = 1 - hap;
      const w = ew / 2;
      const h = Math.max(1.6, eh / 2);
      const rr = Math.min(w, h, 8);
      g.beginPath();
      g.moveTo(-w + rr, -h);
      g.arcTo(w, -h, w, h, rr);
      g.arcTo(w, h, -w, h, rr);
      g.arcTo(-w, h, -w, -h, rr);
      g.arcTo(-w, -h, w, -h, rr);
      g.closePath();
      g.fill();
      if (h > 5) {
        g.shadowBlur = 0;
        g.globalAlpha = (1 - hap) * 0.5;
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(-w * 0.3, -h * 0.35, Math.min(2.6, w * 0.3), 0, 6.283);
        g.fill();
        g.fillStyle = col;
        g.shadowBlur = 10;
      }
    }
    if (hap > 0.02) {
      g.globalAlpha = hap;
      g.lineWidth = 3.6;
      g.beginPath();
      g.moveTo(-8, 5);
      g.lineTo(0, -4);
      g.lineTo(8, 5);
      g.stroke();
    }
    g.restore();
  }
  g.restore();
  g.globalAlpha = 1;
  g.shadowBlur = 6;
  if (ex === 'sleep') {
    g.font = 'bold 13px sans-serif';
    const zz = (t * 0.7) % 1;
    g.globalAlpha = 0.9 - zz * 0.6;
    g.fillText('z', 80 + zz * 5, 14 - zz * 7);
    g.globalAlpha = 0.55;
    g.font = 'bold 9px sans-serif';
    g.fillText('z', 72, 20);
  }
  if (ex === 'done' && E.hapR > 0.5) {
    const s = Math.max(0, 1 - age / 1.8);
    const pl = 0.6 + 0.4 * Math.sin(t * 8);
    g.globalAlpha = Math.min(1, 0.35 + s);
    const sx = 84;
    const sy = 9;
    const R2 = (3 + 5 * s) * pl;
    g.beginPath();
    g.moveTo(sx, sy - R2);
    g.quadraticCurveTo(sx, sy, sx + R2, sy);
    g.quadraticCurveTo(sx, sy, sx, sy + R2);
    g.quadraticCurveTo(sx, sy, sx - R2, sy);
    g.quadraticCurveTo(sx, sy, sx, sy - R2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.shadowBlur = 0;
}

let ampTick = 0;
function drawWave(t: number): void {
  if (t - ampTick > 0.07) {
    ampTick = t;
    amps.push(dict.paused ? 0.03 : dict.amp);
    amps.shift();
  }
  const col = rgba(theme.accent, 0.95);
  for (const g of [pwL, pwR]) {
    g.clearRect(0, 0, 72, 26);
    g.fillStyle = col;
  }
  // forma d'onda specchiata ai due lati degli occhi: il presente è vicino agli occhi
  for (let i = 0; i < 14; i++) {
    const a = amps[amps.length - 14 + i];
    const h = 3 + a * 20;
    pwL.fillRect(i * 5 + 1, (26 - h) / 2, 3, h);
    const a2 = amps[amps.length - 1 - i];
    const h2 = 3 + a2 * 20;
    pwR.fillRect(i * 5 + 1, (26 - h2) / 2, 3, h2);
  }
  const el = Math.floor((dict.paused ? dict.pausedAt : t) - dict.startedAt);
  const mm = String(Math.floor(el / 60)).padStart(2, '0') + ':' + String(el % 60).padStart(2, '0');
  if (ptm.textContent !== mm) ptm.textContent = mm;
}

// ---------- transizione verso la modalità immersiva (parte dell'isola) ----------

const xIOB = (u: number) => {
  u = clamp(u, 0, 1);
  const c2 = 1.70158 * 1.525;
  return u < 0.5 ? (Math.pow(2 * u, 2) * ((c2 + 1) * 2 * u - c2)) / 2 : (Math.pow(2 * u - 2, 2) * ((c2 + 1) * (u * 2 - 2) + c2) + 2) / 2;
};

function xGo(d: number): void {
  X.dir = d;
  pill.classList.add('xt');
  if (!X.raf) {
    X.last = performance.now();
    X.raf = requestAnimationFrame(xLoop);
  }
}

function xLoop(ts: number): void {
  const dt = Math.min(0.05, (ts - X.last) / 1000 || 0.016);
  X.last = ts;
  const dur = theme.reduced ? 0.25 : X.dir > 0 ? 1.15 : 0.82;
  X.x = clamp(X.x + (X.dir * dt) / dur, 0, 1);
  xApply();
  if ((X.dir > 0 && X.x >= 1) || (X.dir < 0 && X.x <= 0)) {
    X.raf = 0;
    if (X.x <= 0) {
      pill.style.transform = '';
      pill.style.visibility = '';
      pill.style.opacity = '';
      pill.classList.remove('xt', 'xdet');
      E.bq.push({ t: now() + 0.05, d: 0.17 });
      wake();
    }
    return;
  }
  X.raf = requestAnimationFrame(xLoop);
}

function xApply(): void {
  const x = X.x;
  if (theme.reduced) {
    pill.style.opacity = String(1 - clamp(x * 1.6, 0, 1));
    pill.style.visibility = x >= 0.6 ? 'hidden' : '';
    return;
  }
  // il guscio si schiaccia, poi rientra verso l'alto; gli occhi proseguono nella finestra immersiva
  const hh = pill.offsetHeight || 34;
  let sy = 1;
  let sx = 1;
  let y = 0;
  if (x < 0.14) {
    const s = Math.sin((x / 0.14) * 6.283);
    sy = 1 - (s > 0 ? 0.08 : 0.06) * s;
    sx = 1 + (s > 0 ? 0.04 : -0.02) * s;
  } else y = -(hh + 16) * xIOB((x - 0.14) / 0.4);
  pill.style.transform = `translateX(-50%) translateY(${y.toFixed(2)}px) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  pill.style.visibility = x >= 0.56 ? 'hidden' : '';
  pill.classList.toggle('xdet', x > 0.14);
}

function onMode(m: ModeEvent): void {
  if (m.phase === 'entering' || m.phase === 'immersive') {
    if (dict.on) cancelVoice();
    if (m.phase === 'immersive' && !X.raf) {
      X.x = 1;
      xApply();
    } else xGo(1);
    api().islandMouse(false);
  } else if (m.phase === 'exiting' || m.phase === 'standard') {
    if (m.phase === 'standard' && !X.raf && X.x > 0) {
      X.x = 0;
      xGo(-1);
    } else xGo(-1);
  }
}

// ---------- input ----------

let clickT = 0;
let collapseT = 0;
/** Standard: la casella vuota si richiude solo con un clic fuori dall'isola. */
function collapseIfEmpty(): void {
  clearTimeout(collapseT);
  collapseT = window.setTimeout(() => {
    if (!dict.on || dict.mic || !pill.classList.contains('typing') || ptx.value.trim() !== '') return;
    cancelVoice();
  }, 120);
}
window.addEventListener('blur', collapseIfEmpty);
document.addEventListener('pointerdown', (e) => {
  if (!pill.contains(e.target as Node)) collapseIfEmpty();
});
pill.addEventListener('pointerenter', (e) => {
  ist.hov = Infinity;
  api().islandMouse(true);
  const r = pill.getBoundingClientRect();
  G.x = r.width > 0 ? Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) : 0.5;
  G.inT = now();
});
pill.addEventListener('pointerleave', () => {
  ist.hov = now() + 0.7;
  api().islandMouse(false);
});
const busyTarget = (e: Event) => !!(e.target as HTMLElement).closest('.psend,.pcan,.pmic,.ptx,.pbb');
pill.addEventListener('click', (e) => {
  if (X.x > 0 || busyTarget(e)) return;
  if (attention && !snap.immersive) return;
  clearTimeout(clickT);
  clickT = window.setTimeout(() => {
    if (dict.on) {
      if (!dict.mic) ptx.focus();
      else if (dict.paused) dict.resume();
      else void sendVoice();
    } else startTyping();
  }, 250);
});
pill.addEventListener('dblclick', (e) => {
  if (busyTarget(e) || (attention && !snap.immersive)) return;
  clearTimeout(clickT);
  if (dict.on) cancelVoice();
  void api().setImmersive(true);
});

// ---------- avvio ----------

async function init(): Promise<void> {
  const d = await api().initial();
  snap = d.snapshot;
  settings = d.settings;
  attention = d.attention;
  theme = applyTheme(settings);
  E.tintK = [...theme.accent] as RGB;
  if (d.mode.phase === 'immersive') {
    X.x = 1;
    xApply();
  }
  api().on('state', ((s: AppSnapshot) => {
    const prev = snap.activity;
    snap = s;
    if (s.activity === 'errore' && prev !== 'errore') ist.errStart = now();
    if (s.activity === 'attesa' && prev !== 'attesa' && prev !== 'errore') ist.doneUntil = now() + 3;
    if (s.activity !== 'attesa') wake();
  }) as never);
  api().on('attention', ((p: { current: Attention | null }) => {
    attention = p.current;
    if (attention) wake();
  }) as never);
  api().on('settings', ((s: Settings) => {
    settings = s;
    theme = applyTheme(s);
  }) as never);
  api().on('mode', onMode as never);
  api().on('cursor', ((c: { x: number; y: number }) => {
    if (c.x !== ist.mx || c.y !== ist.my) {
      ist.mx = c.x;
      ist.my = c.y;
      ist.lastMove = now();
      if (X.x === 0) wake();
    }
  }) as never);
  api().on('voiceToggle', (() => {
    if (X.x === 0) toggleVoice();
  }) as never);
  api().on('toast', ((p: { text: string }) => toast(p.text)) as never);
  requestAnimationFrame(loop);
}

void init();

