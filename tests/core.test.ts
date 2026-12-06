import { describe, expect, it } from 'vitest';
import { chordName, parseChordSymbol, romanNumeral, spellNote, voiceChord, diatonicTriads } from '../src/lib/music/theory';
import { suggest, CATEGORY_LABELS, type SuggestCategory } from '../src/lib/music/suggest';
import { buildMidi, keySignature } from '../src/lib/midi';
import { encodeWav, wavDuration } from '../src/lib/audio/wav';
import { buildTimeline } from '../src/lib/audio/timeline';
import { baseFileName } from '../src/lib/export';
import { peaksFromWav } from '../src/lib/sync';
import type { ChordEvent, Sketch } from '../src/types';

const ch = (root: number, quality: string, bass: number | null = null): ChordEvent => ({ id: 'x', root, quality, bass, beats: 4, inversion: -1 });

describe('theory', () => {
  it('spells notes by key', () => {
    expect(spellNote(8, 0, 'major')).toBe('Ab');
    expect(spellNote(6, 0, 'major')).toBe('F#');
    expect(spellNote(6, 2, 'major')).toBe('F#');
    expect(spellNote(10, 5, 'major')).toBe('Bb');
    expect(spellNote(1, 9, 'major')).toBe('C#');
    expect(spellNote(8, 9, 'minor')).toBe('G#');
  });
  it('names and parses chords', () => {
    expect(chordName(ch(0, 'maj7'), 0, 'major')).toBe('Cmaj7');
    expect(chordName(ch(7, '', 11), 0, 'major')).toBe('G/B');
    for (const s of ['F#m7', 'Bbmaj7', 'C/E', 'Dm7b5', 'G7sus4', 'Eb6', 'Am(add9)', 'CM7', 'Bø7', 'Gdim7', 'Csus']) {
      expect(parseChordSymbol(s), s).not.toBeNull();
    }
    expect(parseChordSymbol('F#m7')).toEqual({ root: 6, quality: 'm7', bass: null });
    expect(parseChordSymbol('C/E')).toEqual({ root: 0, quality: '', bass: 4 });
    expect(parseChordSymbol('Hx')).toBeNull();
  });
  it('roman numerals', () => {
    expect(romanNumeral(ch(9, 'm7'), 0, 'major')).toBe('vi7');
    expect(romanNumeral(ch(8, ''), 0, 'major')).toBe('bVI');
    expect(romanNumeral(ch(11, 'm7b5'), 0, 'major')).toBe('viiø7');
    expect(romanNumeral(ch(7, '', 11), 0, 'major')).toBe('V/3');
  });
  it('voices chords in range', () => {
    const v = voiceChord({ root: 0, quality: '', inversion: -1 });
    expect(v.length).toBe(3);
    const v1 = voiceChord({ root: 0, quality: '', inversion: 1 });
    expect(v1[0] % 12).toBe(4);
    const lead = voiceChord({ root: 5, quality: '', inversion: -1 }, v);
    const move = lead.reduce((a, x) => a + Math.min(...v.map((y) => Math.abs(x - y))), 0);
    expect(move).toBeLessThanOrEqual(4);
  });
  it('diatonic triads', () => {
    expect(diatonicTriads(0, 'major').map((c) => chordName(c, 0, 'major'))).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim']);
    expect(diatonicTriads(9, 'minor').map((c) => chordName(c, 9, 'minor'))).toEqual(['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G']);
  });
});

describe('suggest', () => {
  it('returns suggestions for every category', () => {
    for (const cat of Object.keys(CATEGORY_LABELS) as SuggestCategory[]) {
      for (const scale of ['major', 'minor'] as const) {
        const list = suggest({ key: 0, scale, prev: ch(7, '7'), prev2: ch(2, 'm7') }, cat);
        expect(list.length, `${cat}/${scale}`).toBeGreaterThan(3);
        const empty = suggest({ key: 0, scale, prev: null, prev2: null }, cat);
        expect(empty.length).toBeGreaterThan(0);
      }
    }
  });
  it('resolves V7 to I first in stable', () => {
    const list = suggest({ key: 0, scale: 'major', prev: ch(7, '7'), prev2: null }, 'stable');
    expect(list[0].name).toBe('C');
  });
  it('after IV suggests V high', () => {
    const list = suggest({ key: 0, scale: 'major', prev: ch(5, ''), prev2: null }, 'stable');
    expect(list.slice(0, 2).map((s) => s.name)).toContain('G');
  });
});

