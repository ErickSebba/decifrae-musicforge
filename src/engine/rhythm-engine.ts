/**
 * Lógica pura do modo Tap (leitura rítmica). Sem React, áudio ou AlphaTab — só tempo e
 * avaliação, totalmente testável. Tempos em milissegundos relativos ao "zero" da partitura
 * (depois do count-in, que é responsabilidade do orquestrador).
 */

export interface RhythmEvent {
  /** Duração em batidas (1 = semínima, 0.5 = colcheia, 2 = mínima, 4 = semibreve). */
  beats: number;
  /** Se true, é uma pausa: ocupa tempo mas não espera tap. */
  rest?: boolean;
  /** Se true, continua a nota anterior (ligadura): soa, mas não é atacada de novo. */
  tie?: boolean;
}

/**
 * Batida na grade de 1/48 de semínima, onde cabem semicolcheias e tercinas. Somar terços em ponto
 * flutuante não fecha o compasso; quem acumula tempo passa por aqui.
 */
export const snapBeats = (beats: number) => Math.round(beats * 48) / 48;

/** Fórmula de compasso (4/4 → { count: 4, unit: 4 }). */
export interface TimeSignature {
  count: number;
  unit: number;
}

/** Batidas (em semínimas) que preenchem um compasso da fórmula dada. */
export function beatsPerBar(ts: TimeSignature): number {
  return ts.count * (4 / ts.unit);
}

/** Compasso composto (6/8): cada pulso vale uma semínima pontuada. */
export const isCompound = (ts: TimeSignature) => ts.unit === 8 && ts.count % 3 === 0;

/** Semínimas em um pulso, que é o que o BPM da tela conta. */
export const pulseBeats = (ts: TimeSignature) => (isCompound(ts) ? 1.5 : 1);

/** Semínimas entre dois cliques: a unidade da fórmula (6/8 conta seis colcheias). */
export const clickBeats = (ts?: TimeSignature) => (ts ? 4 / ts.unit : 1);

/** O clique cai em um pulso? Só em 6/8 há cliques mais fracos no meio. */
export const isStrongClick = (index: number, ts?: TimeSignature) => !ts || !isCompound(ts) || index % 3 === 0;

/**
 * Agrupa os eventos em compassos exatos. Lança erro se algum evento atravessa a barra ou se
 * o último compasso fica incompleto — usado na validação dos níveis curados e no tex.
 */
export function splitIntoBars(events: RhythmEvent[], ts: TimeSignature): RhythmEvent[][] {
  const barLen = beatsPerBar(ts);
  const bars: RhythmEvent[][] = [];
  let current: RhythmEvent[] = [];
  let filled = 0;
  for (const ev of events) {
    if (snapBeats(filled + ev.beats) > barLen) {
      throw new Error(
        `Compasso quebrado: evento de ${ev.beats} batida(s) estoura o compasso ${bars.length + 1} (${filled}/${barLen})`
      );
    }
    current.push(ev);
    filled = snapBeats(filled + ev.beats);
    if (filled === barLen) {
      bars.push(current);
      current = [];
      filled = 0;
    }
  }
  if (filled !== 0) {
    throw new Error(`Compasso ${bars.length + 1} incompleto: soma ${filled}/${barLen}`);
  }
  return bars;
}

export interface RhythmPattern {
  /** Semínimas por minuto. */
  tempo: number;
  events: RhythmEvent[];
  /** Decide a unidade do metrônomo; sem ela, um clique por semínima. */
  timeSignature?: TimeSignature;
}

export interface TapWindows {
  perfectMs: number;
  goodMs: number;
}

/** "miss" = tocada fora de hora; "extra" = mais de um toque na vez da nota. */
export type TapResult = "perfect" | "good" | "miss" | "extra";

export const DEFAULT_WINDOWS: TapWindows = { perfectMs: 50, goodMs: 120 };

export function msPerBeat(tempo: number): number {
  return 60000 / tempo;
}

export function totalBeats(pattern: RhythmPattern): number {
  return pattern.events.reduce((sum, ev) => snapBeats(sum + ev.beats), 0);
}

export function patternDurationMs(pattern: RhythmPattern): number {
  return totalBeats(pattern) * msPerBeat(pattern.tempo);
}

