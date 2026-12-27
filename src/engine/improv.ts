/**
 * Improviso gravado (etapa 7c). Puro. Guarda-se o que foi tocado (nota, lugar e instante), não o
 * áudio: dá para ouvir de volta, ler as notas e transformar uma volta em linha.
 *
 * O improviso leva junto os acordes da hora da gravação. Mudar a cifra depois não o estraga.
 */

import { buildBacking, secondsPerBeat, type Backing } from "./backing";
import { barCount, type LineBar, type LineNote, type LineStep } from "./bass-line";
import type { ChallengeId, PlacedNote } from "./challenges";
import {
  barRhythms,
  lineChords,
  prepares,
  repeatedRhythm,
  type LineChord,
  type LineReading,
} from "./line-analysis";
import { midiToNoteName } from "./note-utils";
import { beatsPerBar, type TimeSignature } from "./rhythm-engine";
import { FIGURES, type FigureId } from "./rhythm-generator";
import type { ChartChord, ChartSection } from "./song-chart";
import type { FretPosition } from "./theory-tex";

/** Nota como foi tocada; tempos em semínimas a partir do começo da gravação. */
export interface PlayedNote extends FretPosition {
  beat: number;
  beats: number;
  midi: number;
}

export interface Take {
  id: string;
  songId: string;
  createdAt: string;
  /** Nome da seção tocada. */
  section: string;
  /** Acordes de todas as voltas, em sequência, até onde a gravação foi. */
  chords: ChartChord[];
  /** Tamanho de uma volta, em semínimas. */
  lapBeats: number;
  timeSignature: TimeSignature;
  key: string | null;
  /** Tom em que foi tocado, em semitons a partir da cifra. */
  transpose: number;
  bpm: number;
  challenge: ChallengeId;
  notes: PlayedNote[];
}

/** Tudo é lido na divisão de colcheia, a menor figura da linha. */
const GRID = 0.5;

const beatsOf = (chords: readonly ChartChord[]) => chords.reduce((sum, c) => sum + c.beats, 0);
export const takeBeats = (take: Take) => beatsOf(take.chords);

/** As voltas como uma seção só, para tocar e para ler. */
const asSection = (chords: ChartChord[]): ChartSection => ({ name: "", chords, bars: 0, closed: true });

export const repeatChords = (section: ChartSection, laps: number): ChartChord[] =>
  Array.from({ length: laps }, () => section.chords).flat();

/** Acordes que chegaram a soar quando a gravação parou em `beat`. */
export function playedChords(chords: ChartChord[], beat: number): ChartChord[] {
  let start = 0;
  return chords.filter((c) => {
    const heard = start < beat;
    start += c.beats;
    return heard;
  });
}

export const takeChords = (take: Pick<Take, "chords">): LineChord[] => lineChords(asSection(take.chords));

/** Base do improviso. `notes` null = sem baixo nenhum, para o usuário tocar por cima. */
export function takeBacking(
  chords: ChartChord[],
  ts: TimeSignature,
  notes: readonly Pick<LineNote, "beat" | "beats" | "midi">[] | null
): Backing {
  const line = (notes ?? []).map((n) => ({ beat: n.beat, beats: n.beats, midi: n.midi, bar: 0, step: 0 }));
  return buildBacking([asSection(chords)], ts, [line]);
}

export interface TimedNote extends PlacedNote {
  /** Distância até o tempo mais próximo, em semínimas; negativo = antes dele. */
  late: number;
}

/**
 * Notas na divisão de colcheia, para ler e escrever na pauta. Duas notas no mesmo lugar: fica a
 * primeira, e `merged` conta as que saíram.
 */
export function fitToGrid(notes: readonly PlayedNote[], total: number, barLen: number): { notes: TimedNote[]; merged: number } {
  const sorted = [...notes].sort((a, b) => a.beat - b.beat);
  const kept: TimedNote[] = [];
  let merged = 0;
  for (const note of sorted) {
    const beat = Math.min(total - GRID, Math.max(0, Math.round(note.beat / GRID) * GRID));
    if (kept.length > 0 && kept[kept.length - 1].beat >= beat) {
      merged++;
      continue;
    }
    const end = Math.min(total, Math.round((note.beat + note.beats) / GRID) * GRID);
    kept.push({
      ...note,
      beat,
      beats: Math.max(GRID, end - beat),
      late: note.beat - beat,
      bar: Math.floor(beat / barLen),
      step: kept.length,
    });
  }
  // Uma corda por vez: a nota acaba quando a seguinte começa.
  kept.forEach((note, i) => {
    const next = kept[i + 1];
    if (next) note.beats = Math.min(note.beats, next.beat - note.beat);
  });
  return { notes: kept, merged };
}

