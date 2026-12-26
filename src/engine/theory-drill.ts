/**
 * Exercícios de teoria respondidos no braço (etapa 6d). Cada pergunta é uma lista de notas a
 * tocar em ordem. Puro. O id de cada exercício é o do tópico do mapa que ele treina.
 */

import type { BackingEvent } from "./backing";
import { parseChord, type Chord } from "./chord";
import { chordMarks, degreeLabel } from "./chord-fretboard";
import { noteAtFret, noteToMidi, pitchClassName, pitchClassOf } from "./note-utils";
import type { Rng } from "./rhythm-generator";
import { scalePositions } from "./scale-fingering";
import {
  bluesScale,
  diatonicSevenths,
  diatonicTriads,
  harmonicMinorScale,
  interval,
  majorPentatonic,
  majorScale,
  melodicMinorScale,
  minorPentatonic,
  MODE_LABELS,
  MODES,
  modeScale,
  naturalMinorScale,
  transpose,
} from "./theory-engine";
import type { FretPosition } from "./theory-tex";

export const DRILL_PASS = 0.8;

export interface DrillStep {
  /** O que a nota é: "T", "♭3", "alvo". */
  label: string;
  note: string;
  /** Só vale esta corda. */
  string?: number;
  /** Só vale este lugar. */
  place?: FretPosition;
  /** Não vale a altura que já foi tocada nesta pergunta. */
  otherOctave?: boolean;
  /** Semitons a partir da nota tocada antes (negativo desce). Ausente = qualquer oitava. */
  rise?: number;
}

export interface DrillQuestion {
  prompt: string;
  steps: DrillStep[];
}

export interface Drill {
  id: string;
  label: string;
  hint: string;
  /** Perguntas por rodada. */
  count: number;
  /** O nome das notas no braço entregaria a resposta. */
  hideNames?: boolean;
  make: (rng: Rng, tuning: readonly string[]) => DrillQuestion;
}

const pick = <T,>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

const TONICS = ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"];
const MINOR_TONICS = ["A", "E", "B", "D", "G", "C", "F"];
const NOTES = [...TONICS, "B", "F#", "C#"];

