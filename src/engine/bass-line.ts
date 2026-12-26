/**
 * Linha de baixo do usuário (etapa 3a). Puro. A linha é guardada por COMPASSO: mexer em uma
 * figura nunca empurra os compassos seguintes. O que falta para encher o compasso é silêncio.
 *
 * As alturas são as do tom em que a linha foi escrita (`transpose`). Em outro tom, a linha
 * anda inteira; só uma nota que sairia do braço muda de oitava sozinha.
 */

import type { ChordSheet } from "./chord-sheet";
import { noteToMidi, pitchClassOf } from "./note-utils";
import { beatsPerBar, CLEF_TOKEN, texBeat, type Clef, type TimeSignature } from "./rhythm-engine";
import { FIGURES, type FigureId } from "./rhythm-generator";
import { relativeMajorOf } from "./theory-engine";
import { fretPositionFor, type FretPosition } from "./theory-tex";

/** Última casa que o braço da tela mostra. */
export const LINE_FRETS = 12;

export interface LineStep {
  figure: FigureId;
  /** Altura soante; null = pausa. */
  midi: number | null;
  /** Corda escolhida (0 = mais grave): a mesma nota existe em mais de um lugar. */
  string: number | null;
  /** Continua a nota anterior (ligadura). Só na pauta do improviso; a linha escrita não usa. */
  tie?: true;
}

export type LineBar = LineStep[];

export interface BassLine {
  id: string;
  /** Posição da seção na cifra; null = a seção saiu do texto, mas a linha foi mantida. */
  section: number | null;
  name: string;
  /** Tom em que as alturas estão escritas, em semitons a partir da cifra. */
  transpose: number;
  bars: LineBar[];
  /** Entre as versões de uma seção, a que toca. */
  active: boolean;
}

/** Onde a próxima nota entra; step igual ao tamanho do compasso = depois da última. */
export interface LineCursor {
  bar: number;
  step: number;
}

export interface LineNote extends LineCursor {
  /** Início em semínimas, a partir do começo da seção. */
  beat: number;
  beats: number;
  midi: number;
}

export const stepBeats = (step: LineStep) => FIGURES[step.figure].beats;
export const isRest = (figure: FigureId) => Boolean(FIGURES[figure].rest);
export const barBeats = (bar: LineBar) => bar.reduce((sum, s) => sum + stepBeats(s), 0);

/** Compassos que a seção ocupa; seção que termina no meio de um compasso conta ele também. */
export const barCount = (sectionBeats: number, ts: TimeSignature) =>
  Math.ceil(sectionBeats / beatsPerBar(ts));

/** A figura pedida ou, se não couber, a maior do mesmo tipo que cabe. null = nenhuma. */
export function fittingFigure(figure: FigureId, room: number): FigureId | null {
  if (FIGURES[figure].beats <= room) return figure;
  const same = (Object.keys(FIGURES) as FigureId[])
    .filter((f) => isRest(f) === isRest(figure) && FIGURES[f].beats <= room)
    .sort((a, b) => FIGURES[b].beats - FIGURES[a].beats);
  return same[0] ?? null;
}

/** Espaço livre para o passo do cursor, contando o que ele mesmo ocupa. */
export function roomAt(bars: readonly LineBar[], at: LineCursor, ts: TimeSignature): number {
  const bar = bars[at.bar] ?? [];
  const own = bar[at.step] ? stepBeats(bar[at.step]) : 0;
  return beatsPerBar(ts) - barBeats(bar) + own;
}

const withBar = (bars: readonly LineBar[], index: number, bar: LineBar): LineBar[] => {
  const next = Array.from({ length: Math.max(bars.length, index + 1) }, (_, i) => bars[i] ?? []);
  next[index] = bar;
  return next;
};

