/**
 * Levadas prontas (etapa 4b): um compasso de ritmo com a função de cada nota. Puro. São
 * originais e simples de propósito: ponto de partida para o usuário mudar.
 */

import { bassMidi } from "./backing";
import { fittingFigure, linePosition, lineRange, tiedTo, type LineBar, type LineStep } from "./bass-line";
import type { Chord } from "./chord";
import {
  landmarkReach,
  lineSpans,
  startTone,
  supportOf,
  suggestApproaches,
  type LineChord,
  type StartTone,
  type Suggestion,
} from "./line-analysis";
import { pitchClassOf } from "./note-utils";
import { beatsPerBar, type TimeSignature } from "./rhythm-engine";
import { FIGURES, type FigureId } from "./rhythm-generator";

/** T, 3ª, 5ª e 8ª do acorde; "a" = aproximação do próximo; "+" e "-" = cerco; null = pausa. */
type GrooveRole = "T" | "3" | "5" | "8" | "a" | "+" | "-" | null;

export interface Groove {
  id: string;
  name: string;
  signature: string;
  steps: [FigureId, GrooveRole][];
}

export const GROOVES: Groove[] = [
  { id: "firme", name: "Firme", signature: "4/4", steps: [["minima", "T"], ["minima", "T"]] },
  {
    id: "pulso", name: "Pulso", signature: "4/4",
    steps: [["seminima", "T"], ["seminima", "T"], ["seminima", "5"], ["seminima", "T"]],
  },
  {
    id: "balada", name: "Balada", signature: "4/4",
    steps: [["seminima-pontuada", "T"], ["colcheia", "T"], ["minima", "5"]],
  },
  {
    id: "respiro", name: "Respiro", signature: "4/4",
    steps: [["seminima-pontuada", "T"], ["colcheia", "T"], ["pausa-seminima", null], ["seminima", "5"]],
  },
  {
    id: "contratempo", name: "Contratempo", signature: "4/4",
    steps: [
      ["seminima", "T"], ["pausa-colcheia", null], ["colcheia", "5"],
      ["seminima", "T"], ["pausa-colcheia", null], ["colcheia", "8"],
    ],
  },
  {
    id: "oitavas", name: "Oitavas", signature: "4/4",
    steps: Array.from({ length: 8 }, (_, i): [FigureId, GrooveRole] => ["colcheia", i % 2 ? "8" : "T"]),
  },
  {
    id: "triade", name: "Tríade com aproximação", signature: "4/4",
    steps: [["seminima", "T"], ["seminima", "3"], ["seminima", "5"], ["seminima", "a"]],
  },
  {
    id: "cerco", name: "Tríade com cerco", signature: "4/4",
    steps: [["seminima", "T"], ["seminima", "3"], ["seminima", "5"], ["colcheia", "+"], ["colcheia", "-"]],
  },
  { id: "firme-3", name: "Firme", signature: "3/4", steps: [["seminima", "T"], ["minima", "5"]] },
  { id: "valsa", name: "Valsa", signature: "3/4", steps: [["seminima", "T"], ["seminima", "5"], ["seminima", "8"]] },
  {
    id: "pontuada-3", name: "Pontuada", signature: "3/4",
    steps: [["seminima-pontuada", "T"], ["colcheia", "T"], ["seminima", "5"]],
  },
  { id: "firme-6", name: "Firme", signature: "6/8", steps: [["seminima-pontuada", "T"], ["seminima-pontuada", "5"]] },
  {
    id: "balanco-6", name: "Balanço", signature: "6/8",
    steps: [["seminima", "T"], ["colcheia", "T"], ["seminima", "5"], ["colcheia", "T"]],
  },
];

export const groovesFor = (ts: TimeSignature) => GROOVES.filter((g) => g.signature === `${ts.count}/${ts.unit}`);

const above = (base: number, note: string) => base + ((pitchClassOf(note) - base) % 12 + 12) % 12;

