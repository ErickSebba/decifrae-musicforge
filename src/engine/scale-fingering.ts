/**
 * Escala em posição (etapa 6c): onde pôr cada nota sem deslizar a mão, com que dedo, e as
 * sequências para estudar. Puro; vale para qualquer afinação.
 */

import { keyToken } from "./bass-line";
import { degreeLabel } from "./chord-fretboard";
import { noteToMidi, pitchClassName, pitchClassOf } from "./note-utils";
import { CLEF_TOKEN, msPerBeat, texBeat, type Clef } from "./rhythm-engine";
import { majorScale, relativeMajorOf } from "./theory-engine";
import type { FretPosition, ScalePlaybackSchedule } from "./theory-tex";

export interface FingeredNote extends FretPosition {
  /** Nome grafado, sem oitava. */
  note: string;
  /** "T", "♭3"... */
  degree: string;
  midi: number;
  /** 1 a 4, do indicador ao mínimo; 0 = corda solta. */
  finger: number;
}

export interface ScalePosition {
  label: string;
  /** Uma oitava, da tônica à tônica. */
  notes: FingeredNote[];
  /** Notas em que a mão precisa abrir uma casa a mais. */
  stretches: number;
}

/** Uma oitava a partir de `start`, com o dedo dado na tônica; null se a mão não alcança. */
function fromFinger(
  scale: readonly string[],
  start: FretPosition,
  finger: number,
  tuning: readonly string[],
  fretCount: number
): Omit<ScalePosition, "label"> | null {
  const low = start.fret === 0 ? 1 : start.fret - finger + 1; // casa do indicador
  if (low < 1) return null;
  const open = tuning.map(noteToMidi);
  /** 0 = sob a mão; 1 = abrindo uma casa; null = fora do alcance. */
  const cost = (string: number, midi: number) => {
    const fret = midi - open[string];
    if (string >= tuning.length || fret < 0 || fret > fretCount) return null;
    if ((fret >= low && fret <= low + 3) || (fret === 0 && low <= 2)) return 0;
    return fret > 0 && (fret === low - 1 || fret === low + 4) ? 1 : null;
  };

  const root = pitchClassOf(scale[0]);
  const notes: FingeredNote[] = [];
  let string = start.stringIndex;
  let stretches = 0;
  for (const [i, note] of [...scale, scale[0]].entries()) {
    const up = i === scale.length ? 12 : (pitchClassOf(note) - root + 12) % 12;
    const midi = open[start.stringIndex] + start.fret + up;
    const here = cost(string, midi);
    const next = cost(string + 1, midi);
    if (here === null && next === null) return null;
    // Entre abrir para cima e recuar uma casa na corda seguinte, recuar é o mais comum.
    if (here === null || (next !== null && here > 0 && next <= here)) string += 1;
    stretches += cost(string, midi)!;
    const fret = midi - open[string];
    notes.push({
      stringIndex: string,
      fret,
      note,
      degree: degreeLabel(scale[0], note),
      midi,
      finger: fret === 0 ? 0 : Math.min(4, Math.max(1, fret - low + 1)),
    });
  }
  return { notes, stretches };
}

/** Posições de uma oitava da escala no braço, da corda mais grave para a mais aguda. */
export function scalePositions(
  scale: readonly string[],
  tuning: readonly string[],
  fretCount = 12
): ScalePosition[] {
  const root = pitchClassOf(scale[0]);
  return tuning.flatMap((openNote, stringIndex) => {
    const first = (root - pitchClassOf(pitchClassName(openNote)) + 12) % 12;
    const frets = [first, first + 12].filter((f) => f <= fretCount);
    return frets.flatMap((fret) => {
      const best = [2, 1, 4]
        .map((finger) => fromFinger(scale, { stringIndex, fret }, finger, tuning, fretCount))
        .filter((p) => p !== null)
        .sort((a, b) => a.stretches - b.stretches)[0];
      if (!best) return [];
      const where = fret === 0 ? "solta" : `casa ${fret}`;
      return [{ ...best, label: `corda ${pitchClassName(openNote)}, ${where}` }];
    });
  });
}

// ---------- Sequências ----------

export type SequenceId = "up" | "upDown" | "thirds" | "threes" | "fours";