/** Depois de escrever: próximo passo ou, com o compasso cheio, o compasso seguinte. */
function advance(bars: readonly LineBar[], at: LineCursor, count: number, ts: TimeSignature): LineCursor {
  const bar = bars[at.bar];
  if (at.step + 1 < bar.length || barBeats(bar) < beatsPerBar(ts)) return { bar: at.bar, step: at.step + 1 };
  return at.bar + 1 < count ? { bar: at.bar + 1, step: 0 } : { bar: at.bar, step: bar.length };
}

/**
 * Escreve nota (ou pausa, com note = null) no cursor: troca o passo que está ali ou acrescenta.
 * Figura que não cabe encolhe. Compasso cheio, sem espaço nenhum, devolve null.
 */
export function writeStep(
  bars: readonly LineBar[],
  at: LineCursor,
  figure: FigureId,
  note: { midi: number; string: number } | null,
  ts: TimeSignature,
  count: number
): { bars: LineBar[]; cursor: LineCursor } | null {
  const fit = fittingFigure(figure, roomAt(bars, at, ts));
  if (!fit || isRest(fit) !== (note === null)) return null;
  const step: LineStep = { figure: fit, midi: note?.midi ?? null, string: note?.string ?? null };
  const bar = [...(bars[at.bar] ?? [])];
  bar[at.step] = step;
  const next = withBar(bars, at.bar, bar);
  return { bars: next, cursor: advance(next, at, count, ts) };
}

/**
 * Escreve duas colcheias no cursor (as notas do cerco). Uma semínima que esteja ali dá lugar a
 * elas; o que vem depois não muda. null = não cabe.
 */
export function writePair(
  bars: readonly LineBar[],
  at: LineCursor,
  notes: readonly [{ midi: number; string: number }, { midi: number; string: number }],
  ts: TimeSignature,
  count: number
): { bars: LineBar[]; cursor: LineCursor } | null {
  const bar = bars[at.bar] ?? [];
  const own = bar[at.step];
  if (own ? stepBeats(own) !== 1 : roomAt(bars, at, ts) < 1) return null;
  const pair = notes.map((n): LineStep => ({ figure: "colcheia", ...n }));
  const next = withBar(bars, at.bar, [...bar.slice(0, at.step), ...pair, ...bar.slice(at.step + 1)]);
  return { bars: next, cursor: advance(next, { bar: at.bar, step: at.step + 1 }, count, ts) };
}

/** Muda a duração do passo do cursor, sem mudar a nota. null = não cabe ou não há o que mudar. */
export function changeFigure(
  bars: readonly LineBar[],
  at: LineCursor,
  figure: FigureId,
  ts: TimeSignature
): LineBar[] | null {
  const step = bars[at.bar]?.[at.step];
  if (!step || isRest(figure) !== isRest(step.figure)) return null;
  if (FIGURES[figure].beats > roomAt(bars, at, ts)) return null;
  return withBar(bars, at.bar, bars[at.bar].map((s, i) => (i === at.step ? { ...s, figure } : s)));
}

/** Próxima nota a partir do cursor (sem contar pausas); null = não há. */
export function nextNote(bars: readonly LineBar[], from: LineCursor, count: number): LineCursor | null {
  for (let bar = from.bar; bar < count; bar++) {
    const steps = bars[bar] ?? [];
    for (let step = bar === from.bar ? from.step : 0; step < steps.length; step++) {
      if (steps[step].midi !== null) return { bar, step };
    }
  }
  return null;
}

/** Troca só a altura, com o ritmo travado, e vai para a nota seguinte. null = acabaram as notas. */
export function changePitch(
  bars: readonly LineBar[],
  at: LineCursor,
  note: { midi: number; string: number },
  count: number
): { bars: LineBar[]; cursor: LineCursor } | null {
  const to = nextNote(bars, at, count);
  if (!to) return null;
  const next = withBar(bars, to.bar, bars[to.bar].map((s, i) => (i === to.step ? { ...s, ...note } : s)));
  return { bars: next, cursor: nextNote(next, { bar: to.bar, step: to.step + 1 }, count) ?? to };
}

