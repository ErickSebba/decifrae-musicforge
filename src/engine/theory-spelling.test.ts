import { describe, expect, it } from "vitest";
import {
  bluesScale,
  diatonicTriads,
  majorPentatonic,
  minorPentatonic,
  modeScale,
  naturalMinorScale,
  type ModeId,
} from "./theory-engine";

/**
 * Grafia enarmônica em TODAS as tônicas do seletor (a "regra de ouro" do projeto). O
 * esperado não vem do motor: as menores são a tabela de armaduras escrita à mão, e modos,
 * pentatônicas e blues saem de um oráculo próprio (graus + semitons a partir da tônica).
 */

const TONICS = ["C", "G", "D", "A", "E", "B", "F#", "F", "Bb", "Eb", "Ab", "Db"];
const LETTERS = "CDEFGAB";
const NATURAL: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Nota do grau `degree` (1..7) a `semitones` da tônica: letra pelo grau, acidente pelo resto. */
function spellDegree(tonic: string, degree: number, semitones: number): string {
  const tonicPc = NATURAL[tonic[0]] + (tonic[1] === "#" ? 1 : tonic[1] === "b" ? -1 : 0);
  const letter = LETTERS[(LETTERS.indexOf(tonic[0]) + degree - 1) % 7];
  let accidental = (tonicPc + semitones - NATURAL[letter]) % 12;
  if (accidental > 6) accidental -= 12;
  if (accidental < -6) accidental += 12;
  return letter + (accidental < 0 ? "b".repeat(-accidental) : "#".repeat(accidental));
}

const spellAll = (tonic: string, degrees: [number, number][]) =>
  degrees.map(([degree, semitones]) => spellDegree(tonic, degree, semitones));

describe("menor natural nas 12 tônicas (tabela de armaduras)", () => {
  const MINOR: Record<string, string> = {
    C: "C D Eb F G Ab Bb",
    G: "G A Bb C D Eb F",
    D: "D E F G A Bb C",
    A: "A B C D E F G",
    E: "E F# G A B C D",
    B: "B C# D E F# G A",
    "F#": "F# G# A B C# D E",
    F: "F G Ab Bb C Db Eb",
    Bb: "Bb C Db Eb F Gb Ab",
    Eb: "Eb F Gb Ab Bb Cb Db",
    Ab: "Ab Bb Cb Db Eb Fb Gb",
    Db: "Db Eb Fb Gb Ab Bbb Cb",
  };

  it.each(Object.entries(MINOR))("%s menor = %s", (tonic, notes) => {
    expect(naturalMinorScale(tonic)).toEqual(notes.split(" "));
  });
});

describe("modos nas 12 tônicas", () => {
  /** Semitons dos graus 1..7 de cada modo. */
  const MODE_SEMITONES: Record<ModeId, number[]> = {
    ionian: [0, 2, 4, 5, 7, 9, 11],
    dorian: [0, 2, 3, 5, 7, 9, 10],
    phrygian: [0, 1, 3, 5, 7, 8, 10],
    lydian: [0, 2, 4, 6, 7, 9, 11],
    mixolydian: [0, 2, 4, 5, 7, 9, 10],
    aeolian: [0, 2, 3, 5, 7, 8, 10],
    locrian: [0, 1, 3, 5, 6, 8, 10],
  };

  it.each(Object.entries(MODE_SEMITONES) as [ModeId, number[]][])(
    "%s: letras consecutivas e acidente certo em toda tônica",
    (mode, semitones) => {
      for (const tonic of TONICS) {
        const expected = spellAll(
          tonic,
          semitones.map((s, i) => [i + 1, s])
        );
        expect(modeScale(tonic, mode), `${tonic} ${mode}`).toEqual(expected);
      }
    }
  );
});

describe("pentatônicas e blues nas 12 tônicas", () => {
  it.each(TONICS)("%s: graus e grafia (blue note sempre como #4)", (tonic) => {
    expect(majorPentatonic(tonic)).toEqual(
      spellAll(tonic, [[1, 0], [2, 2], [3, 4], [5, 7], [6, 9]])
    );
    expect(minorPentatonic(tonic)).toEqual(
      spellAll(tonic, [[1, 0], [3, 3], [4, 5], [5, 7], [7, 10]])
    );
    expect(bluesScale(tonic)).toEqual(
      spellAll(tonic, [[1, 0], [3, 3], [4, 5], [4, 6], [5, 7], [7, 10]])
    );
  });
});

describe("cifras do campo harmônico maior nas 12 tônicas", () => {
  const SUFFIXES = ["", "m", "m", "", "", "m", "°"];
  const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

  it.each(TONICS)("%s maior", (tonic) => {
    const expected = MAJOR_SEMITONES.map((s, i) => spellDegree(tonic, i + 1, s) + SUFFIXES[i]);
    expect(diatonicTriads(tonic, "major").map((t) => t.symbol)).toEqual(expected);
  });
});