/** O improviso é lido em colcheias: figuras menores não entram. */
const SOUNDING = (Object.keys(FIGURES) as FigureId[])
  .filter((f) => !FIGURES[f].rest && FIGURES[f].beats % GRID === 0)
  .sort((a, b) => FIGURES[b].beats - FIGURES[a].beats);

/**
 * Compassos escritos a partir das notas. Com `ties`, a nota que não cabe em uma figura ou passa do
 * compasso continua ligada (só para a pauta); sem elas, vale a maior figura e o resto é silêncio.
 */
export function notesToBars(notes: readonly PlacedNote[], ts: TimeSignature, count: number, ties: boolean): LineBar[] {
  const barLen = beatsPerBar(ts);
  const bars: LineBar[] = Array.from({ length: count }, () => []);
  let at = 0;
  const push = (figure: FigureId, rest: Omit<LineStep, "figure">) => {
    bars[Math.floor(at / barLen)].push({ figure, ...rest });
    at += FIGURES[figure].beats;
  };
  const restUntil = (end: number) => {
    while (at < end) {
      const room = Math.min(end - at, barLen - (at % barLen));
      push(room >= 1 ? "pausa-seminima" : "pausa-colcheia", { midi: null, string: null });
    }
  };
  for (const note of notes) {
    restUntil(note.beat);
    const end = note.beat + note.beats;
    for (let first = true; at < end && (first || ties); first = false) {
      const room = Math.min(end - at, barLen - (at % barLen));
      const figure = SOUNDING.find((f) => {
        const { beats } = FIGURES[f];
        return beats <= room && (beats < 3 || Number.isInteger(at)); // longa no contratempo é ruim de ler
      })!;
      push(figure, { midi: note.midi, string: note.stringIndex, ...(first ? {} : { tie: true as const }) });
    }
  }
  // O silêncio depois da última nota não é escrito: compasso incompleto já é silêncio.
  return bars;
}

/** Uma volta do improviso como linha; as notas perto da emenda ficam na volta em que caíram. */
export function lapBars(notes: readonly PlacedNote[], take: Take, lap: number): LineBar[] {
  const from = lap * take.lapBeats;
  const inside = notes
    .filter((n) => n.beat >= from && n.beat < from + take.lapBeats)
    .map((n) => ({ ...n, beat: n.beat - from, beats: Math.min(n.beats, from + take.lapBeats - n.beat) }));
  return notesToBars(inside, take.timeSignature, barCount(take.lapBeats, take.timeSignature), false);
}

/** Voltas tocadas até o fim ou em parte. */
export const lapsOf = (take: Take) => Math.ceil(takeBeats(take) / take.lapBeats);

/** A seção ainda é a que foi tocada: mesmos acordes, durações e tom. */
export const sameSection = (take: Take, section: ChartSection): boolean => {
  const lap = playedChords(take.chords, take.lapBeats);
  return (
    lap.length <= section.chords.length &&
    lap.every((c, i) => c.placed.symbol === section.chords[i].placed.symbol && c.beats === section.chords[i].beats) &&
    beatsOf(section.chords) === take.lapBeats
  );
};

export const msLate = (note: TimedNote, take: Pick<Take, "bpm" | "timeSignature">) =>
  Math.round(note.late * secondsPerBeat(take.bpm, take.timeSignature) * 1000);