export const removeStep = (bars: readonly LineBar[], at: LineCursor): LineBar[] =>
  withBar(bars, at.bar, (bars[at.bar] ?? []).filter((_, i) => i !== at.step));

/** Troca o passo com o vizinho do mesmo compasso; null = não há vizinho. */
export function moveStep(bars: readonly LineBar[], at: LineCursor, delta: -1 | 1): LineBar[] | null {
  const bar = [...(bars[at.bar] ?? [])];
  const to = at.step + delta;
  if (!bar[at.step] || !bar[to]) return null;
  [bar[at.step], bar[to]] = [bar[to], bar[at.step]];
  return withBar(bars, at.bar, bar);
}

/**
 * Compassos que cabem na fórmula: a linha pode ter sido escrita em outra. A figura que passa do
 * fim encolhe e as seguintes saem. Devolve a mesma lista quando tudo já cabe.
 */
export function fitBars(bars: LineBar[], ts: TimeSignature): LineBar[] {
  const barLen = beatsPerBar(ts);
  if (bars.every((bar) => barBeats(bar) <= barLen)) return bars;
  return bars.map((bar) => {
    const kept: LineBar = [];
    for (const step of bar) {
      const figure = fittingFigure(step.figure, barLen - barBeats(kept));
      if (figure) kept.push({ ...step, figure });
      if (figure !== step.figure) break;
    }
    return kept;
  });
}

export const isEmptyLine = (bars: readonly LineBar[]) => bars.every((b) => b.length === 0);

/** Notas com o tempo de cada uma. O que passar do fim da seção não soa. */
export function lineNotes(bars: readonly LineBar[], ts: TimeSignature, sectionBeats: number): LineNote[] {
  const notes: LineNote[] = [];
  bars.forEach((bar, b) => {
    let beat = b * beatsPerBar(ts);
    bar.forEach((step, s) => {
      const beats = stepBeats(step);
      if (step.midi !== null && beat < sectionBeats) {
        notes.push({ bar: b, step: s, beat, beats: Math.min(beats, sectionBeats - beat), midi: step.midi });
      }
      beat += beats;
    });
  });
  return notes;
}

// ---------------------------------------------------------------------------
// Tom
// ---------------------------------------------------------------------------

/** Menor e maior altura do braço mostrado. */
export const lineRange = (tuning: readonly string[]): [number, number] => {
  const open = tuning.map(noteToMidi);
  return [Math.min(...open), Math.max(...open) + LINE_FRETS];
};

/** Lugar da nota: na corda pedida, se der; senão, na posição mais perto da pestana. */
export function linePosition(midi: number, string: number | null, tuning: string[]): FretPosition {
  if (string !== null && tuning[string]) {
    const fret = midi - noteToMidi(tuning[string]);
    if (fret >= 0 && fret <= LINE_FRETS) return { stringIndex: string, fret };
  }
  return fretPositionFor(midi, tuning) ?? { stringIndex: 0, fret: 0 };
}

/** Compassos da linha no tom pedido. No tom em que foi escrita, são os mesmos. */
export function barsAt(line: Pick<BassLine, "bars" | "transpose">, transpose: number, tuning: string[]): LineBar[] {
  const semitones = transpose - line.transpose;
  if (semitones === 0) return line.bars;
  const [low, high] = lineRange(tuning);
  const midis = line.bars.flat().flatMap((s) => (s.midi === null ? [] : [s.midi]));
  const inside = (shift: number) => midis.every((m) => m + shift >= low && m + shift <= high);
  const shift =
    [semitones, semitones - 12, semitones + 12]
      .sort((a, b) => Math.abs(a) - Math.abs(b))
      .find(inside) ?? semitones;
  return line.bars.map((bar) =>
    bar.map((step) => {
      if (step.midi === null) return step;
      let midi = step.midi + shift;
      while (midi < low) midi += 12;
      while (midi > high) midi -= 12;
      return { ...step, midi, string: linePosition(midi, step.string, tuning).stringIndex };
    })
  );
}