/** Altura da função no acorde, acima da nota de apoio. Sem 3ª (sus, "5"), vale a nota que a substitui. */
function roleMidi(chord: Chord, role: "T" | "3" | "5" | "8"): number {
  const base = bassMidi(chord);
  if (role === "T") return base;
  if (role === "8") return base + 12;
  const wanted = role === "3" ? ["3", "4", "2", "5"] : ["5"];
  const tone = wanted.map((r) => chord.tones.find((t) => t.role === r)).find(Boolean);
  return tone ? above(base, tone.note) : base;
}

/**
 * Altura da sugestão perto da nota de chegada; null = não existe no braço. Sem chegada escrita,
 * vale a tônica grave ou, se faltar braço embaixo dela, a de cima.
 */
export function approachMidi(s: Suggestion, target: Chord, arrival: number | null, tuning: string[]): number | null {
  const [low, high] = lineRange(tuning);
  const root = bassMidi(target);
  const known = arrival !== null && (arrival - root) % 12 === 0;
  const offsets = s.kind === "dominant" ? [-5, 7] : [s.offset];
  for (const base of known ? [arrival] : [root, root + 12]) {
    for (const offset of offsets) {
      const midi = base + offset;
      if (midi >= low && midi <= high) return midi;
    }
  }
  return null;
}

/**
 * Notas que cercam a chegada (meio tom acima, meio tom abaixo) e a chegada em si. A tônica na
 * corda solta mais grave não tem nota abaixo: aí a chegada é a oitava de cima.
 */
export function enclosureMidis(
  target: Chord,
  arrival: number | null,
  tuning: string[]
): { above: number; below: number; arrival: number } | null {
  const [low, high] = lineRange(tuning);
  const root = bassMidi(target);
  const known = arrival !== null && (arrival - root) % 12 === 0;
  const base = (known ? [arrival] : [root, root + 12]).find((b) => b - 1 >= low && b + 1 <= high);
  return base === undefined ? null : { above: base + 1, below: base - 1, arrival: base };
}

/** Altura em que cada acorde começa, na 3ª ou na 5ª dele. Sem 3ª (A5), a tônica; null = não entendido. */
export const startMidis = (chords: readonly LineChord[], start: StartTone): (number | null)[] =>
  chords.map(({ chord }) => {
    if (!chord) return null;
    const note = startTone(chord, start);
    return note ? above(bassMidi(chord), note) : bassMidi(chord);
  });

/**
 * Marcos (nível 10): a nota de cada acorde mais perto da anterior. Começa na tônica do primeiro
 * acorde; se o caminho não couber no braço, tenta as outras notas dele.
 */
export function landmarkMidis(chords: readonly LineChord[], tuning: string[]): (number | null)[] {
  const [low, high] = lineRange(tuning);
  const all = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const tones = (chord: Chord) => {
    const classes = chord.tones.map((t) => pitchClassOf(t.note));
    return all.filter((m) => classes.includes(m % 12));
  };
  const spans = lineSpans(chords).filter((s) => s.chord);
  if (spans.length === 0) return chords.map(() => null);
  const first = spans[0].chord!;
  const root = bassMidi(first);
  const starts = tones(first).sort(
    (a, b) => Number((a - root) % 12 !== 0) - Number((b - root) % 12 !== 0) || Math.abs(a - root) - Math.abs(b - root)
  );
  const walk = (start: number) => {
    const path = [start];
    let smooth = true;
    for (const { chord } of spans.slice(1)) {
      const from = path[path.length - 1];
      const next = tones(chord!).reduce((a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a));
      smooth &&= Math.abs(next - from) <= landmarkReach(from, chord!);
      path.push(next);
    }
    return { path, smooth };
  };
  const path = (starts.map(walk).find((w) => w.smooth) ?? walk(starts[0])).path;
  return chords.map((c) => {
    const at = spans.findIndex((s) => c.start >= s.start && c.start < s.end);
    return c.chord && at !== -1 ? path[at] : null;
  });
}

