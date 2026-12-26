/**
 * Perguntas do treino de ouvido (etapa 5): graus sobre nota pedal, intervalos e progressões
 * das músicas salvas. Puro. Os sons saem como eventos da base, com o tempo em segundos.
 */

import { bassMidi, chordMidis, type BackingEvent } from "./backing";
import type { Chord } from "./chord";
import type { FretMark } from "./chord-fretboard";
import type { ChordSheet } from "./chord-sheet";
import { topPairs, type Confusion, type EarMode } from "./ear-session";
import { midiToNoteName, pitchClassName, pitchClassOf } from "./note-utils";
import type { Rng } from "./rhythm-generator";
import { interval, transpose, type Interval } from "./theory-engine";

const mod12 = (n: number) => ((n % 12) + 12) % 12;
const pick = <T,>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

/** Pontuação que conta como aprovado no Progresso. */
export const EAR_PASS = 0.8;
export const SESSION_LENGTH: Record<EarMode, number> = { degrees: 20, intervals: 20, progressions: 8 };

export const EAR_MODES: { id: EarMode; label: string; hint: string }[] = [
  { id: "degrees", label: "Graus", hint: "A tônica fica soando. Ache no braço a nota que entra por cima." },
  { id: "intervals", label: "Intervalos", hint: "Duas notas, uma depois da outra. Diga a distância entre elas." },
  { id: "progressions", label: "Progressões", hint: "Quatro acordes de uma música sua. Descubra o que está escondido." },
];

// ---------- Itens ----------

/** Grau → semitons, intervalo para grafar e nome falado. */
const DEGREES: Record<string, [semitones: number, spelling: Interval, name: string]> = {
  "1": [0, interval("P", 1), "tônica"],
  b2: [1, interval("m", 2), "2ª menor"],
  "2": [2, interval("M", 2), "2ª maior"],
  b3: [3, interval("m", 3), "3ª menor"],
  "3": [4, interval("M", 3), "3ª maior"],
  "4": [5, interval("P", 4), "4ª justa"],
  "#4": [6, interval("A", 4), "4ª aumentada"],
  "5": [7, interval("P", 5), "5ª justa"],
  b6: [8, interval("m", 6), "6ª menor"],
  "6": [9, interval("M", 6), "6ª maior"],
  b7: [10, interval("m", 7), "7ª menor"],
  "7": [11, interval("M", 7), "7ª maior"],
};
const DEGREE_IDS = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"];

const INTERVAL_NAMES = [
  "Uníssono", "2ª menor", "2ª maior", "3ª menor", "3ª maior", "4ª justa", "Trítono",
  "5ª justa", "6ª menor", "6ª maior", "7ª menor", "7ª maior", "Oitava",
];

const pretty = (degree: string) => degree.replace("b", "♭").replace("#", "♯");

/** Nome curto do item: "♭3", "3ª menor", "6m". */
export function itemLabel(mode: EarMode, item: string): string {
  if (mode === "intervals") return INTERVAL_NAMES[Number(item)];
  if (mode === "degrees") return item === "1" ? "T" : pretty(item);
  const [, semitones, quality] = /^(\d+)(.*)$/.exec(item)!;
  return pretty(DEGREE_IDS[Number(semitones)]) + quality;
}

export interface EarSet {
  id: string;
  label: string;
  items: string[];
}

/** Do mais simples ao mais completo. As progressões usam os acordes das músicas. */
export const EAR_SETS: Record<"degrees" | "intervals", EarSet[]> = {
  degrees: [
    { id: "triade", label: "T, 3 e 5", items: ["1", "3", "5"] },
    { id: "pentatonica", label: "Pentatônica maior", items: ["1", "2", "3", "5", "6"] },
    { id: "maior", label: "Escala maior", items: ["1", "2", "3", "4", "5", "6", "7"] },
    { id: "menor", label: "Escala menor natural", items: ["1", "2", "b3", "4", "5", "b6", "b7"] },
    { id: "cromatica", label: "Todas as 12 notas", items: DEGREE_IDS },
  ],
  intervals: [
    { id: "basico", label: "3ª maior, 5ª e oitava", items: ["4", "7", "12"] },
    { id: "medio", label: "Mais 3ª menor e 4ª", items: ["3", "4", "5", "7", "12"] },
    { id: "todos", label: "Todos até a oitava", items: Array.from({ length: 12 }, (_, i) => String(i + 1)) },
  ],
};

/** Conjunto para abrir: o menor que contém a maior confusão guardada, ou o primeiro. */
export function suggestedSet(mode: "degrees" | "intervals", confusions: readonly Confusion[]): string {
  const sets = EAR_SETS[mode];
  const [worst] = topPairs(confusions, mode, sets.flatMap((s) => s.items), 1);
  return (worst && sets.find((s) => worst.items.every((i) => s.items.includes(i))))?.id ?? sets[0].id;
}

/** Id do exercício no Progresso ("degrees:maior") e o caminho de volta. */
export const earExerciseId = (mode: EarMode, setId?: string) => (setId ? `${mode}:${setId}` : mode);

