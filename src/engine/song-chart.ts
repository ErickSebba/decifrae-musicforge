/**
 * Duração dos acordes de uma cifra (etapa 1b do ROTEIRO). Puro. A cifra não traz compassos:
 * o app sugere um valor e o usuário ajusta. Só o ajuste é guardado (null = sugestão), então
 * trocar o compasso da música recalcula o que não foi mexido.
 *
 * Durações em semínimas, como no rhythm-engine; a lista segue a ordem de songChords().
 */

import type { ChordSheet, PlacedChord } from "./chord-sheet";
import { beatsPerBar, type TimeSignature } from "./rhythm-engine";

export const SONG_TIME_SIGNATURES: readonly TimeSignature[] = [
  { count: 4, unit: 4 },
  { count: 3, unit: 4 },
  { count: 6, unit: 8 },
];

/** Duração escolhida pelo usuário para cada acorde; null = usar a sugestão. */
export type BeatOverrides = (number | null)[];

export const MAX_CHORD_BEATS = 64;

/** Duração aceita: múltiplo de colcheia, maior que zero. */
export const isValidBeats = (beats: number) =>
  beats > 0 && beats <= MAX_CHORD_BEATS && Number.isInteger(beats * 2);

/**
 * Sugestão para os acordes de UMA seção: 1 compasso cada. Os de passagem duram um tempo da
 * fórmula e saem do compasso do acorde anterior (4/4: "D9 (D4 D)" → 2 + 1 + 1).
 */
export function suggestBeats(chords: PlacedChord[], ts: TimeSignature): number[] {
  const bar = beatsPerBar(ts);
  const unit = 4 / ts.unit;
  const beats: number[] = [];
  for (let i = 0; i < chords.length; ) {
    let end = i + 1;
    while (end < chords.length && chords[end].passing) end++;
    const passing = (end - i - 1) * unit;
    const bars = Math.ceil((passing + unit) / bar);
    beats.push(bars * bar - passing);
    for (let k = i + 1; k < end; k++) beats.push(unit);
    i = end;
  }
  return beats;
}

export interface ChartChord {
  placed: PlacedChord;
  /** Posição na lista da música inteira (a mesma de BeatOverrides). */
  index: number;
  beats: number;
  /** true = duração escolhida pelo usuário. */
  edited: boolean;
}

export interface ChartSection {
  name: string;
  chords: ChartChord[];
  /** Total em compassos; fracionário quando a seção não fecha. */
  bars: number;
  /** false = a seção termina no meio de um compasso: a tela avisa, sem impedir de salvar. */
  closed: boolean;
}

/** Junta cifra, compasso e ajustes. As seções vêm na mesma ordem de `sheet.sections`. */
export function buildSongChart(
  sheet: ChordSheet,
  ts: TimeSignature,
  overrides: BeatOverrides = []
): ChartSection[] {
  let index = 0;
  return sheet.sections.map((section) => {
    const placed = section.lines.flatMap((l) => (l.type === "chords" ? l.chords : []));
    const suggested = suggestBeats(placed, ts);
    const chords = placed.map((chord, i): ChartChord => {
      const own = overrides[index] ?? null;
      return { placed: chord, index: index++, beats: own ?? suggested[i], edited: own !== null };
    });
    const bars = chords.reduce((sum, c) => sum + c.beats, 0) / beatsPerBar(ts);
    return { name: section.name, chords, bars, closed: Number.isInteger(bars) };
  });
}

/**
 * Aplica uma duração à seção inteira; null volta à sugestão. Com valor, os acordes de
 * passagem ficam como estão: são eles que diferem do resto de propósito.
 */
export function setSectionBeats(
  chart: ChartSection[],
  overrides: BeatOverrides,
  sectionIndex: number,
  beats: number | null
): BeatOverrides {
  const total = chart.reduce((sum, s) => sum + s.chords.length, 0);
  const next: BeatOverrides = Array.from({ length: total }, (_, i) => overrides[i] ?? null);
  for (const chord of chart[sectionIndex].chords) {
    if (beats === null || !chord.placed.passing) next[chord.index] = beats;
  }
  return next;
}

/**
 * Leva os ajustes para a cifra editada: acorde que continua na música mantém a duração,
 * acorde novo começa na sugestão. Trocar símbolos sem mudar a quantidade (correção) também
 * mantém.
 */
export function realignBeats(
  before: string[],
  after: string[],
  overrides: BeatOverrides
): BeatOverrides {
  const result: BeatOverrides = after.map(() => null);
  const keep = (from: number, to: number) => (result[to] = overrides[from] ?? null);

  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    keep(start, start);
    start++;
  }
  let endB = before.length;
  let endA = after.length;
  while (endB > start && endA > start && before[endB - 1] === after[endA - 1]) {
    keep(--endB, --endA);
  }

  const rows = endB - start;
  const cols = endA - start;
  if (rows === cols) {
    for (let i = 0; i < rows; i++) keep(start + i, start + i);
    return result;
  }

  // Maior subsequência comum do trecho que mudou.
  const common = Array.from({ length: rows + 1 }, () => new Array<number>(cols + 1).fill(0));
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = cols - 1; j >= 0; j--) {
      common[i][j] =
        before[start + i] === after[start + j]
          ? common[i + 1][j + 1] + 1
          : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  for (let i = 0, j = 0; i < rows && j < cols; ) {
    if (before[start + i] === after[start + j]) keep(start + i++, start + j++);
    else if (common[i + 1][j] >= common[i][j + 1]) i++;
    else j++;
  }
  return result;
}