/** Divide uma duração em figuras, da maior para a menor. */
function split(beats: number, rest: boolean): FigureId[] {
  const figures: FigureId[] = [];
  for (let left = beats; left > 0; ) {
    const figure = fittingFigure(rest ? "pausa-seminima" : "semibreve", left);
    if (!figure) break;
    figures.push(figure);
    left -= FIGURES[figure].beats;
  }
  return figures;
}

export interface GrooveContext {
  chords: readonly LineChord[];
  count: number;
  ts: TimeSignature;
  key: string | null;
  /** Primeiro acorde depois da seção. */
  after: Chord | null;
  tuning: string[];
  /** Compassos atuais, para trocar só o ritmo e manter as notas; null = notas da levada. */
  keep: readonly LineBar[] | null;
}

/**
 * Aplica a levada à seção inteira. Troca de acorde no meio de uma figura corta a figura: todo
 * acorde começa na tônica dele. Acorde não entendido vira pausa.
 */
export function applyGroove(groove: Groove, context: GrooveContext): LineBar[] {
  const { chords, count, ts, key, after, tuning, keep } = context;
  const barLen = beatsPerBar(ts);
  const end = chords[chords.length - 1]?.end ?? 0;
  const chordAt = (beat: number) => chords.find((c) => beat >= c.start && beat < c.end);
  /** Acordes que tocam uma oitava acima, porque o cerco levou até lá. */
  const raised = new Set<LineChord>();

  return Array.from({ length: count }, (_, b) => {
    const bar: LineStep[] = [];
    const kept = keep?.[b]?.filter((s, i) => s.midi !== null && !tiedTo(keep, { bar: b, step: i }, ts)) ?? [];
    let used = 0;
    let at = b * barLen;
    for (const [figure, role] of groove.steps) {
      const until = at + FIGURES[figure].beats;
      const cuts = [at, ...chords.map((c) => c.start).filter((s) => s > at && s < until), until];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const from = cuts[i];
        const place = chordAt(from);
        const chord = place?.chord ?? null;
        const enters = place?.start === from;
        const silent = !chord || (role === null && !enters);
        for (const piece of split(cuts[i + 1] - from, silent)) {
          if (silent) {
            bar.push({ figure: piece, midi: null, string: null });
            continue;
          }
          if (kept.length > 0) {
            const { midi, string } = kept[used++ % kept.length];
            bar.push({ figure: piece, midi, string });
            continue;
          }
          let midi: number | null = null;
          if (role === "a" && !enters) {
            const next = place!.end >= end ? after : (chordAt(place!.end)?.chord ?? null);
            if (next && place!.end === until && pitchClassOf(supportOf(next)) !== pitchClassOf(supportOf(chord))) {
              const options = suggestApproaches(chord, next, key);
              const best = options.find((s) => s.kind === "scale") ?? options[0];
              midi = best ? approachMidi(best, next, null, tuning) : null;
            }
          }
          if ((role === "+" || role === "-") && !enters && i === 0) {
            const next = place!.end >= end ? after : (chordAt(place!.end)?.chord ?? null);
            if (next && place!.end <= at - (at % barLen) + barLen && pitchClassOf(supportOf(next)) !== pitchClassOf(supportOf(chord))) {
              const around = enclosureMidis(next, null, tuning);
              midi = around && (role === "+" ? around.above : around.below);
              const landing = chordAt(place!.end);
              if (around && landing && around.arrival > bassMidi(next)) raised.add(landing);
            }
          }
          const plain = role === "a" || role === "+" || role === null ? "3" : role === "-" ? "5" : role;
          midi ??= roleMidi(chord, enters ? "T" : plain) + (raised.has(place!) ? 12 : 0);
          bar.push({ figure: piece, midi, string: linePosition(midi, null, tuning).stringIndex });
        }
      }
      at = until;
    }
    return bar;
  });
}