export function parseEarExercise(id: string): { mode: EarMode; setId?: string; label: string } | null {
  const [mode, setId] = id.split(":");
  const info = EAR_MODES.find((m) => m.id === mode);
  if (!info) return null;
  if (info.id === "progressions") return { mode: info.id, label: "Ouvido: progressões" };
  const set = EAR_SETS[info.id].find((s) => s.id === setId);
  return set ? { mode: info.id, setId: set.id, label: `Ouvido, ${info.label.toLowerCase()}: ${set.label}` } : null;
}

// ---------- Perguntas ----------

export interface DegreeQuestion {
  mode: "degrees";
  item: string;
  tonic: string;
}
export type IntervalDirection = "up" | "down" | "both";
export interface IntervalQuestion {
  mode: "intervals";
  item: string;
  start: number;
  direction: "up" | "down";
}
export interface EarChord {
  item: string;
  symbol: string;
  chord: Chord;
}
export interface Passage {
  song: string;
  section: string;
  chords: EarChord[];
  /** Acordes da música, um de cada grau, para as opções de resposta. */
  palette: EarChord[];
}
export interface ProgressionQuestion {
  mode: "progressions";
  item: string;
  passage: Passage;
  /** Posição do acorde escondido. */
  gap: number;
  options: EarChord[];
}
export type EarQuestion = DegreeQuestion | IntervalQuestion | ProgressionQuestion;

const TONICS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const PEDAL_LOW = 28; // E1
const TARGET_LOW = 43; // G2: acima de qualquer pedal e ainda no braço
const INTERVAL_LOW = 28;
const INTERVAL_HIGH = 55;

export function degreeQuestion(item: string, tonic: string): DegreeQuestion {
  return { mode: "degrees", item, tonic };
}

/** Outra tônica, para o ouvido não decorar o lugar. */
export const pickTonic = (rng: Rng = Math.random, not?: string) =>
  pick(TONICS.filter((t) => t !== not), rng);

export function intervalQuestion(item: string, direction: IntervalDirection, rng: Rng = Math.random): IntervalQuestion {
  const semitones = Number(item);
  const way = direction === "both" ? (rng() < 0.5 ? "up" : "down") : direction;
  // Folga de uma oitava: a comparação toca outros intervalos a partir da mesma nota.
  const span = Math.max(semitones, 12);
  const room = INTERVAL_HIGH - INTERVAL_LOW - span + 1;
  const low = INTERVAL_LOW + Math.floor(rng() * room);
  return { mode: "intervals", item, start: way === "up" ? low : low + span, direction: way };
}

const chordItem = (chord: Chord, key: string) => {
  const has = (degree: string) => chord.tones.some((t) => t.degree === degree);
  const quality = has("b3") ? (has("b5") ? "°" : "m") : "";
  return `${mod12(pitchClassOf(chord.root) - pitchClassOf(key.replace(/m$/, "")))}${quality}`;
};

/** Trechos de até 4 acordes. Música com menos de 3 acordes diferentes não dá pergunta. */
export function songPassages(title: string, sheet: ChordSheet, key: string): Passage[] {
  // Trechos corridos: um acorde não entendido separa os vizinhos, que a música não toca juntos.
  const runs: { name: string; chords: EarChord[] }[] = [];
  for (const section of sheet.sections) {
    let chords: EarChord[] = [];
    runs.push({ name: section.name, chords });
    for (const line of section.lines) {
      if (line.type !== "chords") continue;
      for (const { chord, symbol } of line.chords) {
        if (!chord) runs.push({ name: section.name, chords: (chords = []) });
        else if (chords[chords.length - 1]?.symbol !== symbol) {
          chords.push({ item: chordItem(chord, key), symbol, chord });
        }
      }
    }
  }
  const palette: EarChord[] = [];
  for (const chord of runs.flatMap((r) => r.chords)) {
    if (!palette.some((c) => c.item === chord.item)) palette.push(chord);
  }
  if (palette.length < 3) return [];

  const passages: Passage[] = [];
  const seen = new Set<string>();
  for (const { name, chords } of runs) {
    const size = Math.min(4, chords.length);
    if (size < 3) continue;
    for (let i = 0; i + size <= chords.length; i++) {
      const window = chords.slice(i, i + size);
      const id = window.map((c) => c.symbol).join(" ");
      if (seen.has(id)) continue; // refrão repetido não pesa mais que o resto
      seen.add(id);
      passages.push({ song: title, section: name, chords: window, palette });
    }
  }
  return passages;
}

/** Graus que podem ser perguntados: o primeiro acorde do trecho nunca se esconde, ele situa o tom. */
export const passageItems = (passages: readonly Passage[]) => [
  ...new Set(passages.flatMap((p) => p.chords.slice(1).map((c) => c.item))),
];