// ---------------------------------------------------------------------------
// Seções
// ---------------------------------------------------------------------------

/** A linha que toca em uma seção. */
export const activeLine = (lines: readonly BassLine[], section: number) => {
  const own = lines.filter((l) => l.section === section);
  return own.find((l) => l.active) ?? own[0];
};

const sectionKeys = (sheet: ChordSheet) => sheet.sections.map((s) => s.name.trim().toLowerCase());

/**
 * Para cada seção da cifra antiga, a posição dela na nova; null = não existe mais. Vale o nome:
 * primeiro na mesma ordem, depois as que mudaram de lugar. Com o mesmo número de seções, a que
 * sobrou na mesma posição só trocou de nome.
 */
export function matchSections(before: ChordSheet, after: ChordSheet): (number | null)[] {
  const a = sectionKeys(before);
  const b = sectionKeys(after);
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] =
        a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    }
  }
  const result: (number | null)[] = a.map(() => null);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) result[i++] = j++;
    else if (common[i + 1][j] >= common[i][j + 1]) i++;
    else j++;
  }
  const free = (j: number) => j < b.length && !result.includes(j);
  a.forEach((name, i) => {
    if (result[i] !== null) return;
    const moved = b.findIndex((other, j) => other === name && free(j));
    if (moved !== -1) result[i] = moved;
  });
  if (a.length === b.length) {
    a.forEach((_, i) => {
      if (result[i] === null && free(i)) result[i] = i;
    });
  }
  return result;
}

/** Cópia da versão que toca, já escolhida, para mudar sem perder a original. */
export function addVersion(
  lines: readonly BassLine[],
  source: Pick<BassLine, "section" | "transpose" | "bars">,
  id: string
): BassLine[] {
  const own = lines.filter((l) => l.section === source.section);
  const number = Math.max(0, ...own.map((l) => Number(/(\d+)$/.exec(l.name)?.[1] ?? 0))) + 1;
  return [
    ...lines.map((l) => (l.section === source.section ? { ...l, active: false } : l)),
    { ...source, id, name: `Versão ${number}`, active: true },
  ];
}

export const chooseVersion = (lines: readonly BassLine[], section: number, id: string): BassLine[] =>
  lines.map((l) => (l.section === section ? { ...l, active: l.id === id } : l));

/** Leva as linhas para a cifra editada. Seção que sumiu deixa a linha guardada, sem lugar. */
export function realignLines(lines: BassLine[], before: ChordSheet, after: ChordSheet): BassLine[] {
  if (lines.length === 0) return lines;
  const target = matchSections(before, after);
  return lines.map((l) => (l.section === null ? l : { ...l, section: target[l.section] ?? null }));
}

/** Confere o que veio do banco ou da tela. */
export function isValidLines(value: unknown, sheet: ChordSheet): value is BassLine[] {
  const validStep = (s: LineStep) =>
    s.figure in FIGURES &&
    (isRest(s.figure) ? s.midi === null : Number.isInteger(s.midi) && s.midi! >= 0 && s.midi! <= 127);
  return (
    Array.isArray(value) &&
    (value as BassLine[]).every(
      (l) =>
        typeof l.id === "string" &&
        (l.section === null || (Number.isInteger(l.section) && l.section >= 0 && l.section < sheet.sections.length)) &&
        Number.isInteger(l.transpose) &&
        Array.isArray(l.bars) &&
        l.bars.every((bar) => Array.isArray(bar) && bar.every(validStep))
    )
  );
}

// ---------------------------------------------------------------------------
// Partitura e tablatura
// ---------------------------------------------------------------------------

/** Pausas que completam o compasso, da menor para a maior. */
function fillingRests(beats: number): number[] {
  const rests: number[] = [];
  let left = beats;
  for (const size of [4, 2, 1, 0.5]) {
    for (; left >= size; left -= size) rests.unshift(size);
  }
  return rests;
}

