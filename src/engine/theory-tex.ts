/**
 * Ponte pura teoria→apresentação (2.2/2.3): alphaTex de uma sequência de notas
 * vinda do theory-engine, highlight pro Fretboard e agenda de playback. Sem
 * React/áudio/AlphaTab.
 *
 * Contrato central: recebe o array JÁ PRONTO de majorScale/naturalMinorScale/
 * modeScale — nunca recalcula teoria nem regrafá nota (se o motor disse "Bb",
 * a pauta desenha Bb; regrafár aqui seria a função que "ensina a ler errado").
 *
 * Pauta e áudio derivam da MESMA atribuição de oitava (assignWrittenOctaves) —
 * "expandir primeiro, derivar depois", como no restante do sistema rítmico.
 */

import {
  beatsPerBar,
  CLEF_TOKEN,
  msPerBeat,
  snapBeats,
  splitBeats,
  texBeat,
  type Clef,
  type TimeSignature,
} from "./rhythm-engine";
import { FIGURES, type FigureId } from "./rhythm-generator";
import { spell, spelledName, spelledPitchClass } from "./theory-engine";
import { midiToNoteName, noteToMidi, parseNote, pitchClassName } from "./note-utils";

/** Ordem de letras pra decidir virada de oitava (posição na pauta segue a LETRA). */
const LETTER_ORDER = ["C", "D", "E", "F", "G", "A", "B"];

interface WrittenNote {
  /** Nome grafado canônico, sem oitava (ex.: "Bb"). */
  name: string;
  /** Oitava escrita atribuída. */
  octave: number;
}

/**
 * Atribui oitava escrita a uma sequência ascendente de notas grafadas: sobe quando a
 * letra é ESTRITAMENTE anterior na ordem C..B (letra repetida com acidente ascendente —
 * F → F# na blues — permanece na mesma oitava). Fonte única usada pela pauta
 * (scaleToTex) e pelo playback (scalePlaybackSchedule).
 */
function assignWrittenOctaves(notes: string[], startOctave: number): WrittenNote[] {
  if (notes.length === 0) {
    throw new Error("Sequência de notas vazia");
  }
  let octave = startOctave;
  let prevLetterIdx = -1;

  return notes.map((rawName) => {
    const n = spell(rawName);
    if (Math.abs(n.accidental) > 1) {
      throw new Error(`Acidente duplo não suportado na pauta: "${rawName}"`);
    }
    const letterIdx = LETTER_ORDER.indexOf(n.letter);
    if (prevLetterIdx >= 0 && letterIdx < prevLetterIdx) {
      octave += 1;
    }
    prevLetterIdx = letterIdx;
    return { name: spelledName(n), octave };
  });
}

export interface ScaleToTexOptions {
  /** Token de duração alphaTex por nota (4 = semínima). Ritmos variados são da 2.5. */
  duration?: number;
  /** Oitava ESCRITA da 1ª nota em clave de Fá (região do pool E2–A3 do Módulo 1). */
  startOctave?: number;
  /**
   * BPM: emite `\tempo N`. OBRIGATÓRIO quando o tex dirige cursor (o eixo MIDI do
   * AlphaTab precisa casar com o clock — mecânica validada nº 3). Omitido = pauta
   * puramente estática, saída idêntica à da 2.2.
   */
  tempo?: number;
}

/**
 * alphaTex de uma sequência ascendente de notas grafadas (sem oitava), na clave dada.
 * Em SOL a escrita sobe uma 8ª, mesma convenção do noteToBassTex (mecânica validada
 * nº 5) — o áudio não muda, só a escrita.
 */
export function scaleToTex(notes: string[], clef: Clef = "F", opts: ScaleToTexOptions = {}): string {
  const duration = opts.duration ?? 4;
  const startOctave = (opts.startOctave ?? 2) + (clef === "G" ? 1 : 0);
  const tokens = assignWrittenOctaves(notes, startOctave).map(
    (w) => `:${duration} ${w.name.toLowerCase()}${w.octave}`
  );
  const tempoHeader = opts.tempo ? `\\tempo ${opts.tempo}\n` : "";
  return `${tempoHeader}\\clef ${CLEF_TOKEN[clef]}\n.\n${tokens.join(" ")}`;
}

