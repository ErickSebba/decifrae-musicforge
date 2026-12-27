import { beatsPerBar, snapBeats, splitIntoBars, type RhythmEvent, type TimeSignature } from "./rhythm-engine";
import type { TapLevel } from "./levels";

/**
 * Gerador de ritmo (3c-1): produz um padrão NOVO a cada tentativa a partir do perfil do
 * nível (vocabulário + fórmula + estrutura). Puro e determinístico via RNG injetável —
 * mesmo padrão do pickRandomNote da 1.4. Dois jeitos de encher o compasso: figura a figura ou,
 * nos níveis com `cells`, por grupos prontos (síncope, 6/8, semicolcheias e tercinas).
 */

/** Catálogo de figuras. `beats` em semínimas (mesma unidade do RhythmEvent). */
const FIGURE_DEFS = {
  seminima: { beats: 1 },
  minima: { beats: 2 },
  semibreve: { beats: 4 },
  colcheia: { beats: 0.5 },
  "seminima-pontuada": { beats: 1.5 },
  "minima-pontuada": { beats: 3 },
  "colcheia-pontuada": { beats: 0.75 },
  semicolcheia: { beats: 0.25 },
  tercina: { beats: 1 / 3 },
  "pausa-seminima": { beats: 1, rest: true },
  "pausa-colcheia": { beats: 0.5, rest: true },
  "pausa-semicolcheia": { beats: 0.25, rest: true },
  "pausa-tercina": { beats: 1 / 3, rest: true },
} as const satisfies Record<string, RhythmEvent>;

export type FigureId = keyof typeof FIGURE_DEFS;

/** Visão tipada como RhythmEvent (o literal do as const não expõe `rest` nas notas). */
export const FIGURES: Record<FigureId, RhythmEvent> = FIGURE_DEFS;

/** Nomes de exibição (UI) — o modelo usa os ids. */
export const FIGURE_LABELS: Record<FigureId, string> = {
  seminima: "semínima",
  minima: "mínima",
  semibreve: "semibreve",
  colcheia: "colcheia",
  "seminima-pontuada": "semínima pontuada",
  "minima-pontuada": "mínima pontuada",
  "colcheia-pontuada": "colcheia pontuada",
  semicolcheia: "semicolcheia",
  tercina: "colcheia de tercina",
  "pausa-seminima": "pausa de semínima",
  "pausa-colcheia": "pausa de colcheia",
  "pausa-semicolcheia": "pausa de semicolcheia",
  "pausa-tercina": "pausa de tercina",
};

/** Grupo de figuras que entra inteiro, sempre a partir de um múltiplo da própria duração. */
export type RhythmCell = readonly FigureId[];

const cellBeats = (cell: RhythmCell) => cell.reduce((sum, f) => snapBeats(sum + FIGURES[f].beats), 0);

/** Fonte de aleatoriedade injetável: retorna [0, 1). */
export type Rng = () => number;

/**
 * Regras anti-degenerescência (por tentativa de compasso, com re-sorteio limitado):
 * - R1 (dura): todo compasso tem >=1 nota tocada — nunca um compasso 100% pausa. Se os
 *   re-sorteios esgotarem, fallback determinístico: preenche só com figuras de nota.
 * - R2 (variedade): quando o vocabulário tem >=2 figuras, dois compassos consecutivos não
 *   podem ser idênticos. Se os re-sorteios esgotarem (espaço combinatório pequeno), aceita
 *   o último compasso válido — a regra relaxa, o gerador nunca trava.
 * O limite vale também pro preenchimento estrutural: se nenhuma figura couber no espaço
 * restante (beco sem saída), a tentativa falha; MAX_BAR_ATTEMPTS becos seguidos → erro
 * claro (vocabulário incapaz de fechar a fórmula), em vez de loop infinito.
 */
const MAX_BAR_ATTEMPTS = 12;
/** Sorteios até o trecho trazer o que o nível ensina. */
const MAX_FOCUS_ATTEMPTS = 60;

function pickFrom<T>(items: T[], rng: Rng): T {
  return items[Math.floor(rng() * items.length)];
}

function sameBar(a: RhythmEvent[], b: RhythmEvent[]): boolean {
  return (
    a.length === b.length &&
    a.every((ev, i) => ev.beats === b[i].beats && Boolean(ev.rest) === Boolean(b[i].rest))
  );
}

/**
 * Uma tentativa de encher o compasso; null se chegar num resto que nenhuma figura cobre.
 * No contratempo só entra figura que completa o tempo: nota longa ali é síncope, assunto de
 * um nível próprio. Duas pausas de colcheia no mesmo tempo seriam uma pausa de semínima.
 */
function tryFillBar(figures: FigureId[], barLen: number, rng: Rng): RhythmEvent[] | null {
  const bar: RhythmEvent[] = [];
  let remaining = barLen;
  while (remaining > 0) {
    const offBeat = !Number.isInteger(barLen - remaining);
    const afterRest = Boolean(bar[bar.length - 1]?.rest);
    const fitting = figures.filter(
      (f) =>
        FIGURES[f].beats <= remaining &&
        (!offBeat || (FIGURES[f].beats === 0.5 && !(afterRest && FIGURES[f].rest)))
    );
    if (fitting.length === 0) return null;
    const fig = FIGURES[pickFrom(fitting, rng)];
    bar.push({ ...fig });
    remaining -= fig.beats;
  }
  return bar;
}