const pretty = (text: string) => text.replace(/b(?=\d)/g, "♭").replace(/#(?=\d)/g, "♯");
const chordOf = (symbol: string): Chord => parseChord(symbol)!;
/** Notas do acorde com a função de cada uma. */
const chordSteps = (chord: Chord): DrillStep[] =>
  chordMarks(chord).map(({ label, note }) => ({ label, note }));
const scaleSteps = (scale: readonly string[]): DrillStep[] =>
  scale.map((note) => ({ label: degreeLabel(scale[0], note), note }));
/** Cada nota sobe até a seguinte pelo caminho mais curto. */
const ascending = (steps: DrillStep[]): DrillStep[] =>
  steps.map((step, i) =>
    i === 0 ? step : { ...step, rise: (pitchClassOf(step.note) - pitchClassOf(steps[i - 1].note) + 12) % 12 }
  );
const below = (note: string) => transpose(note, interval("m", 2), "down");
const above = (note: string) => transpose(note, interval("m", 2));
const target = (note: string): DrillStep => ({ label: "alvo", note });

const INTERVALS = [
  ["m", 2, "2ª menor"], ["M", 2, "2ª maior"], ["m", 3, "3ª menor"], ["M", 3, "3ª maior"], ["P", 4, "4ª justa"],
  ["P", 5, "5ª justa"], ["m", 6, "6ª menor"], ["M", 6, "6ª maior"], ["m", 7, "7ª menor"], ["M", 7, "7ª maior"],
] as const;

/** Uma nota da escala, pelo grau. A tônica não se pergunta. */
const degreeQuestion = (rng: Rng, scale: string[], name: string): DrillQuestion => {
  const i = 1 + Math.floor(rng() * (scale.length - 1));
  return {
    prompt: `Toque a ${i + 1}ª nota de ${name}`,
    steps: [{ label: degreeLabel(scale[0], scale[i]), note: scale[i] }],
  };
};

const fieldQuestion = (rng: Rng, seventh: boolean): DrillQuestion => {
  const minor = rng() < 0.35;
  const tonic = pick(minor ? MINOR_TONICS : TONICS, rng);
  const mode = minor ? "naturalMinor" : "major";
  const chords = seventh ? diatonicSevenths(tonic, mode) : diatonicTriads(tonic, mode);
  const { degree, roman, symbol } = chords[Math.floor(rng() * chords.length)];
  return {
    prompt: `Tom de ${tonic}${minor ? "m" : ""}: toque o acorde do ${degree}º grau (${roman})`,
    steps: chordSteps(chordOf(symbol)),
  };
};

const chordQuestion = (rng: Rng, endings: readonly string[], prefix = "Toque as notas de"): DrillQuestion => {
  const symbol = pick(TONICS, rng) + pick(endings, rng);
  return { prompt: `${prefix} ${symbol}`, steps: chordSteps(chordOf(symbol)) };
};

const DRILLS: Drill[] = [
  {
    id: "notas-braco",
    label: "Achar a nota",
    hint: "Ache a nota na corda pedida, sem os nomes na tela.",
    count: 10,
    hideNames: true,
    make: (rng, tuning) => {
      const note = pick(NOTES, rng);
      const string = Math.floor(rng() * tuning.length);
      return {
        prompt: `Toque ${note} na corda ${pitchClassName(tuning[string])}`,
        steps: [{ label: note, note, string }],
      };
    },
  },
  {
    id: "tonica-oitava",
    label: "Tônica e oitava",
    hint: "A mesma nota em dois lugares: a oitava fica duas cordas e duas casas adiante.",
    count: 10,
    hideNames: true,
    make: (rng) => {
      const note = pick(NOTES, rng);
      return {
        prompt: `Toque ${note} e depois ${note} em outra oitava`,
        steps: [{ label: "T", note }, { label: "8", note, otherOctave: true }],
      };
    },
  },
  {
    id: "intervalos",
    label: "Intervalos",
    hint: "Toque a primeira nota e depois a que forma o intervalo pedido, para cima.",
    count: 10,
    make: (rng) => {
      const from = pick(TONICS, rng);
      const [quality, number, name] = pick(INTERVALS, rng);
      const to = transpose(from, interval(quality, number));
      return {
        prompt: `Toque ${from} e depois a ${name} de ${from}`,
        steps: ascending([{ label: "T", note: from }, { label: degreeLabel(from, to), note: to }]),
      };
    },
  },
  {
    id: "escala-maior",
    label: "Graus da escala maior",
    hint: "Conte a partir da tônica e toque só a nota pedida.",
    count: 10,
    make: (rng) => {
      const tonic = pick(TONICS, rng);
      return degreeQuestion(rng, majorScale(tonic), `${tonic} maior`);
    },
  },
  {
    id: "triades",
    label: "Tríades",
    hint: "Toque tônica, 3ª e 5ª, nesta ordem, em qualquer oitava.",
    count: 8,
    make: (rng) => chordQuestion(rng, ["", "", "m", "m", "dim"]),
  },
  {
    id: "sus-e-nona",
    label: "Sus e nona",
    hint: "No sus, a 4ª ou a 2ª entra no lugar da 3ª. No 9, a nona se soma ao acorde.",
    count: 8,
    make: (rng) => chordQuestion(rng, ["4", "sus2", "9"]),
  },
  {
    id: "linha-1-5-8",
    label: "Tônica, 5ª e oitava",
    hint: "As três notas que sustentam quase toda linha de baixo.",
    count: 8,
    make: (rng) => {
      const symbol = pick(TONICS, rng) + pick(["", "m", "7", "m7"], rng);
      const { root, tones } = chordOf(symbol);
      const fifth = tones.find((t) => t.role === "5")!.note;
      return {
        prompt: `Sobre ${symbol}, toque T, 5ª e T de novo em outra oitava`,
        steps: [{ label: "T", note: root }, { label: "5", note: fifth }, { label: "T", note: root, otherOctave: true }],
      };
    },
  },
  {
    id: "aprox-cromatica",
    label: "Aproximação cromática",
    hint: "Chegue no alvo vindo da nota vizinha, a um semitom dele.",
    count: 10,
    make: (rng) => {
      const note = pick(TONICS, rng);
      const up = rng() < 0.5;
      const from = up ? below(note) : above(note);
      return {
        prompt: `Chegue em ${note} por um semitom ${up ? "abaixo" : "acima"}`,
        steps: [{ label: up ? "−1" : "+1", note: from }, { ...target(note), rise: up ? 1 : -1 }],
      };
    },
  },
  {
    id: "menor-natural",
    label: "Graus da menor natural",
    hint: "Compare com a maior: 3ª, 6ª e 7ª descem um semitom.",
    count: 10,
    make: (rng) => {
      const tonic = pick(MINOR_TONICS, rng);
      return degreeQuestion(rng, naturalMinorScale(tonic), `${tonic} menor`);
    },
  },
  {
    id: "campo-triades",
    label: "Campo harmônico",
    hint: "Ache o grau na escala e monte a tríade só com notas do tom.",
    count: 8,
    make: (rng) => fieldQuestion(rng, false),
  },
  {
    id: "aprox-escala",
    label: "Aproximação pela escala",
    hint: "Chegue no alvo pela nota vizinha que pertence ao tom.",
    count: 10,
    make: (rng) => {
      const tonic = pick(TONICS, rng);
      const scale = majorScale(tonic);
      const i = Math.floor(rng() * 6);
      const up = rng() < 0.5;
      const near = scale[(i + (up ? 6 : 1)) % 7];
      const [low, high] = up ? [near, scale[i]] : [scale[i], near];
      const distance = (pitchClassOf(high) - pitchClassOf(low) + 12) % 12;
      return {
        prompt: `Tom de ${tonic}: chegue em ${scale[i]} pela nota da escala logo ${up ? "abaixo" : "acima"}`,
        steps: [{ label: "vizinha", note: near }, { ...target(scale[i]), rise: up ? distance : -distance }],
      };
    },
  },
  {
    id: "aprox-dominante",
    label: "Aproximação dominante",
    hint: "Chegue no alvo vindo da 5ª dele.",
    count: 10,
    make: (rng) => {
      const note = pick(NOTES, rng);
      return {
        prompt: `Chegue em ${note} pela dominante`,
        steps: [{ label: "5 do alvo", note: transpose(note, interval("P", 5)) }, target(note)],
      };
    },
  },
  {
    id: "linha-triade",
    label: "Tríade com aproximação",
    hint: "Um compasso inteiro: as três notas do acorde e a passagem para o próximo.",
    count: 6,
    make: (rng) => {
      const key = pick(TONICS, rng);
      const chords = diatonicTriads(key, "major").slice(0, 6); // o vii° quase não aparece em cifra
      const from = pick(chords, rng);
      const to = pick(chords.filter((c) => c !== from), rng);
      return {
        prompt: `De ${from.symbol} para ${to.symbol}: T, 3ª, 5ª, um semitom abaixo do alvo e o alvo`,
        steps: [...chordSteps(chordOf(from.symbol)), { label: "−1", note: below(to.notes[0]) }, { ...target(to.notes[0]), rise: 1 }],
      };
    },
  },
  {
    id: "pentatonicas",
    label: "Pentatônicas",
    hint: "Cinco notas, da tônica para cima.",
    count: 6,
    make: (rng) => {
      const minor = rng() < 0.5;
      const tonic = pick(minor ? MINOR_TONICS : TONICS, rng);
      return {
        prompt: `Toque ${tonic} pentatônica ${minor ? "menor" : "maior"}`,
        steps: ascending(scaleSteps(minor ? minorPentatonic(tonic) : majorPentatonic(tonic))),
      };
    },
  },
  {
    id: "escala-posicao",
    label: "Escala em posição",
    hint: "Suba uma oitava sem tirar a mão do lugar. Só vale a nota da posição pedida.",
    count: 5,
    make: (rng, tuning) => {
      const minor = rng() < 0.5;
      const tonic = pick(minor ? MINOR_TONICS : TONICS, rng);
      const { label, notes } = pick(
        scalePositions(minor ? naturalMinorScale(tonic) : majorScale(tonic), tuning),
        rng
      );
      return {
        prompt: `Toque ${tonic} ${minor ? "menor" : "maior"} a partir da ${label}`,
        steps: notes.map(({ degree, note, stringIndex, fret }, i) => ({
          label: i === notes.length - 1 ? "8" : degree,
          note,
          place: { stringIndex, fret },
        })),
      };
    },
  },
  {
    id: "setimas",
    label: "Acordes com sétima",
    hint: "Tríade mais a 7ª: maior no 7M, menor no 7, no m7 e no m7(b5).",
    count: 8,
    make: (rng) => chordQuestion(rng, ["7M", "7", "m7", "m7(b5)"]),
  },
  {
    id: "inversoes",
    label: "Inversões e barra",
    hint: "A nota depois da barra vem primeiro: é ela que o baixo segura.",
    count: 8,
    make: (rng) => {
      const { root, tones } = chordOf(pick(TONICS, rng) + pick(["", "m"], rng));
      const symbol = root + (tones[1].degree === "b3" ? "m" : "");
      const turn = 1 + Math.floor(rng() * 2);
      const order = [...tones.slice(turn), ...tones.slice(0, turn)];
      return {
        prompt: `Toque ${symbol}/${order[0].note}, do baixo para cima`,
        steps: ascending(order.map((t) => ({ label: t.role === "T" ? "T" : pretty(t.degree), note: t.note }))),
      };
    },
  },
  {
    id: "cerco",
    label: "Cerco",
    hint: "Passe pelas duas vizinhas antes de chegar no alvo.",
    count: 8,
    make: (rng) => {
      const note = pick(TONICS, rng);
      const top = { label: "+1", note: above(note) };
      const bottom = { label: "−1", note: below(note) };
      const topFirst = rng() < 0.5;
      return {
        prompt: `Cerque ${note}: um semitom ${topFirst ? "acima, um abaixo" : "abaixo, um acima"} e ${note}`,
        steps: topFirst
          ? [top, { ...bottom, rise: -2 }, { ...target(note), rise: 1 }]
          : [bottom, { ...top, rise: 2 }, { ...target(note), rise: -1 }],
      };
    },
  },
  {
    id: "blues",
    label: "Escala blues",
    hint: "Pentatônica menor com a ♯4 de passagem.",
    count: 5,
    make: (rng) => {
      const tonic = pick(MINOR_TONICS, rng);
      return { prompt: `Toque ${tonic} blues`, steps: ascending(scaleSteps(bluesScale(tonic))) };
    },
  },
  {
    id: "campo-setimas",
    label: "Campo com sétimas",
    hint: "O acorde do grau, agora com quatro notas, todas do tom.",
    count: 8,
    make: (rng) => fieldQuestion(rng, true),
  },
  {
    id: "modos",
    label: "Modos",
    hint: "Suba o modo a partir da tônica dele.",
    count: 5,
    make: (rng) => {
      const mode = pick(MODES, rng);
      const tonic = pick(TONICS, rng);
      return { prompt: `Toque ${tonic} ${MODE_LABELS[mode].toLowerCase()}`, steps: ascending(scaleSteps(modeScale(tonic, mode))) };
    },
  },
  {
    id: "acorde-escala",
    label: "Acorde e escala no tom",
    hint: "As notas são as do tom; muda só de onde você começa.",
    count: 5,
    make: (rng) => {
      const tonic = pick(TONICS, rng);
      const chord = pick(diatonicSevenths(tonic, "major"), rng);
      const mode = MODES[chord.degree - 1];
      return {
        prompt: `Tom de ${tonic}, acorde ${chord.symbol}: toque a escala do tom a partir de ${chord.notes[0]}`,
        steps: ascending(scaleSteps(modeScale(chord.notes[0], mode))),
      };
    },
  },
  {
    id: "dominante-secundario",
    label: "Dominante secundário",
    hint: "Ache a 5ª do acorde de chegada e monte sobre ela um acorde com 7.",
    count: 8,
    make: (rng) => {
      const tonic = pick(TONICS, rng);
      const goal = pick(diatonicTriads(tonic, "major").slice(1, 6), rng);
      return {
        prompt: `Tom de ${tonic}: toque o acorde com 7 que prepara ${goal.symbol}`,
        steps: chordSteps(chordOf(`${transpose(goal.notes[0], interval("P", 5))}7`)),
      };
    },
  },
  {
    id: "menores-harm-mel",
    label: "Menor harmônica e melódica",
    hint: "Harmônica: 7ª maior. Melódica: 6ª e 7ª maiores.",
    count: 5,
    make: (rng) => {
      const tonic = pick(MINOR_TONICS, rng);
      const melodic = rng() < 0.5;
      return {
        prompt: `Toque ${tonic} menor ${melodic ? "melódica" : "harmônica"}`,
        steps: ascending(scaleSteps(melodic ? melodicMinorScale(tonic) : harmonicMinorScale(tonic))),
      };
    },
  },
  {
    id: "extensoes",
    label: "9ª, 11ª e 13ª",
    hint: "São a 2ª, a 4ª e a 6ª, contadas uma oitava acima. Toque a tônica e a extensão, em qualquer oitava.",
    count: 8,
    make: (rng) => {
      const [ending, number, name] = pick(
        [["7M", 2, "9ª"], ["m7", 2, "9ª"], ["m7", 4, "11ª"], ["7", 6, "13ª"], ["7M", 6, "13ª"]] as const,
        rng
      );
      const root = pick(TONICS, rng);
      const note = transpose(root, interval(number === 4 ? "P" : "M", number));
      return {
        prompt: `Sobre ${root}${ending}, toque a tônica e a ${name}`,
        steps: [{ label: "T", note: root }, { label: name.replace("ª", ""), note }],
      };
    },
  },
];

export const drills: readonly Drill[] = DRILLS;
export const drillById = (id: string) => DRILLS.find((d) => d.id === id) ?? null;

const tooSharp = (q: DrillQuestion) => q.steps.some((s) => s.note.length > 2);

/** Perguntas de uma rodada: sem repetir enunciado e sem nota de acidente dobrado. */
export function drillRound(drill: Drill, tuning: readonly string[], rng: Rng = Math.random): DrillQuestion[] {
  const round: DrillQuestion[] = [];
  for (let tries = 0; round.length < drill.count; tries++) {
    if (tries > 1000) throw new Error(`Exercício sem perguntas suficientes: ${drill.id}`);
    const question = drill.make(rng, tuning);
    if (tooSharp(question) || round.some((q) => q.prompt === question.prompt)) continue;
    round.push(question);
  }
  return round;
}

const midiAt = ({ stringIndex, fret }: FretPosition, tuning: readonly string[]) =>
  noteToMidi(tuning[stringIndex]) + fret;

/** O nome da nota é o do passo, em qualquer oitava? */
export const isStepNote = (step: DrillStep, { stringIndex, fret }: FretPosition, tuning: readonly string[]) =>
  pitchClassOf(pitchClassName(noteAtFret(tuning[stringIndex], fret))) === pitchClassOf(step.note);

/** A nota tocada cumpre o passo? `played` = as notas já aceitas nesta pergunta. */
export function matchesStep(
  step: DrillStep,
  position: FretPosition,
  tuning: readonly string[],
  played: readonly FretPosition[]
): boolean {
  if (step.place) return step.place.stringIndex === position.stringIndex && step.place.fret === position.fret;
  if (step.string !== undefined && step.string !== position.stringIndex) return false;
  if (!isStepNote(step, position, tuning)) return false;
  if (step.rise !== undefined && played.length > 0) {
    if (midiAt(position, tuning) - midiAt(played[played.length - 1], tuning) !== step.rise) return false;
  }
  return !step.otherOctave || played.every((p) => midiAt(p, tuning) !== midiAt(position, tuning));
}

const allPlaces = (tuning: readonly string[], fretCount: number): FretPosition[] =>
  tuning.flatMap((_, stringIndex) => Array.from({ length: fretCount + 1 }, (_, fret) => ({ stringIndex, fret })));

/** Dá para terminar a resposta a partir do que já foi tocado? */
const canFinish = (
  steps: readonly DrillStep[],
  tuning: readonly string[],
  played: readonly FretPosition[],
  places: readonly FretPosition[]
): boolean =>
  played.length === steps.length ||
  places.some(
    (p) => matchesStep(steps[played.length], p, tuning, played) && canFinish(steps, tuning, [...played, p], places)
  );

/** Lugares para a próxima nota: cumprem o passo e deixam o resto da resposta caber no braço. */
export function stepPlaces(
  steps: readonly DrillStep[],
  tuning: readonly string[],
  played: readonly FretPosition[],
  fretCount = 12
): FretPosition[] {
  const places = allPlaces(tuning, fretCount);
  return places.filter(
    (p) => matchesStep(steps[played.length], p, tuning, played) && canFinish(steps, tuning, [...played, p], places)
  );
}

const STEP_SEC = 0.45;

/** As notas da resposta como foram tocadas. Tempo em segundos. */
export const playedSound = (places: readonly FretPosition[], tuning: readonly string[]): BackingEvent[] =>
  places.map((place, i) => ({
    beat: i * STEP_SEC,
    beats: STEP_SEC,
    part: "bass",
    midi: midiAt(place, tuning),
  }));