/**
 * Notas no formato que Fretboard.highlightedNotes espera (nomes octave-agnostic,
 * resolvidos por pitch class via pitchClassOf). Grafia preservada quando o acidente
 * é simples; acidente duplo (que pitchClassOf não conhece) degrada enarmonicamente
 * (F## → G) — o highlight é por pitch class, então a posição acesa não mente.
 */
export function scaleToHighlight(notes: string[]): string[] {
  return notes.map((name) => {
    const n = spell(name);
    if (Math.abs(n.accidental) <= 1) {
      return spelledName(n);
    }
    return pitchClassName(midiToNoteName(60 + spelledPitchClass(n)));
  });
}

// ---------------------------------------------------------------------------
// Agenda de playback (2.3) — pura, testável sem áudio/UI
// ---------------------------------------------------------------------------

export interface ScheduledScaleNote {
  /** Nome grafado do motor, sem oitava (ex.: "Bb"). */
  name: string;
  /** Oitava ESCRITA em clave de Fá — mesma atribuição da pauta (assignWrittenOctaves). */
  writtenOctave: number;
  /** Onset em ms desde o início do playback (1ª nota sempre em 0). */
  timeMs: number;
  /** Duração da nota em ms (uniforme: 1 semínima). */
  durationMs: number;
}

export interface ScalePlaybackSchedule {
  notes: ScheduledScaleNote[];
  totalMs: number;
}

/**
 * Agenda o playback da escala: todas as notas como semínimas no BPM dado (ritmos
 * variados por nota são assunto do editor, 2.5). A oitava escrita vem da MESMA regra
 * da pauta — cursor e áudio ficam amarrados por construção. Tempos relativos ao zero
 * do playback; o t0 absoluto (clock do AudioContext) é responsabilidade do hook.
 */
export function scalePlaybackSchedule(
  notes: string[],
  bpm: number,
  opts: { startOctave?: number } = {}
): ScalePlaybackSchedule {
  const mpb = msPerBeat(bpm);
  const written = assignWrittenOctaves(notes, opts.startOctave ?? 2);
  return {
    notes: written.map((w, i) => ({
      name: w.name,
      writtenOctave: w.octave,
      timeMs: i * mpb,
      durationMs: mpb,
    })),
    totalMs: written.length * mpb,
  };
}

// ---------------------------------------------------------------------------
// Frases próprias (2.5) — sequência heterogênea de (nota, duração) por passo
// ---------------------------------------------------------------------------

export interface PhraseStep {
  /** Figura do catálogo do rhythm-generator (a UI da v1 oferece semínima/colcheia/mínima/pausa). */
  duration: FigureId;
  /**
   * Nome + oitava SOANTE, exatamente como o Fretboard fornece no clique (ex.: "A#1").
   * DECISÃO documentada (2.5): a frase guarda o rótulo do braço, que grafa por pitch
   * class com sustenido — "A#" onde a teoria de uma tonalidade pediria "Bb". Sem
   * contexto de tonalidade numa frase livre, sustenido é o default; a melhoria do
   * rótulo do braço é backlog (registrado desde a 2.2). null = pausa.
   */
  note: string | null;
  /**
   * Posição EXATA clicada no braço (2.6) — a tablatura usa ela (a mesma altura existe
   * em várias posições; a tab tem que mostrar a casa que o usuário escolheu).
   * Ausente → digitação automática como fallback.
   */
  position?: FretPosition;
  /** Continua o passo anterior (ligadura); só vale se ele tiver a mesma nota. */
  tie?: true;
}

/** O passo continua o anterior em vez de ser atacado? */
export function isTied(steps: readonly PhraseStep[], index: number): boolean {
  const step = steps[index];
  const before = steps[index - 1];
  return !!step?.tie && !!before && !isSilentStep(step) && !isSilentStep(before) && step.note === before.note;
}

/** Passo que não soa: pausa explícita OU passo de nota ainda sem nota escolhida. */
function isSilentStep(step: PhraseStep): boolean {
  return Boolean(FIGURES[step.duration].rest) || step.note === null;
}