/** Uma tentativa de encher o compasso com grupos; null se nenhum couber no resto. */
function tryFillCells(cells: readonly RhythmCell[], barLen: number, rng: Rng): RhythmEvent[] | null {
  const bar: RhythmEvent[] = [];
  for (let at = 0; at < barLen; ) {
    const fitting = cells.filter((c) => at + cellBeats(c) <= barLen && at % cellBeats(c) === 0);
    if (fitting.length === 0) return null;
    const cell = pickFrom(fitting, rng);
    bar.push(...cell.map((f) => ({ ...FIGURES[f] })));
    at += cellBeats(cell);
  }
  return bar;
}

/** O grupo aparece no compasso, no lugar em que ele pode entrar? */
function hasCell(bar: RhythmEvent[], cell: RhythmCell): boolean {
  let at = 0;
  return bar.some((ev, i) => {
    const here = at % cellBeats(cell) === 0 && sameBar(bar.slice(i, i + cell.length), cell.map((f) => FIGURES[f]));
    at = snapBeats(at + ev.beats);
    return here;
  });
}

/**
 * Gera UM compasso que fecha exatamente a fórmula, com as regras R1/R2. `previousBar`
 * habilita a R2. Lança se o vocabulário não tiver figura de nota ou não fechar a fórmula.
 */
export function generateBar(
  vocabulary: FigureId[],
  ts: TimeSignature,
  rng: Rng = Math.random,
  previousBar?: RhythmEvent[],
  cells?: readonly RhythmCell[]
): RhythmEvent[] {
  const barLen = beatsPerBar(ts);
  const noteFigures = vocabulary.filter((f) => !FIGURES[f].rest);
  if (noteFigures.length === 0) {
    throw new Error(`Vocabulário sem figura de nota: [${vocabulary.join(", ")}]`);
  }

  const fill = (figures: FigureId[]) =>
    cells
      ? tryFillCells(cells.filter((c) => c.every((f) => figures.includes(f))), barLen, rng)
      : tryFillBar(figures, barLen, rng);

  let deadEnds = 0;
  let repeatedButValid: RhythmEvent[] | null = null; // reprovado só na R2

  for (let attempt = 0; attempt < MAX_BAR_ATTEMPTS; attempt++) {
    const bar = fill(vocabulary);
    if (bar === null) {
      deadEnds++;
      continue;
    }
    if (!bar.some((ev) => !ev.rest)) continue; // R1: re-sorteia
    if (previousBar && vocabulary.length >= 2 && sameBar(bar, previousBar)) {
      repeatedButValid = bar; // R2: re-sorteia, mas guarda como plano B
      continue;
    }
    return bar;
  }

  if (deadEnds === MAX_BAR_ATTEMPTS) {
    throw new Error(
      `Não foi possível fechar um compasso de ${barLen} batida(s) com o vocabulário ` +
        `[${vocabulary.join(", ")}] após ${MAX_BAR_ATTEMPTS} tentativas`
    );
  }
  if (repeatedButValid) return repeatedButValid; // R2 relaxa: melhor repetir que travar

  // R1 esgotou os sorteios (RNG viciado em pausas): fecha só com notas.
  const fallback = fill(noteFigures);
  if (fallback === null) {
    throw new Error(
      `Não foi possível fechar um compasso de ${barLen} batida(s) só com as figuras de ` +
        `nota [${noteFigures.join(", ")}]`
    );
  }
  return fallback;
}

/**
 * Gera UMA passada do nível (`structure.bars` compassos). No `loop` a mesma passada repete
 * `repeats`× (expansão feita por levelToPattern) — o aluno reencontra o trecho que acabou
 * de ler, como no comportamento dos níveis curados.
 */
export function generateLevelPass(level: TapLevel, rng: Rng = Math.random): RhythmEvent[] {
  const { focus, cells, timeSignature: ts } = level;
  const teaches = (pass: RhythmEvent[]) =>
    cells
      ? splitIntoBars(pass, ts).some((bar) => hasCell(bar, cells[0]))
      : !focus || pass.some((ev) => ev.beats === FIGURES[focus].beats && !!ev.rest === !!FIGURES[focus].rest);
  let pass = drawPass(level, rng);
  for (let i = 0; i < MAX_FOCUS_ATTEMPTS && !teaches(pass); i++) pass = drawPass(level, rng);
  return level.ties ? tieBars(pass, ts, rng) : pass;
}

/** Liga compassos vizinhos: a última nota de um continua na primeira do outro. Sempre ao menos uma. */
function tieBars(pass: RhythmEvent[], ts: TimeSignature, rng: Rng): RhythmEvent[] {
  const bars = splitIntoBars(pass, ts);
  const able = bars.flatMap((bar, i) => {
    const before = bars[i - 1];
    return before && !bar[0].rest && !before[before.length - 1].rest ? [i] : [];
  });
  const always = pickFrom(able, rng);
  return bars.flatMap((bar, i) =>
    able.includes(i) && (i === always || rng() < 0.5) ? [{ ...bar[0], tie: true }, ...bar.slice(1)] : bar
  );
}

function drawPass(level: TapLevel, rng: Rng): RhythmEvent[] {
  const events: RhythmEvent[] = [];
  let previous: RhythmEvent[] | undefined;
  for (let i = 0; i < level.structure.bars; i++) {
    const bar = generateBar(level.vocabulary, level.timeSignature, rng, previous, level.cells);
    events.push(...bar);
    previous = bar;
  }
  return events;
}