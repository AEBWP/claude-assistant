import { describe, expect, it } from 'vitest';
import { cleanWhisper, collapseRepeats, commit, emptyTranscript, finalText, joinSpace, setPartial, userEdit } from '../src/core/transcript';

describe('transcript', () => {
  it('sostituisce il testo parziale', () => {
    let s = setPartial(emptyTranscript(), 'ciao');
    expect(s.text).toBe('ciao');
    s = setPartial(s, 'ciao come stai');
    expect(s.text).toBe('ciao come stai');
    s = commit(s);
    s = setPartial(s, 'bene');
    expect(s.text).toBe('ciao come stai bene');
  });
  it('rispetta le modifiche manuali e riprende dal cursore', () => {
    let s = commit(setPartial(emptyTranscript(), 'apri il file'));
    s = userEdit(s, 'apri il file report.md', 22);
    s = setPartial(s, 'e riassumilo');
    expect(s.text).toBe('apri il file report.md e riassumilo');
    s = userEdit(s, 'X ' + s.text, 0);
    s = setPartial(s, 'per favore');
    expect(s.text.startsWith('per favore X')).toBe(true);
  });
  it('non aggiunge spazi prima della punteggiatura', () => {
    expect(joinSpace('ciao', ', poi')).toBe(', poi');
    expect(joinSpace('ciao ', 'poi')).toBe('poi');
    expect(joinSpace('ciao', 'poi')).toBe(' poi');
  });
  it('pulisce il testo finale', () => {
    expect(finalText({ text: '  ciao  \n mondo ', anchor: 0, partialLen: 0 })).toBe('ciao\n mondo');
  });
  it('scarta le allucinazioni tipiche', () => {
    expect(cleanWhisper('[Musica]')).toBe('');
    expect(cleanWhisper('Sottotitoli a cura di QTSS')).toBe('');
    expect(cleanWhisper('Apri il  browser')).toBe('Apri il browser');
  });
});

describe('collapseRepeats', () => {
  it('toglie i cicli di Whisper', () => {
    expect(collapseRepeats('primo il mio primo il mio primo il mio primo il mio')).toBe('primo il mio');
    expect(collapseRepeats('ok ok ok va bene')).toBe('ok va bene');
    expect(collapseRepeats('Ciao, come stai? Bene bene.')).toBe('Ciao, come stai? Bene bene.');
  });
});