export const SEQUENCES: { id: SequenceId; label: string }[] = [
  { id: "up", label: "Subindo" },
  { id: "upDown", label: "Subindo e descendo" },
  { id: "thirds", label: "Saltando uma nota" },
  { id: "threes", label: "Grupos de 3" },
  { id: "fours", label: "Grupos de 4" },
];

/** Ordem em que as `count` notas da posição são tocadas. */
export function sequenceOrder(id: SequenceId, count: number): number[] {
  const up = Array.from({ length: count }, (_, i) => i);
  const groups = (size: number) =>
    up.slice(0, count - size + 1).flatMap((i) => Array.from({ length: size }, (_, k) => i + k));
  switch (id) {
    case "up":
      return up;
    case "upDown":
      return [...up, ...up.slice(0, -1).reverse()];
    case "thirds": // 1-3, 2-4, 3-5... e fecha na oitava
      return [...up.slice(0, count - 2).flatMap((i) => [i, i + 2]), count - 2, count - 1];
    case "threes":
      return groups(3);
    case "fours":
      return groups(4);
  }
}

const noteBeats = (id: SequenceId) => (id === "up" ? 1 : 0.5);

/** Oitava em que o nome soa nessa altura: B# e Cb trocam de oitava em relação ao som. */
const octaveOf = (note: string, midi: number) => (midi - noteToMidi(`${note}0`)) / 12;

export function sequenceSchedule(position: ScalePosition, id: SequenceId, bpm: number): ScalePlaybackSchedule {
  const step = noteBeats(id) * msPerBeat(bpm);
  const notes = sequenceOrder(id, position.notes.length).map((index, i) => {
    const { note, midi } = position.notes[index];
    return { name: note, writtenOctave: octaveOf(note, midi) + 1, timeMs: i * step, durationMs: step };
  });
  return { notes, totalMs: notes.length * step };
}

/** Tom maior com as mesmas notas; na blues, o da pentatônica menor de onde ela vem. */
export function signatureOf(scale: readonly string[]): string {
  const relative = relativeMajorOf(scale[0]);
  return (
    [scale[0], relative, ...scale].find((key) => {
      const notes = majorScale(key);
      return scale.every((n) => notes.includes(n));
    }) ?? relative
  );
}

/** alphaTex em 4/4, com armadura. `fretted` = casa.corda, para a tablatura mostrar esta posição. */
export function sequenceToTex(
  position: ScalePosition,
  id: SequenceId,
  opts: { clef: Clef; tempo: number; tuning: readonly string[]; fretted: boolean }
): string {
  const { clef, tempo, tuning, fretted } = opts;
  const beats = noteBeats(id);
  const perBar = 4 / beats;
  const tokens = sequenceOrder(id, position.notes.length).map((index) => {
    const { note, midi, fret, stringIndex } = position.notes[index];
    const octave = octaveOf(note, midi) + 1 + (clef === "G" ? 1 : 0);
    return texBeat(beats, fretted ? `${fret}.${tuning.length - stringIndex}` : `${note.toLowerCase()}${octave}`);
  });
  while (tokens.length % perBar !== 0) {
    // Fecha o compasso com pausas inteiras onde der.
    const whole = beats < 1 && tokens.length % 2 === 1;
    tokens.push(texBeat(whole ? beats : 1, "r"));
    if (beats < 1 && !whole) tokens.push(""); // a pausa de semínima ocupa dois lugares
  }
  const bars: string[] = [];
  for (let i = 0; i < tokens.length; i += perBar) {
    bars.push(tokens.slice(i, i + perBar).filter(Boolean).join(" "));
  }
  const header = [
    `\\tempo ${tempo}`,
    ...(fretted
      ? [
          `\\tuning ${[...tuning].reverse().map((n) => n.toLowerCase()).join(" ")}`,
          `\\displaytranspose ${clef === "G" ? 24 : 12}`,
        ]
      : []),
    "\\ts 4 4",
    `\\ks ${keyToken(signatureOf(position.notes.slice(0, -1).map((n) => n.note)))}`,
    `\\clef ${CLEF_TOKEN[clef]}`,
  ];
  return `${header.join("\n")}\n.\n${bars.join(" | ")}`;
}
