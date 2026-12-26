import { describe, expect, it } from "vitest";
import { noteToFrequency } from "./audio-engine";
import { noteAtFret, noteToMidi } from "./note-utils";
import { soundingOctave } from "./reading-engine";
import type { Clef } from "./rhythm-engine";
import {
  bluesScale,
  majorPentatonic,
  majorScale,
  minorPentatonic,
  modeScale,
  MODES,
  naturalMinorScale,
} from "./theory-engine";
import {
  phrasePlaybackSchedule,
  phraseToFrettedTex,
  phraseToTex,
  scalePlaybackSchedule,
  scaleToFrettedTex,
  scaleToTex,
  type PhraseStep,
} from "./theory-tex";

/**
 * Partitura, tablatura e som têm de ser a MESMA altura. As alturas são lidas de volta do
 * que o app gera e comparadas com um cálculo próprio (letra + acidente + oitava), pela
 * convenção padrão — Cb4 é um semitom abaixo de C4, a mesma que o AlphaTab usa ao ler.
 */

const BASS = ["E1", "A1", "D2", "G2"];
const TONICS = ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db"];
const NATURAL: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

const SCALES: Record<string, (tonic: string) => string[]> = {
  maior: majorScale,
  "menor natural": naturalMinorScale,
  "pentatônica maior": majorPentatonic,
  "pentatônica menor": minorPentatonic,
  blues: bluesScale,
  ...Object.fromEntries(MODES.map((m) => [m, (tonic: string) => modeScale(tonic, m)])),
};

function midiOf(letter: string, accidental: string, octave: number): number {
  const shift = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  return 12 * (octave + 1) + NATURAL[letter.toLowerCase()] + shift;
}

/** Alturas soantes esperadas: 1ª nota na oitava soante 2, cada uma acima da anterior. */
function expectedSounding(notes: string[]): number[] {
  let previous = -Infinity;
  return notes.map((name) => {
    let midi = midiOf(name[0], name.slice(1), 2);
    while (midi <= previous) midi += 12;
    previous = midi;
    return midi;
  });
}

const fromScore = (tex: string, clef: Clef) =>
  [...tex.matchAll(/:\d+ ([a-g])([#b]?)(\d)/g)].map(
    ([, letter, accidental, octave]) =>
      midiOf(letter, accidental, Number(octave)) - (clef === "G" ? 24 : 12)
  );

const fromTab = (tex: string, openStrings: number[]) =>
  [...tex.matchAll(/:\d+ (\d+)\.(\d)/g)].map(
    ([, fret, string]) => openStrings[openStrings.length - Number(string)] + Number(fret)
  );

const BASS_MIDI = [28, 33, 38, 43]; // E1 A1 D2 G2

const fromPlayback = (notes: string[]) =>
  scalePlaybackSchedule(notes, 90, { startOctave: 3 }).notes.map((n) => {
    const hz = noteToFrequency(n.name, soundingOctave(`${n.name}${n.writtenOctave}`));
    return Math.round(69 + 12 * Math.log2(hz / 440));
  });

const tab = (notes: string[], clef: Clef = "F") =>
  fromTab(scaleToFrettedTex(notes, clef, { tempo: 90, tuning: BASS, startOctave: 3 }), BASS_MIDI);

const ALL = Object.entries(SCALES).flatMap(([kind, build]) =>
  TONICS.map((tonic) => ({ label: `${tonic} ${kind}`, notes: build(tonic) }))
);
/** Acidente duplo não vai pra pauta por decisão (a tela avisa). */
const WRITABLE = ALL.filter(({ notes }) => notes.every((n) => n.length <= 2));
/** Cb e B# cruzam a virada de oitava, o caso mais fácil de errar. */
const crossesOctave = ({ notes }: { notes: string[] }) => notes.some((n) => n === "Cb" || n === "B#");

describe("escalas: partitura, tablatura e som na mesma altura", () => {
  it("a partitura escreve a altura certa em todas as combinações e nas duas claves", () => {
    expect(WRITABLE.length).toBeGreaterThan(120);
    for (const { label, notes } of WRITABLE) {
      for (const clef of ["F", "G"] as const) {
        const tex = scaleToTex(notes, clef, { tempo: 90, startOctave: 3 });
        expect(fromScore(tex, clef), `${label}, clave ${clef}`).toEqual(expectedSounding(notes));
      }
    }
  });

  it("tablatura e som batem com a partitura em toda escala sem Cb/B#", () => {
    for (const { label, notes } of WRITABLE.filter((s) => !crossesOctave(s))) {
      const expected = expectedSounding(notes);
      expect(tab(notes, "F"), `tab F de ${label}`).toEqual(expected);
      expect(tab(notes, "G"), `tab G de ${label}`).toEqual(expected);
      expect(fromPlayback(notes), `som de ${label}`).toEqual(expected);
    }
  });

  it("noteToMidi: Cb4 fica um semitom abaixo de C4", () => {
    expect(noteToMidi("Cb4")).toBe(59);
  });
  it("noteToMidi: B#3 é a mesma altura de C4", () => {
    expect(noteToMidi("B#3")).toBe(60);
  });
  it("som de Eb menor: o Cb não salta uma oitava", () => {
    const notes = naturalMinorScale("Eb");
    expect(fromPlayback(notes)).toEqual(expectedSounding(notes));
  });
  it("tablatura de Eb menor: o Cb não salta uma oitava", () => {
    const notes = naturalMinorScale("Eb");
    expect(tab(notes)).toEqual(expectedSounding(notes));
  });
  it("som de F# lídio: o B# não cai uma oitava", () => {
    const notes = modeScale("F#", "lydian");
    expect(fromPlayback(notes)).toEqual(expectedSounding(notes));
  });
});

describe("afinação é configuração", () => {
  it("baixo de 5 cordas (B0) alcança na tab o que o de 4 cordas recusa", () => {
    const notes = majorScale("C"); // soante a partir de C1, abaixo do E1
    const opts = { tempo: 90, startOctave: 2 };
    expect(() => scaleToFrettedTex(notes, "F", { ...opts, tuning: BASS })).toThrow();

    const tex = scaleToFrettedTex(notes, "F", { ...opts, tuning: ["B0", ...BASS] });
    expect(tex).toContain("\\tuning g2 d2 a1 e1 b0");
    expect(fromTab(tex, [23, ...BASS_MIDI])).toEqual([24, 26, 28, 29, 31, 33, 35]);
  });
});

describe("frases: toda posição do braço", () => {
  it("partitura, tablatura e som repetem a altura clicada, da corda solta à casa 12", () => {
    BASS.forEach((open, stringIndex) => {
      for (let fret = 0; fret <= 12; fret++) {
        const note = noteAtFret(open, fret);
        const step: PhraseStep = { duration: "seminima", note, position: { stringIndex, fret } };
        const expected = [BASS_MIDI[stringIndex] + fret];

        expect(fromScore(phraseToTex([step], "F", 90), "F"), note).toEqual(expected);
        expect(fromScore(phraseToTex([step], "G", 90), "G"), note).toEqual(expected);
        expect(fromTab(phraseToFrettedTex([step], "F", 90, BASS), BASS_MIDI), note).toEqual(expected);

        const [played] = phrasePlaybackSchedule([step], 90).notes;
        const hz = noteToFrequency(played.name, soundingOctave(`${played.name}${played.writtenOctave}`));
        expect(hz, note).toBeCloseTo(440 * 2 ** ((expected[0] - 69) / 12), 6);
      }
    });
  });
});