/**
 * Passos da frase em alphaTex, com as barras da fórmula. O que passa da barra sai em duas figuras
 * ligadas (pausa, em duas pausas). `write` devolve o conteúdo do passo; null = silêncio.
 */
function phraseBody(
  steps: PhraseStep[],
  ts: TimeSignature | undefined,
  write: (step: PhraseStep, tied: boolean) => string | null
): string {
  const barLen = ts ? beatsPerBar(ts) : Infinity;
  const tokens: string[] = [];
  let at = 0; // dentro do compasso
  steps.forEach((step, i) => {
    let left = FIGURES[step.duration].beats;
    let tied = isTied(steps, i);
    while (left > 0) {
      if (at === barLen) {
        tokens.push("|");
        at = 0;
      }
      const piece = Math.min(left, snapBeats(barLen - at));
      for (const beats of splitBeats(piece)) {
        tokens.push(texBeat(beats, (isSilentStep(step) ? null : write(step, tied)) ?? "r"));
        tied = true;
      }
      at = snapBeats(at + piece);
      left = snapBeats(left - piece);
    }
  });
  return tokens.join(" ");
}

const signature = (ts?: TimeSignature) => (ts ? `\\ts ${ts.count} ${ts.unit}\n` : "");

/**
 * alphaTex da frase. `\tempo` SEMPRE presente (esta pauta é tocada com cursor —
 * mecânica validada nº 3). Escrita: oitava soante +1 em Fá (baixo escreve uma 8ª
 * acima do soante), +2 em Sol (mecânica nº 5). Pausas e passos incompletos viram
 * token `r` (placeholder honesto — nunca inventa altura). Frase vazia → só o header
 * (difere do throw do scaleToTex de propósito: frase em construção é estado normal;
 * a UI nem monta a pauta nesse caso).
 */
export function phraseToTex(steps: PhraseStep[], clef: Clef, tempo: number, ts?: TimeSignature): string {
  const clefShift = clef === "G" ? 1 : 0;
  const body = phraseBody(steps, ts, (step, tied) => {
    const name = pitchClassName(step.note!).toLowerCase();
    const writtenOctave = parseNote(step.note!).octave + 1 + clefShift;
    return `${name}${writtenOctave}${tied ? "{t}" : ""}`;
  });
  return `\\tempo ${tempo}\n${signature(ts)}\\clef ${CLEF_TOKEN[clef]}\n.\n${body}`;
}

/**
 * Agenda de playback da frase: onset acumula beats*msPerBeat de CADA passo (durações
 * heterogêneas, diferente da 2.3); pausas e passos incompletos avançam o tempo sem
 * gerar evento. Retorna o MESMO ScalePlaybackSchedule da 2.3 — por isso o
 * useScalePlayback serve sem mudança: writtenOctave = soante + 1 (clave de Fá), e o
 * hook toca written − 1 = a altura soante clicada no braço.
 */
// ---------------------------------------------------------------------------
// Tablatura (2.6) — variantes FRETTED dos geradores de tex
//
// Achado da investigação (AlphaTab 1.8.3): staff com notas por altura ("Pitched")
// tem a afinação ZERADA pelo importador e o renderer de tab só nasce com
// tuning.length > 0 — tab EXIGE notação `casa.corda` + \tuning. O visual da
// PARTITURA é preservado com \displaytranspose (12 em Fá = escrita +1 8ª; 24 em
// Sol = +2), reproduzindo as convenções já validadas do app.
// Enquanto scaleToTex (pitched) e scaleToFrettedTex coexistirem, o teste de
// consistência de ALTURAS entre os dois é o trava-divergência (consolidar num
// gerador único é backlog registrado no CONTEXTO).
// ---------------------------------------------------------------------------

/** Posição no braço: índice da corda (0 = mais grave, ordem da afinação) + casa. */
export interface FretPosition {
  stringIndex: number;
  fret: number;
}

/**
 * Digitação automática v1: a corda que dá a MENOR casa (>= 0); empate impossível em
 * afinações reais, mas o critério é a corda mais aguda. null se a altura está abaixo
 * da corda mais grave (não existe no instrumento).
 */
