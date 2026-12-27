import { midiToNoteName, noteToMidi, parseNote, pitchClassName } from "./note-utils";
import { CLEF_TOKEN, type Clef } from "./rhythm-engine";
import type { FretPosition } from "./theory-tex";

/**
 * Lógica pura do modo "Livre" de identificação de notas (sem React/áudio).
 *
 * IMPORTANTE — transposição do baixo: as notas do pool são as notas ESCRITAS na pauta
 * (oitava científica = oitava do alphaTex). O baixo soa uma oitava abaixo do escrito, então
 * a oitava do áudio é tratada separadamente (`soundingOctave`). Para o treino de LEITURA o
 * que importa é a posição escrita. A resposta é o nome como está escrito (F# e Gb soam igual,
 * mas ficam em linhas diferentes) ou o lugar no braço, que é a altura certa.
 */

/** Regiões do braço, de uma posição de mão cada. */
export const NOTE_REGIONS = [
  { id: "inicio", from: 0, to: 4 },
  { id: "meio", from: 5, to: 8 },
  { id: "alto", from: 9, to: 12 },
] as const;
export type RegionId = (typeof NOTE_REGIONS)[number]["id"];

export interface NoteRange {
  region: RegionId;
  /** Índice da corda (0 = mais grave); null = todas. */
  string: number | null;
  accidentals: boolean;
}
export const DEFAULT_NOTE_RANGE: NoteRange = { region: "inicio", string: null, accidentals: false };

const FLAT_OF: Record<string, string> = { "C#": "Db", "D#": "Eb", "F#": "Gb", "G#": "Ab", "A#": "Bb" };

/** Notas escritas que existem na região, da mais grave para a mais aguda. Preta entra com os dois nomes. */
export function notePool(range: NoteRange, tuning: readonly string[]): string[] {
  const { from, to } = NOTE_REGIONS.find((r) => r.id === range.region)!;
  const midis = new Set<number>();
  tuning.forEach((open, i) => {
    if (range.string !== null && range.string !== i) return;
    for (let fret = from; fret <= to; fret++) midis.add(noteToMidi(open) + 12 + fret);
  });
  return [...midis]
    .sort((a, b) => a - b)
    .flatMap((midi) => {
      const sharp = midiToNoteName(midi);
      const flat = FLAT_OF[pitchClassName(sharp)];
      if (!flat) return [sharp];
      return range.accidentals ? [sharp, `${flat}${parseNote(sharp).octave}`] : [];
    });
}

/** Sorteia uma nota escrita, evitando repetir a anterior. `rng` injetável para teste. */
export function pickRandomNote(
  pool: readonly string[],
  rng: () => number = Math.random,
  previous?: string
): string {
  const draw = () => pool[Math.floor(rng() * pool.length)];
  let note = draw();
  for (let i = 0; i < 8 && note === previous; i++) note = draw();
  return note;
}

/** O nome respondido é o que está escrito? A oitava não entra. */
export const isCorrectAnswer = (writtenNote: string, answer: string): boolean =>
  pitchClassName(writtenNote) === answer;

/** Lugares do braço em que a nota escrita soa. */
export function notePlaces(writtenNote: string, tuning: readonly string[], frets = 12): FretPosition[] {
  const sounding = noteToMidi(writtenNote) - 12;
  return tuning.flatMap((open, stringIndex) => {
    const fret = sounding - noteToMidi(open);
    return fret >= 0 && fret <= frets ? [{ stringIndex, fret }] : [];
  });
}

/** O que foi respondido: um nome ("F#") ou um lugar no braço, com a nota que soa ali. */
export type NoteReply = { name: string } | { sounding: string; position: FretPosition };

/** No braço vale qualquer lugar em que a nota soe na oitava certa. */
export const isRightReply = (writtenNote: string, reply: NoteReply): boolean =>
  "name" in reply
    ? isCorrectAnswer(writtenNote, reply.name)
    : noteToMidi(reply.sounding) === noteToMidi(writtenNote) - 12;

/** O que dizer de uma resposta errada: a nota certa e, quando ajuda, por que não valeu. */
export function describeMiss(writtenNote: string, reply: NoteReply | null): string {
  const correct = pitchClassName(writtenNote);
  if (!reply) return `Era ${correct}.`;
  const midi = noteToMidi(writtenNote);
  if ("sounding" in reply) {
    const sameName = (noteToMidi(reply.sounding) - midi) % 12 === 0;
    return sameName ? `É ${correct}, mas em outra oitava.` : `Era ${correct}.`;
  }
  const sameSound = (noteToMidi(`${reply.name}4`) - midi) % 12 === 0;
  return sameSound ? `Mesmo som, mas está escrita como ${correct}.` : `Era ${correct}.`;
}