const SIGNATURES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const RARE_SIGNATURES = ["C#", "Gb", "Cb"];

/** Tom maior da armadura. D# e G# maiores não têm armadura: viram Eb e Ab, que soam igual. */
export function keyToken(key: string): string {
  const major = key.endsWith("m") ? relativeMajorOf(key.slice(0, -1)) : key;
  return SIGNATURES.includes(major) || RARE_SIGNATURES.includes(major) ? major : SIGNATURES[pitchClassOf(major)];
}

/**
 * alphaTex da seção, com armadura, compassos e o nome do acorde sobre a nota em que ele entra.
 * Sempre em casa.corda: é o que permite trocar entre partitura e tablatura.
 */
export function lineToTex(
  bars: readonly LineBar[],
  opts: {
    ts: TimeSignature;
    count: number;
    clef: Clef;
    /** Semínimas por minuto. */
    tempo: number;
    key: string | null;
    tuning: string[];
    chords: readonly { symbol: string; start: number }[];
  }
): string {
  const { ts, count, clef, tempo, key, tuning } = opts;
  const header = [
    `\\tempo ${Math.round(tempo)}`,
    `\\tuning ${[...tuning].reverse().map((n) => n.toLowerCase()).join(" ")}`,
    `\\displaytranspose ${clef === "G" ? 24 : 12}`,
    `\\ts ${ts.count} ${ts.unit}`,
    ...(key ? [`\\ks ${keyToken(key)}`] : []),
    `\\clef ${CLEF_TOKEN[clef]}`,
  ];
  const barLen = beatsPerBar(ts);
  let next = 0;
  const body = Array.from({ length: count }, (_, b) => {
    const bar = bars[b] ?? [];
    let end = b * barLen;
    const tokens = bar.map((step) => {
      const at = step.midi === null ? null : linePosition(step.midi, step.string, tuning);
      const beats = stepBeats(step);
      const pitch = at ? `${step.tie ? "-" : at.fret}.${tuning.length - at.stringIndex}` : "r";
      return { beats, content: pitch, end: (end += beats) };
    });
    for (const beats of fillingRests(barLen - barBeats(bar))) {
      tokens.push({ beats, content: "r", end: (end += beats) });
    }
    return tokens
      .map(({ beats, content, end }) => {
        const names: string[] = [];
        while (next < opts.chords.length && opts.chords[next].start < end) names.push(opts.chords[next++].symbol);
        const text = names.join(" ").replace(/["\\]/g, "");
        return texBeat(beats, content, names.length > 0 ? [`txt "${text}"`] : []);
      })
      .join(" ");
  });
  return `${header.join("\n")}\n.\n${body.join(" | ")}`;
}

// ---------------------------------------------------------------------------
// Pontos de partida
// ---------------------------------------------------------------------------

/** Preenche a seção com a nota de apoio de cada acorde, sustentada até a troca. */
export function rootLine(
  chords: readonly { support: number | null; start: number; end: number }[],
  count: number,
  ts: TimeSignature,
  tuning: string[]
): LineBar[] {
  const barLen = beatsPerBar(ts);
  const bars: LineBar[] = Array.from({ length: count }, () => []);
  const notes = (Object.keys(FIGURES) as FigureId[])
    .filter((f) => !isRest(f))
    .sort((a, b) => FIGURES[b].beats - FIGURES[a].beats);
  for (const { support, start, end } of chords) {
    for (let at = start; at < end; ) {
      const bar = Math.floor(at / barLen);
      const room = Math.min(end, (bar + 1) * barLen) - at;
      // Acorde não entendido vira pausa.
      const figure =
        support === null
          ? fittingFigure("pausa-seminima", room)
          : (notes.find((f) => FIGURES[f].beats <= room) ?? null);
      if (!figure) break;
      bars[bar].push({
        figure,
        midi: support,
        string: support === null ? null : linePosition(support, null, tuning).stringIndex,
      });
      at += FIGURES[figure].beats;
    }
  }
  return bars;
}