/** Atraso escrito: "no tempo", "30 ms antes", "45 ms depois". */
export function describeLate(ms: number): string {
  if (Math.abs(ms) < 10) return "no tempo";
  return `${Math.abs(ms)} ms ${ms < 0 ? "antes" : "depois"}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Diferença que quase não se ouve. */
const CLOSE_MS = 50;

export interface TakeFact {
  label: string;
  text: string;
}

/** O que foi tocado, em frases curtas. Descreve; não há nota nem certo ou errado. */
export function describeTake(take: Take, notes: readonly TimedNote[], merged: number, reading: LineReading): TakeFact[] {
  if (notes.length === 0) return [];
  const barLen = beatsPerBar(take.timeSignature);
  const bars = Math.ceil(takeBeats(take) / barLen);
  const midis = notes.map((n) => n.midi);
  const frets = notes.map((n) => n.fret);
  const [low, high] = [Math.min(...frets), Math.max(...frets)];
  const facts: TakeFact[] = [
    {
      label: "Notas",
      text:
        `${plural(notes.length, "nota", "notas")} em ${plural(bars, "compasso", "compassos")}, ` +
        `de ${midiToNoteName(Math.min(...midis))} a ${midiToNoteName(Math.max(...midis))}, ` +
        (low === high ? `na casa ${low}.` : `entre as casas ${low} e ${high}.`),
    },
  ];

  const starts = new Map<string, number>();
  for (const span of reading.spans) {
    if (!span.chord) continue;
    const first = reading.notes.find((n) => n.beat === span.start);
    const kind = !first
      ? "sem nota na entrada"
      : !first.degree
        ? "em nota de fora"
        : first.degree === "T"
          ? "na tônica"
          : `na ${/\d+$/.exec(first.degree)?.[0]}ª`;
    starts.set(kind, (starts.get(kind) ?? 0) + 1);
  }
  if (starts.size > 0) {
    const list = [...starts].sort((a, b) => b[1] - a[1]).map(([kind, n]) => `${n} ${kind}`);
    facts.push({ label: "Começo dos acordes", text: `${list.join(", ")}.` });
  }

  const outside = reading.notes.flatMap((n, i) => {
    const known = reading.spans.some((s) => s.chord && n.beat >= s.start && n.beat < s.end);
    if (!known || n.degree) return [];
    const next = reading.notes[i + 1];
    return [prepares(n) || (!!next?.degree && Math.abs(next.midi - n.midi) <= 2)];
  });
  if (outside.length > 0) {
    const led = outside.filter(Boolean).length;
    facts.push({
      label: "Fora do acorde",
      text:
        led === outside.length
          ? `${plural(led, "nota, que leva", "notas, e todas levam")} à nota seguinte. As aproximações contam aqui.`
          : `${plural(outside.length, "nota", "notas")}; ${led === 0 ? "nenhuma leva" : led === 1 ? "1 leva" : `${led} levam`} à nota seguinte. As aproximações contam aqui.`,
    });
  }

  const repeats = repeatedRhythm(barRhythms(notes, barLen, bars));
  facts.push({
    label: "Ritmo",
    text: repeats > 0 ? `Um mesmo ritmo aparece em ${repeats} compassos.` : "Nenhum ritmo de duas ou mais notas se repete.",
  });

  const late = notes.map((n) => msLate(n, take));
  const mean = Math.round(late.reduce((a, b) => a + b, 0) / late.length);
  const close = late.filter((ms) => Math.abs(ms) <= CLOSE_MS).length;
  facts.push({
    label: "Tempo",
    text:
      `Em média, ${describeLate(mean)}${Math.abs(mean) < 10 ? "" : " do tempo"}; ` +
      `${close} de ${plural(notes.length, "nota", "notas")} a até ${CLOSE_MS} ms.` +
      (merged > 0
        ? ` ${plural(merged, "nota rápida ficou", "notas rápidas ficaram")} fora da leitura: ela vai até a colcheia.`
        : ""),
  });
  return facts;
}

/** Acorde que soa em `beat` e o próximo, para mostrar enquanto se toca. */
export function chordsAround(chords: readonly LineChord[], beat: number): { now: LineChord | null; next: LineChord | null; left: number } {
  const i = chords.findIndex((c) => beat < c.end);
  if (i === -1) return { now: null, next: null, left: 0 };
  return { now: chords[i], next: chords[i + 1] ?? null, left: chords[i].end - beat };
}

/** Confere um improviso lido do banco. */
export function isTake(value: unknown): value is Take {
  const t = value as Take | null;
  return (
    !!t &&
    Array.isArray(t.chords) &&
    t.chords.length > 0 &&
    t.chords.every((c) => typeof c.placed?.symbol === "string" && c.beats > 0) &&
    t.lapBeats > 0 &&
    t.bpm > 0 &&
    Array.isArray(t.notes) &&
    t.notes.every((n) => [n.beat, n.beats, n.midi, n.stringIndex, n.fret].every(Number.isFinite))
  );
}

/** Teclas físicas por corda, da mais grave para a mais aguda: a primeira de cada fila é a casa inicial. */
const KEY_ROWS = [
  ["KeyZ", "KeyX", "KeyC", "KeyV", "KeyB", "KeyN", "KeyM", "Comma", "Period", "Slash"],
  ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK", "KeyL", "Semicolon"],
  ["KeyQ", "KeyW", "KeyE", "KeyR", "KeyT", "KeyY", "KeyU", "KeyI", "KeyO", "KeyP"],
  ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"],
];

/** Lugar do braço de uma tecla (KeyboardEvent.code); null = tecla sem nota. */
export function keyPosition(code: string, firstFret: number, strings: number, fretCount: number): FretPosition | null {
  for (let row = 0; row < Math.min(strings, KEY_ROWS.length); row++) {
    const column = KEY_ROWS[row].indexOf(code);
    if (column === -1) continue;
    const fret = firstFret + column;
    return fret <= fretCount ? { stringIndex: row, fret } : null;
  }
  return null;
}

