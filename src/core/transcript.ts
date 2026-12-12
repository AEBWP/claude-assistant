// Modello della dettatura: testo confermato + parte parziale in streaming,
// con modifiche manuali dell'utente. Logica pura e testata.

export interface TranscriptState {
  /** Testo completo mostrato nella casella. */
  text: string;
  /** Posizione in cui la dettatura inserisce il testo. */
  anchor: number;
  /** Lunghezza della parte parziale (non confermata) a partire da anchor. */
  partialLen: number;
}

export const emptyTranscript = (): TranscriptState => ({ text: '', anchor: 0, partialLen: 0 });

/** Unisce due pezzi di testo con uno spazio solo se serve. */
export function joinSpace(before: string, add: string): string {
  if (!add) return '';
  if (!before) return add.replace(/^\s+/, '');
  const needs = !/\s$/.test(before) && !/^[\s.,;:!?)\]]/.test(add);
  return (needs ? ' ' : '') + add.replace(/^\s+/, needs ? '' : '');
}

/** Sostituisce la parte parziale con un nuovo testo provvisorio. */
export function setPartial(s: TranscriptState, partial: string): TranscriptState {
  const before = s.text.slice(0, s.anchor);
  const after = s.text.slice(s.anchor + s.partialLen);
  let p = joinSpace(before, partial.trim());
  if (p && after && !/^[\s.,;:!?)\]]/.test(after) && !/\s$/.test(p)) p += ' ';
  return { text: before + p + after, anchor: s.anchor, partialLen: p.length };
}

/** Conferma la parte parziale corrente: diventa testo fisso. */
export function commit(s: TranscriptState): TranscriptState {
  const a = s.anchor + s.partialLen;
  return { text: s.text, anchor: a, partialLen: 0 };
}

/**
 * L'utente ha modificato il testo a mano: la parte parziale diventa definitiva
 * e la dettatura, alla ripresa, inserirà dal punto del cursore.
 */
export function userEdit(_s: TranscriptState, text: string, caret: number): TranscriptState {
  const c = Math.max(0, Math.min(text.length, caret));
  return { text, anchor: c, partialLen: 0 };
}

/** Pulisce il testo da inviare. */
export function finalText(s: TranscriptState): string {
  return s.text.replace(/[ \t]+\n/g, '\n').trim();
}

/** Rimuove allucinazioni tipiche di Whisper sul silenzio. */
export function cleanWhisper(t: string): string {
  const s = t
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const junk = [
    /^(sottotitoli|sottotitolato)\b.*$/i,
    /^grazie (a tutti )?per (la visione|l'attenzione|aver guardato)\.?$/i,
    /^amara\.org.*$/i,
    /^\.+$/,
    /^thank you\.?$/i,
  ];
  return junk.some((r) => r.test(s)) ? '' : collapseRepeats(s);
}

/**
 * Whisper a volte entra in un ciclo e ripete la stessa frase ("primo il mio primo il mio…").
 * Una sequenza di 1-6 parole ripetuta 3 o più volte di fila viene tenuta una volta sola.
 */
export function collapseRepeats(t: string): string {
  const words = t.split(' ');
  const norm = (w: string) => w.toLowerCase().replace(/[.,;:!?]+$/, '');
  const out: string[] = [];
  let i = 0;
  while (i < words.length) {
    let done = false;
    for (let n = 1; n <= 6 && !done; n++) {
      if (i + n * 3 > words.length) break;
      const unit = words.slice(i, i + n).map(norm).join(' ');
      let reps = 1;
      while (i + (reps + 1) * n <= words.length && words.slice(i + reps * n, i + (reps + 1) * n).map(norm).join(' ') === unit) reps++;
      if (reps >= 3) {
        out.push(...words.slice(i, i + n));
        i += reps * n;
        done = true;
      }
    }
    if (!done) out.push(words[i++]);
  }
  return out.join(' ');
}