/** Notas atacadas, em ms: a ligada só aumenta a anterior, e a pausa só ocupa tempo. */
function attacks(pattern: RhythmPattern): { at: number; ms: number }[] {
  const mpb = msPerBeat(pattern.tempo);
  const notes: { at: number; ms: number }[] = [];
  let beat = 0;
  for (const ev of pattern.events) {
    if (ev.tie && notes.length > 0) notes[notes.length - 1].ms += ev.beats * mpb;
    else if (!ev.rest) notes.push({ at: beat * mpb, ms: ev.beats * mpb });
    beat = snapBeats(beat + ev.beats);
  }
  return notes;
}

/** Tempo-alvo (ms) de cada nota que espera tap. */
export const expectedTapTimes = (pattern: RhythmPattern): number[] => attacks(pattern).map((n) => n.at);

/** Tempo (ms) de cada clique do metrônomo até o fim do padrão. */
export function metronomeClickTimes(pattern: RhythmPattern): number[] {
  const click = clickBeats(pattern.timeSignature);
  const clicks = Math.round(totalBeats(pattern) / click);
  return Array.from({ length: clicks }, (_, i) => i * click * msPerBeat(pattern.tempo));
}

/**
 * Agenda sonora do Ditado (1.6b): 1 "compasso" de pulso puro (lead-in, estabelece o
 * andamento) seguido do padrão com pulso de fundo + um tom em cada onset de NOTA (pausas
 * não soam). Tempos em ms relativos ao início do playback — puro, testável sem áudio.
 */
export interface DictationSchedule {
  pulseTimesMs: number[];
  noteTimesMs: number[];
  /** Duração de cada nota: é o que separa a mínima da semínima com pausa. */
  noteDurationsMs: number[];
  totalMs: number;
}

export function dictationSchedule(pattern: RhythmPattern, leadInClicks: number): DictationSchedule {
  const clickMs = clickBeats(pattern.timeSignature) * msPerBeat(pattern.tempo);
  const offset = leadInClicks * clickMs;
  const leadPulses = Array.from({ length: leadInClicks }, (_, i) => i * clickMs);
  return {
    pulseTimesMs: [...leadPulses, ...metronomeClickTimes(pattern).map((t) => t + offset)],
    noteTimesMs: attacks(pattern).map((n) => n.at + offset),
    noteDurationsMs: attacks(pattern).map((n) => n.ms),
    totalMs: offset + patternDurationMs(pattern),
  };
}

/** Nota de quem é a vez: de meio caminho da anterior (incluído) até meio caminho da seguinte. */
function turnAt(tapMs: number, targets: readonly number[]): number {
  let turn = 0;
  while (turn + 1 < targets.length && tapMs >= (targets[turn] + targets[turn + 1]) / 2) turn++;
  return turn;
}

/**
 * Avalia um toque: a nota só vale com um único toque na vez dela, dentro de `goodMs`. O segundo
 * toque anula a nota ("extra"), mesmo que o primeiro tenha acertado: bater sem parar não passa.
 * `judged` traz o resultado das notas que já receberam toque.
 */
export function judgeTap(
  tapMs: number,
  targets: readonly number[],
  judged: ReadonlyMap<number, TapResult> = new Map(),
  windows: TapWindows = DEFAULT_WINDOWS
): { result: TapResult; index: number } {
  const index = turnAt(tapMs, targets);
  if (judged.has(index)) return { result: "extra", index };
  const diff = Math.abs(tapMs - targets[index]);
  return { result: diff <= windows.perfectMs ? "perfect" : diff <= windows.goodMs ? "good" : "miss", index };
}

export type TapCounts = Record<TapResult, number>;

/** Quantas notas há em cada resultado. As que não aparecem não foram tocadas. */
export function countTaps(judged: ReadonlyMap<number, TapResult>): TapCounts {
  const counts: TapCounts = { perfect: 0, good: 0, miss: 0, extra: 0 };
  for (const result of judged.values()) counts[result]++;
  return counts;
}

