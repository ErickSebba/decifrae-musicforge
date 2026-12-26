/**
 * Troca de tom da cifra (etapa 1c). Puro. O texto da música nunca muda: guarda-se só a
 * distância em semitons, e os acordes são transpostos na hora de mostrar. Voltar ao tom
 * escrito é exato, sem erro de grafia acumulado.
 */

import { parseChord, type ChordOptions } from "./chord";
import { songChords, type ChordSheet, type PlacedChord } from "./chord-sheet";
import { pitchClassOf } from "./note-utils";

const MAJOR_KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR_KEYS = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
const FLAT_KEYS = new Set(["F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"]);
const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const LETTERS = "CDEFGAB";

/** Maior mudança de tom, para cima ou para baixo. */
export const TRANSPOSE_MAX = 11;

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** Tom a `semitones` de distância, com o nome usual ("G" + 1 → "Ab"; "Em" + 2 → "F#m"). */
export function shiftKey(key: string, semitones: number): string {
  if (mod12(semitones) === 0) return key;
  const minor = key.endsWith("m");
  const names = minor ? MINOR_KEYS : MAJOR_KEYS;
  return names[mod12(pitchClassOf(minor ? key.slice(0, -1) : key) + semitones)];
}

/**
 * Tom em que os acordes estão escritos: a forma do capotraste, o tom informado ou, sem
 * nenhum dos dois, o primeiro acorde. null = música sem acorde legível.
 */
export function writtenKey(sheet: ChordSheet, informed: string | null): string | null {
  if (sheet.shapeKey) return sheet.shapeKey;
  if (informed) return informed;
  const first = songChords(sheet).find((c) => c.chord)?.chord;
  if (!first) return null;
  return first.root + (first.tones.some((t) => t.degree === "b3") ? "m" : "");
}

/** Leva a nota do tom `from` para `to` mantendo o grau: em G→A, F# (7º) vira G# (7º). */
function shiftNote(note: string, from: string, to: string, semitones: number): string {
  const pitch = mod12(pitchClassOf(note) + semitones);
  const steps = LETTERS.indexOf(to[0]) - LETTERS.indexOf(from[0]);
  const letter = LETTERS[(LETTERS.indexOf(note[0]) + steps + 7) % 7];
  const accidental = mod12(pitch - pitchClassOf(letter) + 6) - 6;
  if (accidental === 0) return letter;
  if (accidental === 1) return `${letter}#`;
  if (accidental === -1) return `${letter}b`;
  // Dobrado sustenido ou bemol não serve para tocar: usa o nome simples.
  return (FLAT_KEYS.has(to) ? FLAT_NAMES : SHARP_NAMES)[pitch];
}

/** Transpõe a cifra de um acorde: tônica e baixo mudam, o resto fica como está. */
export function shiftSymbol(symbol: string, from: string, semitones: number): string {
  if (mod12(semitones) === 0) return symbol;
  const to = shiftKey(from, semitones);
  const match = /^([A-G][#b♯♭]?)(.*?)(?:\/([A-G][#b♯♭]?))?$/.exec(symbol);
  if (!match) return symbol;
  const [, root, suffix, bass] = match;
  const move = (note: string) =>
    shiftNote(note.replace("♯", "#").replace("♭", "b"), from, to, semitones);
  return move(root) + suffix + (bass ? `/${move(bass)}` : "");
}

/**
 * Cifra como soa no tom escolhido. A tablatura de violão fica como foi escrita, com os
 * acordes dela: os números das casas não mudam sozinhos.
 */
export function transposeSheet(
  sheet: ChordSheet,
  from: string,
  semitones: number,
  options: ChordOptions = {}
): ChordSheet {
  if (mod12(semitones) === 0) return sheet;
  const move = (placed: PlacedChord): PlacedChord => {
    const symbol = shiftSymbol(placed.symbol, from, semitones);
    return { ...placed, symbol, chord: placed.chord && parseChord(symbol, options) };
  };
  return {
    ...sheet,
    sections: sheet.sections.map((section) => ({
      ...section,
      lines: section.lines.map((line) =>
        line.type === "chords" ? { ...line, chords: line.chords.map(move) } : line
      ),
    })),
  };
}