describe('midi', () => {
  it('builds a valid SMF', () => {
    const bytes = buildMidi({
      bpm: 120, timeSig: [4, 4], keySig: keySignature(9, true), title: 'テスト',
      tracks: [{ name: 'Chords', channel: 0, program: 0, notes: [{ start: 0, duration: 4, pitch: 60, velocity: 80 }] }],
      markers: [{ start: 0, text: 'C' }],
    });
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('MThd');
    expect(bytes[9]).toBe(1); // format 1
    expect(bytes[11]).toBe(2); // 2 tracks
    expect(keySignature(9, true)).toEqual({ sf: 0, minor: true });
    expect(keySignature(2, false).sf).toBe(2);
    expect(keySignature(5, false).sf).toBe(-1);
  });
});

describe('wav', () => {
  it('encodes and reads duration', async () => {
    const sr = 48000;
    const data = new Float32Array(sr).map((_, i) => Math.sin(i / 10) * 0.5);
    const blob = encodeWav([data], sr);
    const buf = await blob.arrayBuffer();
    expect(buf.byteLength).toBe(44 + sr * 2);
    expect(wavDuration(buf)).toBeCloseTo(1, 3);
    const peaks = peaksFromWav(buf);
    expect(peaks.length).toBe(120);
    expect(Math.max(...peaks)).toBeGreaterThan(0.45);
  });
});

describe('timeline & filename', () => {
  it('pads to bar length', () => {
    const tl = buildTimeline([ch(0, ''), { ...ch(5, ''), beats: 2 }], [{ id: 'm', pitch: 72, beats: 1 }], [4, 4]);
    expect(tl.lengthBeats).toBe(8);
    expect(tl.chords[1].start).toBe(4);
  });
  it('builds a readable filename', () => {
    const s = { serial: 7, title: 'サビ案: 雨/夜', bpm: 120, musicalKey: 9, scale: 'minor', sectionTag: 'Chorus' } as unknown as Sketch;
    expect(baseFileName(s)).toBe('007_サビ案_雨夜_120bpm_Am_Chorus');
  });
});

import { PROGRESSION_TEMPLATES, GENRES, parseRoman, templateTonic } from '../src/lib/music/progressions';
import { scaleFit } from '../src/lib/music/theory';

describe('progression library', () => {
  it('parses every template and has many per genre', () => {
    expect(PROGRESSION_TEMPLATES.length).toBeGreaterThan(130);
    for (const g of GENRES) expect(PROGRESSION_TEMPLATES.filter((t) => t.genre === g).length, g).toBeGreaterThanOrEqual(6);
    for (const t of PROGRESSION_TEMPLATES) for (const c of t.chords) expect(typeof c[0]).toBe('number');
  });
  it('parses roman numerals', () => {
    expect(parseRoman('IVmaj7')).toEqual([5, 'maj7']);
    expect(parseRoman('bVI')).toEqual([8, '']);
    expect(parseRoman('iiø7')).toEqual([2, 'm7b5']);
    expect(parseRoman('V/7@2')).toEqual([7, '', 2, 11]);
    expect(parseRoman('vi7')).toEqual([9, 'm7']);
    expect(() => parseRoman('XYZ')).toThrow();
  });
  it('maps templates to relative key', () => {
    const minorT = PROGRESSION_TEMPLATES.find((t) => t.scale === 'minor')!;
    expect(templateTonic(minorT, 0, 'major')).toBe(9);
  });
});

describe('scale fit & replacement', () => {
  it('colors out-of-scale chords', () => {
    expect(scaleFit([{ root: 5, quality: 'maj7', bass: null }], 0, 'major').fit).toBe('in');
    expect(scaleFit([{ root: 4, quality: '7', bass: null }], 0, 'major').fit).toBe('out1');
    expect(scaleFit([{ root: 8, quality: '', bass: null }], 0, 'major').fit).toBe('out2');
    expect(scaleFit([{ root: 4, quality: '7', bass: null }], 9, 'minor').fit).toBe('in');
  });
  it('replacement candidates consider the next chord and exclude current', () => {
    const cur = ch(9, 'm');
    const list = suggest({ key: 0, scale: 'major', prev: ch(0, ''), prev2: null, next: ch(7, ''), current: cur }, 'stable');
    expect(list.some((s) => s.name === 'Am')).toBe(false);
    expect(list.slice(0, 3).map((s) => s.name)).toEqual(expect.arrayContaining(['F']));
  });
});

describe('readable spelling', () => {
  it('avoids Cb for non-diatonic bVII in Db, and in F# major', () => {
    expect(spellNote(11, 1, 'major')).toBe('B');
    expect(spellNote(11, 6, 'major')).toBe('B'); // F# メジャーの IV
  });
});
