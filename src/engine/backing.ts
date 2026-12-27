/**
 * Base que toca (etapa 2): transforma os acordes da música em eventos de acorde, baixo e
 * bateria. Puro: tempos em semínimas a partir do início do trecho; quem toca é o
 * useBackingPlayer, com os sons de band.ts.
 */

import type { LineNote } from "./bass-line";
import type { Chord } from "./chord";
import { pitchClassOf } from "./note-utils";
import { beatsPerBar, pulseBeats, type TimeSignature } from "./rhythm-engine";
import type { ChartSection } from "./song-chart";

export type BackingEvent =
  | { beat: number; part: "chord"; midis: number[]; beats: number }
  | { beat: number; part: "bass"; midi: number; beats: number }
  | { beat: number; part: "drums"; hit: "kick" | "snare" | "hat" };

export interface Backing {
  events: BackingEvent[];
  /** Trecho de cada acorde, com a posição dele na música inteira. */
  chords: { index: number; start: number; end: number }[];
  totalBeats: number;
}

const BASS_LOW = 28; // E1, a corda mais grave do baixo de 4
const CHORD_LOW = 52; // E3: acima do baixo, para um não cobrir o outro

const midiFrom = (note: string, low: number) => low + ((pitchClassOf(note) - low) % 12 + 12) % 12;

/** Nota de apoio na região grave: o baixo escrito, se houver barra. */
export const bassMidi = (chord: Chord) => midiFrom(chord.bass ?? chord.root, BASS_LOW);

/** Acorde fechado na região média. A 3ª que o violão omite (D9) também fica de fora aqui. */
export const chordMidis = (chord: Chord) =>
  chord.tones
    .filter((t) => !t.mayBeOmitted)
    .map((t) => midiFrom(t.note, CHORD_LOW))
    .sort((a, b) => a - b);

/** Batida de um compasso, em semínimas. */
function drumBar(ts: TimeSignature): { at: number; hit: "kick" | "snare" | "hat" }[] {
  const bar = beatsPerBar(ts);
  const hats = Array.from({ length: bar * 2 }, (_, i) => ({ at: i / 2, hit: "hat" as const }));
  const at = (hit: "kick" | "snare", ...beats: number[]) => beats.map((b) => ({ at: b, hit }));
  if (ts.unit === 8) return [...at("kick", 0), ...at("snare", bar / 2), ...hats];
  if (ts.count === 3) return [...at("kick", 0), ...at("snare", 1, 2), ...hats];
  return [...at("kick", 0, 2), ...at("snare", 1, 3), ...hats];
}

/** De quanto em quanto o baixo repete a nota: mínima em 4/4, meio compasso em 6/8, inteiro em 3/4. */
const bassStep = (ts: TimeSignature) => (ts.count === 3 ? beatsPerBar(ts) : beatsPerBar(ts) / 2);

/**
 * Monta a base das seções dadas, em sequência. Cada seção começa um compasso novo, mesmo que
 * a anterior não feche. Acorde não entendido fica em silêncio; a bateria continua.
 * `lines` traz, na mesma ordem das seções, a linha do usuário; null = o baixo da base.
 */
export function buildBacking(
  sections: readonly ChartSection[],
  ts: TimeSignature,
  lines: readonly (readonly LineNote[] | null)[] = []
): Backing {
  const bar = beatsPerBar(ts);
  const events: BackingEvent[] = [];
  const chords: Backing["chords"] = [];
  let origin = 0;

  sections.forEach((section, i) => {
    const line = lines[i];
    let at = 0;
    for (const { placed, index, beats } of section.chords) {
      const end = at + beats;
      chords.push({ index, start: origin + at, end: origin + end });
      if (placed.chord) {
        // Repete o ataque na divisão do compasso, nunca no meio dela.
        const strikes = (step: number) => {
          const starts = [at];
          for (let b = (Math.floor(at / step) + 1) * step; b < end; b += step) starts.push(b);
          return starts.map((b, i) => ({ beat: origin + b, beats: (starts[i + 1] ?? end) - b }));
        };
        const midis = chordMidis(placed.chord);
        const midi = bassMidi(placed.chord);
        for (const s of strikes(bar)) events.push({ ...s, part: "chord", midis });
        if (!line) for (const s of strikes(bassStep(ts))) events.push({ ...s, part: "bass", midi });
      }
      at = end;
    }
    for (const { beat, beats, midi } of line ?? []) {
      events.push({ beat: origin + beat, beats, midi, part: "bass" });
    }
    for (let start = 0; start < at; start += bar) {
      for (const { at: b, hit } of drumBar(ts)) {
        if (start + b < at) events.push({ beat: origin + start + b, part: "drums", hit });
      }
    }
    origin += at;
  });
  events.sort((a, b) => a.beat - b.beat);
  return { events, chords, totalBeats: origin };
}

/** Segundos por semínima. Em 6/8 o BPM conta a semínima pontuada, que é o pulso. */
export const secondsPerBeat = (bpm: number, ts: TimeSignature) =>
  60 / bpm / pulseBeats(ts);

/** Cliques da contagem: um compasso, na unidade da fórmula (6/8 conta seis). */
export const countInBeats = (ts: TimeSignature) =>
  Array.from({ length: ts.count }, (_, i) => (i * 4) / ts.unit);