/**
 * alphaTex de uma única nota escrita (semínima), na clave dada (default fá).
 * Em SOL a escrita sobe uma 8ª (convenção de guitarra — também instrumento transpositor):
 * a nota SOANTE é a mesma, mas cai numa região legível da pauta de sol em vez de ficar
 * 5+ linhas suplementares abaixo. O áudio não muda (deriva da nota do pool, não da escrita).
 */
export function noteToBassTex(writtenNote: string, clef: Clef = "F"): string {
  const { octave } = parseNote(writtenNote);
  const name = pitchClassName(writtenNote).toLowerCase();
  const writtenOctave = clef === "G" ? octave + 1 : octave;
  return `\\clef ${CLEF_TOKEN[clef]}\n.\n:4 ${name}${writtenOctave}`;
}

/** Oitava soante para o áudio: o baixo soa uma 8ª abaixo do escrito. */
export function soundingOctave(writtenNote: string): number {
  return parseNote(writtenNote).octave - 1;
}

// ---------------------------------------------------------------------------
// Modo Cronometrado (1.6a): tempo limite por nota + rodada fixa/contínua.
// A rodada fixa vai para o Progresso; a contínua mede sequência, não acerto, e não vai.
// ---------------------------------------------------------------------------

export type Difficulty = "facil" | "medio" | "dificil";
export const DIFFICULTY_LABELS: Record<Difficulty, string> = { facil: "Fácil", medio: "Médio", dificil: "Difícil" };
/** Acerto que aprova a rodada de 10 notas. */
export const TIMED_PASS = 0.8;

/**
 * Segundos por nota, por dificuldade. Tabela curada (mais fácil de recalibrar que uma
 * curva): Fácil 8s = iniciante decodificando linha/espaço com calma; Médio 5s = leitura
 * deliberada sem contar linhas do zero; Difícil 3s = beira o reconhecimento imediato
 * (meta didática da leitura à primeira vista).
 */
const TIME_LIMIT_SEC: Record<Difficulty, number> = { facil: 8, medio: 5, dificil: 3 };

export function timeLimitForDifficulty(difficulty: Difficulty): number {
  return TIME_LIMIT_SEC[difficulty];
}

export type RoundFormat = { kind: "fixed"; total: number } | { kind: "continuous" };

export type AnswerOutcome = "correct" | "wrong" | "timeout";

export interface TimedRoundState {
  format: RoundFormat;
  answered: number;
  correct: number;
  /** Resposta errada (leitura) — separado de `timeouts` (velocidade) no resumo. */
  wrong: number;
  timeouts: number;
  streak: number;
  bestStreak: number;
  finished: boolean;
}

export function createTimedRound(format: RoundFormat): TimedRoundState {
  return {
    format,
    answered: 0,
    correct: 0,
    wrong: 0,
    timeouts: 0,
    streak: 0,
    bestStreak: 0,
    finished: false,
  };
}

/**
 * Aplica um resultado à rodada (imutável). `correct` estende o streak; `wrong`/`timeout`
 * zeram (bestStreak preserva o recorde). Término: fixa ao responder a N-ésima nota;
 * contínua em qualquer resultado != correct (parada manual é a UI parar de alimentar o
 * reducer). Em estado `finished` é no-op — guarda contra double-fire da UI.
 */
export function applyOutcome(state: TimedRoundState, outcome: AnswerOutcome): TimedRoundState {
  if (state.finished) return state;

  const streak = outcome === "correct" ? state.streak + 1 : 0;
  const answered = state.answered + 1;
  const finished =
    state.format.kind === "fixed" ? answered >= state.format.total : outcome !== "correct";

  return {
    ...state,
    answered,
    correct: state.correct + (outcome === "correct" ? 1 : 0),
    wrong: state.wrong + (outcome === "wrong" ? 1 : 0),
    timeouts: state.timeouts + (outcome === "timeout" ? 1 : 0),
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    finished,
  };
}

/** Fração de acertos sobre o respondido (0 se nada respondido). */
export function roundAccuracy(state: TimedRoundState): number {
  return state.answered > 0 ? state.correct / state.answered : 0;
}