const shuffle = <T,>(items: readonly T[], rng: Rng): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Esconde o acorde do grau pedido e oferece até 4 respostas, com o que mais se confunde com ele. */
export function progressionQuestion(
  item: string,
  passages: readonly Passage[],
  confusions: readonly Confusion[] = [],
  rng: Rng = Math.random
): ProgressionQuestion {
  const passage = pick(
    passages.filter((p) => p.chords.slice(1).some((c) => c.item === item)),
    rng
  );
  const gap = pick(
    passage.chords.flatMap((c, i) => (i > 0 && c.item === item ? [i] : [])),
    rng
  );
  const confused = (other: string) =>
    confusions
      .filter((c) => c.mode === "progressions")
      .filter((c) => (c.expected === item && c.answered === other) || (c.expected === other && c.answered === item))
      .reduce((sum, c) => sum + c.score, 0);
  const others = shuffle(passage.palette.filter((c) => c.item !== item), rng)
    .sort((a, b) => confused(b.item) - confused(a.item))
    .slice(0, 3);
  // Em ordem de grau: a posição do botão não entrega nada.
  const options = [passage.chords[gap], ...others].sort(
    (a, b) => parseInt(a.item) - parseInt(b.item) || a.item.localeCompare(b.item)
  );
  return { mode: "progressions", item, passage, gap, options };
}

// ---------- Nomes ----------

/** Nota do grau no tom, sem dobrado sustenido nem dobrado bemol. */
export function degreeNote(tonic: string, item: string): string {
  const [semitones, spelling] = DEGREES[item];
  const note = transpose(tonic, spelling);
  return note.length > 2 ? pitchClassName(midiToNoteName(60 + pitchClassOf(tonic) + semitones)) : note;
}

/** Grau da nota tocada no braço ("B1"), ou null se ela não está entre as respostas. */
export function degreeOf(tonic: string, note: string, items: readonly string[]): string | null {
  const item = DEGREE_IDS[mod12(pitchClassOf(pitchClassName(note)) - pitchClassOf(tonic))];
  return items.includes(item) ? item : null;
}

/** Notas do conjunto no braço. Antes da resposta o destaque é a tônica; depois, a nota certa. */
export const degreeMarks = (tonic: string, items: readonly string[], main: string): FretMark[] =>
  items.map((item) => ({
    note: degreeNote(tonic, item),
    label: itemLabel("degrees", item),
    kind: item === main ? "main" : "optional",
  }));

/** O item com o nome completo, para a frase de resposta: "3ª maior (E)", "Em (6m)". */
export function describeItem(question: EarQuestion, item: string): string {
  if (question.mode === "degrees") return `${DEGREES[item][2]} (${degreeNote(question.tonic, item)})`;
  if (question.mode === "intervals") return INTERVAL_NAMES[Number(item)].toLowerCase();
  const chord = question.options.find((c) => c.item === item);
  return `${chord?.symbol ?? "?"} (${itemLabel("progressions", item)})`;
}

// ---------- Sons (tempo em segundos) ----------

const NOTE_SEC = 0.75;
const PAUSE_SEC = 0.35;
const CHORD_SEC = 1.3;

/** Toca os itens em sequência, no mesmo contexto da pergunta: é a comparação depois do erro. */
export function itemsSound(question: EarQuestion, items: readonly string[]): BackingEvent[] {
  if (question.mode === "degrees") {
    const tonic = PEDAL_LOW + mod12(pitchClassOf(question.tonic) - PEDAL_LOW);
    const events: BackingEvent[] = items.map((item, i) => {
      const pitch = pitchClassOf(question.tonic) + DEGREES[item][0];
      return {
        beat: 0.7 + i * 1.2,
        beats: 1.1,
        part: "chord",
        midis: [TARGET_LOW + mod12(pitch - TARGET_LOW)],
      };
    });
    return [{ beat: 0, beats: 0.9 + items.length * 1.2, part: "bass", midi: tonic }, ...events];
  }
  if (question.mode === "intervals") {
    const way = question.direction === "up" ? 1 : -1;
    return items.flatMap((item, i): BackingEvent[] => {
      const at = i * (2 * NOTE_SEC + PAUSE_SEC);
      return [
        { beat: at, beats: NOTE_SEC, part: "bass", midi: question.start },
        { beat: at + NOTE_SEC, beats: NOTE_SEC, part: "bass", midi: question.start + way * Number(item) },
      ];
    });
  }
  // O acorde anterior toca antes de cada um: sozinho, ele não diz que grau é.
  const before = question.passage.chords[question.gap - 1];
  return chordsSound(
    items.flatMap((item) => [before, question.options.find((c) => c.item === item)!])
  );
}

const chordsSound = (chords: readonly EarChord[]): BackingEvent[] =>
  chords.flatMap(({ chord }, i): BackingEvent[] => [
    { beat: i * CHORD_SEC, beats: CHORD_SEC, part: "bass", midi: bassMidi(chord) },
    { beat: i * CHORD_SEC, beats: CHORD_SEC, part: "chord", midis: chordMidis(chord) },
  ]);

/** Som da pergunta. Na progressão o acorde escondido também toca; só o nome dele falta. */
export const questionSound = (question: EarQuestion): BackingEvent[] =>
  question.mode === "progressions"
    ? chordsSound(question.passage.chords)
    : itemsSound(question, [question.item]);