export function fretPositionFor(soundingMidi: number, tuning: string[]): FretPosition | null {
  let best: FretPosition | null = null;
  tuning.forEach((openString, stringIndex) => {
    const fret = soundingMidi - noteToMidi(openString);
    if (fret >= 0 && (best === null || fret <= best.fret)) {
      best = { stringIndex, fret };
    }
  });
  return best;
}

/** Header comum dos tex fretted: tempo + afinação (aguda→grave) + transposição de escrita + clave. */
function frettedHeader(clef: Clef, tempo: number, tuning: string[], ts?: TimeSignature): string {
  const tuningTokens = [...tuning]
    .reverse()
    .map((n) => n.toLowerCase())
    .join(" ");
  const displayTranspose = clef === "G" ? 24 : 12;
  return `\\tempo ${tempo}\n\\tuning ${tuningTokens}\n\\displaytranspose ${displayTranspose}\n${signature(ts)}\\clef ${CLEF_TOKEN[clef]}\n.\n`;
}

/** Token fretted: alphaTex conta cordas da mais aguda (1) pra mais grave. */
function frettedToken(position: FretPosition, beats: number, stringCount: number): string {
  return texBeat(beats, `${position.fret}.${stringCount - position.stringIndex}`);
}

/**
 * Variante fretted do scaleToTex: mesma atribuição de oitava escrita
 * (assignWrittenOctaves), soante = escrita − 1 8ª (convenção do baixo), posição via
 * digitação automática. Lança erro claro se alguma nota não existe no instrumento.
 */
export function scaleToFrettedTex(
  notes: string[],
  clef: Clef,
  opts: { tempo: number; tuning: string[]; startOctave?: number }
): string {
  const written = assignWrittenOctaves(notes, opts.startOctave ?? 2);
  const tokens = written.map((w) => {
    const soundingMidi = noteToMidi(`${w.name}${w.octave}`) - 12;
    const position = fretPositionFor(soundingMidi, opts.tuning);
    if (!position) {
      throw new Error(
        `Nota fora do alcance do instrumento: ${w.name}${w.octave} (soante abaixo da corda mais grave)`
      );
    }
    return frettedToken(position, 1, opts.tuning.length);
  });
  return frettedHeader(clef, opts.tempo, opts.tuning) + tokens.join(" ");
}

/**
 * Variante fretted do phraseToTex: usa a posição EXATA clicada de cada passo
 * (fallback: digitação automática pela altura); pausas e passos pendentes viram `r`.
 */
export function phraseToFrettedTex(
  steps: PhraseStep[],
  clef: Clef,
  tempo: number,
  tuning: string[],
  ts?: TimeSignature
): string {
  const place = (step: PhraseStep) => step.position ?? fretPositionFor(noteToMidi(step.note!), tuning);
  let last: FretPosition | null = null;
  const body = phraseBody(steps, ts, (step, tied) => {
    // Ligada fica na casa em que a nota começou, mesmo que o passo tenha outra posição.
    const position: FretPosition | null = tied && last ? last : place(step);
    last = position;
    if (!position) return null; // inalcançável no instrumento: silencioso, defensivo
    return `${tied ? "-" : position.fret}.${tuning.length - position.stringIndex}`;
  });
  return frettedHeader(clef, tempo, tuning, ts) + body;
}

export function phrasePlaybackSchedule(steps: PhraseStep[], bpm: number): ScalePlaybackSchedule {
  const mpb = msPerBeat(bpm);
  const notes: ScheduledScaleNote[] = [];
  let beat = 0;
  steps.forEach((step, i) => {
    const t = beat * mpb;
    const durationMs = FIGURES[step.duration].beats * mpb;
    if (isTied(steps, i)) {
      notes[notes.length - 1].durationMs += durationMs;
    } else if (!isSilentStep(step)) {
      notes.push({
        name: pitchClassName(step.note!),
        writtenOctave: parseNote(step.note!).octave + 1,
        timeMs: t,
        durationMs,
      });
    }
    beat = snapBeats(beat + FIGURES[step.duration].beats);
  });
  return { notes, totalMs: beat * mpb };
}