/** Resumo por extenso: toda nota do trecho aparece em um grupo só. */
export function describeTaps(counts: TapCounts, total: number): string {
  const { perfect, good, miss, extra } = counts;
  const untouched = total - perfect - good - miss - extra;
  return `${perfect + good} de ${total} notas (${perfect} perfeitas, ${good} boas). Perdidas: ${miss} fora de hora, ${extra} com toque a mais, ${untouched} sem toque.`;
}

const DURATION_TOKEN: Record<number, string> = { 4: "1", 2: "2", 1: "4", 0.5: "8", 0.25: "16", 0.125: "32" };

/** Figura simples, pontuada (vale 1,5) ou de tercina (três no lugar de duas). */
function figureOf(beats: number): { token: string; effects: string[] } | null {
  for (const [length, effects] of [[beats, []], [beats / 1.5, ["d"]], [beats * 1.5, ["tu 3"]]] as const) {
    const token = DURATION_TOKEN[snapBeats(length)];
    if (token) return { token, effects: [...effects] };
  }
  return null;
}

/**
 * Uma batida em alphaTex: duração, conteúdo ("c3", "3.4", "r") e efeitos. Ponto de aumento e
 * tercina são efeitos e dividem as mesmas chaves com os outros. Duração sem figura única lança:
 * desenhar outra coisa deixaria a pauta e o cursor em tempos diferentes.
 */
export function texBeat(beats: number, content: string, effects: string[] = []): string {
  const figure = figureOf(beats);
  if (!figure) throw new Error(`Não há figura de ${beats} batida(s)`);
  const all = [...figure.effects, ...effects];
  return `:${figure.token} ${content}${all.length > 0 ? ` {${all.join(" ")}}` : ""}`;
}

const FIGURE_SIZES = [4, 3, 2, 1.5, 1, 3 / 4, 2 / 3, 1 / 2, 1 / 3, 1 / 4, 1 / 6, 1 / 12];

/** Durações com figura própria que somam a pedida, da maior para a menor (para ligar entre si). */
export function splitBeats(beats: number): number[] {
  const parts: number[] = [];
  for (let left = snapBeats(beats); left > 0; ) {
    const size = FIGURE_SIZES.find((s) => s <= left + 1e-9);
    if (!size) break;
    parts.push(size);
    left = snapBeats(left - size);
  }
  return parts;
}

/**
 * Clave de escrita (só notação — as alturas absolutas não mudam). Tokens do alphaTex
 * confirmados na fonte do AlphaTab (mapa de claves aceita "f4"/"g2").
 */
export type Clef = "F" | "G";
export const CLEF_TOKEN: Record<Clef, string> = { F: "F4", G: "G2" };

export interface PatternToTexOptions {
  pitch?: string;
  /** Se informada, emite `\ts` e separa os compassos com `|` (exige compassos exatos). */
  timeSignature?: TimeSignature;
  /** Clave de escrita (default fá — não quebra chamadores/testes existentes). */
  clef?: Clef;
}

/**
 * alphaTex do padrão, altura fixa (a altura não importa no Tap), clave configurável.
 * O `\tempo` precisa casar com `pattern.tempo`: assim o eixo de tempo (ms) do MIDI do AlphaTab
 * coincide com o nosso clock, e `updatePosition(elapsed)` posiciona o cursor em sincronia.
 */
export function patternToTex(pattern: RhythmPattern, options: PatternToTexOptions = {}): string {
  const clef = options.clef ?? "F";
  // Em sol a escrita sobe uma 8ª (convenção de guitarra): c3 → c4, região legível da pauta.
  const pitch = options.pitch ?? (clef === "G" ? "c4" : "c3");
  const clefToken = CLEF_TOKEN[clef];
  const eventToken = (ev: RhythmEvent) => texBeat(ev.beats, ev.rest ? "r" : ev.tie ? `${pitch}{t}` : pitch);

  const ts = options.timeSignature;
  const header = ts
    ? `\\tempo ${pattern.tempo}\n\\ts ${ts.count} ${ts.unit}\n\\clef ${clefToken}\n.\n`
    : `\\tempo ${pattern.tempo}\n\\clef ${clefToken}\n.\n`;
  const body = ts
    ? splitIntoBars(pattern.events, ts)
        .map((bar) => bar.map(eventToken).join(" "))
        .join(" | ")
    : pattern.events.map(eventToken).join(" ");
  return header + body;
}