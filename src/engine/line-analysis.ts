/**
 * Leitura da linha de baixo (etapas 3b, 3c e 7): função de cada nota, aproximações, níveis e
 * sugestões. Puro. Descreve o que foi escrito; nunca dá nota nem marca certo ou errado.
 *
 * Regras e fontes em docs/plano-improviso-e-ouvido.md, seção 3.
 */

import type { LineNote } from "./bass-line";
import type { Chord } from "./chord";
import type { ChartSection } from "./song-chart";
import { midiToNoteName, pitchClassName, pitchClassOf } from "./note-utils";
import { interval, majorScale, modeScale, naturalMinorScale, transpose } from "./theory-engine";

/** Acorde no tempo da seção. */
export interface LineChord {
  symbol: string;
  chord: Chord | null;
  start: number;
  end: number;
}

export type ApproachKind = "chromatic" | "scale" | "dominant";

export const APPROACH_LABELS: Record<ApproachKind, string> = {
  chromatic: "cromática",
  scale: "da escala",
  dominant: "dominante",
};

export interface ReadNote extends LineNote {
  /** Nome grafado conforme o acorde e o tom. */
  name: string;
  /** Função no acorde: "T", "♭3", "5"...; null = fora do acorde ou acorde não entendido. */
  degree: string | null;
  /** Como prepara a nota seguinte; vazio = não prepara. */
  approach: ApproachKind[];
  /** O que ela prepara: o próximo acorde ou a 5ª do acorde atual. */
  approachTo: string | null;
  /** Uma das duas notas de um cerco: meio tom acima e meio tom abaixo da chegada. */
  enclosure: boolean;
}

/** A nota prepara outra, por aproximação ou por cerco. */
export const prepares = (note: ReadNote) => note.approach.length > 0 || note.enclosure;

/** Acordes da seção, cada um com o tempo em que entra e sai. */
export function lineChords(section: ChartSection): LineChord[] {
  let end = 0;
  return section.chords.map(({ placed, beats }) => {
    const start = end;
    end += beats;
    return { symbol: placed.symbol, chord: placed.chord, start, end };
  });
}

/** Acordes seguidos com o mesmo apoio (D9, D4, D): para a linha, é um trecho só. */
export interface LineSpan {
  symbol: string;
  chord: Chord | null;
  support: number | null;
  start: number;
  end: number;
}

const lastOf = <T>(list: readonly T[]): T | null => list[list.length - 1] ?? null;
const mod12 = (n: number) => ((n % 12) + 12) % 12;
export const supportOf = (chord: Chord) => chord.bass ?? chord.root;
const fifthOf = (chord: Chord) => chord.tones.find((t) => t.role === "5")?.note ?? null;
const PRETTY: Record<string, string> = { b: "♭", "#": "♯" };
const pretty = (text: string) => text.replace(/[b#]/g, (c) => PRETTY[c]);

export function lineSpans(chords: readonly LineChord[]): LineSpan[] {
  const spans: LineSpan[] = [];
  for (const { symbol, chord, start, end } of chords) {
    const support = chord ? pitchClassOf(supportOf(chord)) : null;
    const last = spans[spans.length - 1];
    if (last && support !== null && last.support === support) last.end = end;
    else spans.push({ symbol, chord, support, start, end });
  }
  return spans;
}

const scaleOfKey = (key: string | null) =>
  !key ? [] : key.endsWith("m") ? naturalMinorScale(key.slice(0, -1)) : majorScale(key);

/** Escala do tom com as notas do acorde no lugar das de mesma letra (em Sol, E troca G por G#). */
function adjusted(scale: string[], chord: Chord | null): string[] {
  if (!chord) return scale;
  const own = new Map(chord.tones.map((t) => [t.note[0], t.note]));
  const kept = scale.map((n) => own.get(n[0]) ?? n);
  return [...new Set([...kept, ...own.values()])];
}

/** Escala que combina com o tipo do acorde: maior, menor ou mixolídia (sétima menor). */
function scaleOfChord(chord: Chord): string[] {
  const has = (degree: string) => chord.tones.some((t) => t.degree === degree);
  const mode = has("b3") ? "aeolian" : has("b7") ? "mixolydian" : "ionian";
  return adjusted(modeScale(chord.root, mode), chord);
}

/** Nome da nota pelo acorde ou pelo tom; sem nenhum dos dois, com sustenido. */
export function spellMidi(midi: number, chord: Chord | null, key: string | null): string {
  const pc = mod12(midi);
  const known = [...(chord ? [supportOf(chord), ...chord.tones.map((t) => t.note)] : []), ...scaleOfKey(key)];
  const simple = known.filter((n) => n.length <= 2);
  return simple.find((n) => pitchClassOf(n) === pc) ?? pitchClassName(midiToNoteName(midi));
}

export function degreeOf(midi: number, chord: Chord): string | null {
  const pc = mod12(midi);
  if (pc === pitchClassOf(supportOf(chord))) return "T";
  const tone = chord.tones.find((t) => pitchClassOf(t.note) === pc);
  return tone ? pretty(tone.role === "T" ? "1" : tone.degree) : null;
}

/** Notas da escala aceitas ao chegar em `to`, vindo de `from`. */
function acceptedScale(from: Chord | null, to: Chord, key: string | null): Set<number> {
  const scale = scaleOfKey(key);
  return new Set([...adjusted(scale, from), ...adjusted(scale, to), ...scaleOfChord(to)].map(pitchClassOf));
}

/** Nota de chegada: a classe e, se já foi escrita, a altura exata. */
interface Target {
  pc: number;
  midi: number | null;
}

/**
 * Tipos de aproximação de `midi` para a altura `target`. Com a nota de chegada conhecida, a
 * distância é a real; sem ela (próxima seção), vale a menor distância em qualquer oitava.
 */
function approachKinds(
  midi: number,
  target: Target,
  scale: Set<number>,
  current: number | null
): ApproachKind[] {
  const gap = mod12(midi - target.pc);
  const distance = target.midi === null ? Math.min(gap, 12 - gap) : Math.abs(midi - target.midi);
  const kinds: ApproachKind[] = [];
  const moves = mod12(midi) !== current; // repetir a tônica atual não é movimento
  if (moves && distance === 1) kinds.push("chromatic");
  if (moves && (distance === 1 || distance === 2) && scale.has(mod12(midi))) kinds.push("scale");
  if (gap === 7) kinds.push("dominant");
  return kinds;
}

export interface LineContext {
  chords: readonly LineChord[];
  key: string | null;
  /** Primeiro acorde da seção seguinte; a última nota também pode preparar ele. */
  after?: Chord | null;
}

export interface Transition {
  from: LineSpan;
  to: LineSpan;
  /** Último ataque antes da troca; null = nenhum. */
  note: ReadNote | null;
  /** Os dois últimos ataques cercam a chegada. */
  enclosed: boolean;
  /** false = trecho curto demais ou acorde não entendido: nada é pedido. */
  asked: boolean;
}

export interface LineReading {
  notes: ReadNote[];
  spans: LineSpan[];
  /** Trocas de acorde dentro da seção. */
  transitions: Transition[];
}

export function readLine(notes: readonly LineNote[], context: LineContext): LineReading {
  const { chords, key, after } = context;
  const spans = lineSpans(chords);
  const chordAt = (beat: number) => chords.find((c) => beat >= c.start && beat < c.end)?.chord ?? null;
  const read = notes.map((note): ReadNote => {
    const chord = chordAt(note.beat);
    return {
      ...note,
      name: spellMidi(note.midi, chord, key),
      degree: chord && degreeOf(note.midi, chord),
      approach: [],
      approachTo: null,
      enclosure: false,
    };
  });

  const inSpan = (span: LineSpan) => read.filter((n) => n.beat >= span.start && n.beat < span.end);
  /** Marca o cerco: `a` e `b`, em qualquer ordem, a meio tom de cada lado da chegada. */
  const enclose = (a: ReadNote | undefined, b: ReadNote | null, target: Target, symbol: string) => {
    if (!a || !b || Math.abs(a.midi - b.midi) !== 2) return false;
    const middle = (a.midi + b.midi) / 2;
    if (target.midi === null ? mod12(middle) !== target.pc : middle !== target.midi) return false;
    for (const note of [a, b]) {
      note.enclosure = true;
      note.approachTo ??= symbol;
    }
    return true;
  };
  const prepare = (from: LineSpan, chord: Chord, symbol: string, arrival: ReadNote | null) => {
    const inside = inSpan(from);
    const note = lastOf(inside);
    const pc = pitchClassOf(supportOf(chord));
    if (!note || pc === from.support) return { note, enclosed: false };
    const scale = acceptedScale(from.chord, chord, key);
    const landsOnRoot = !!arrival && mod12(arrival.midi) === pc;
    const root: Target = { pc, midi: landsOnRoot ? arrival.midi : null };
    const kinds = approachKinds(note.midi, root, scale, from.support);
    let enclosed = enclose(inside[inside.length - 2], note, root, symbol);
    if (arrival && !landsOnRoot && degreeOf(arrival.midi, chord)) {
      // Quem começa o acorde na 3ª ou na 5ª prepara essa nota, e não a tônica.
      const target: Target = { pc: mod12(arrival.midi), midi: arrival.midi };
      kinds.push(...approachKinds(note.midi, target, scale, from.support).filter((k) => k !== "dominant"));
      enclosed = enclose(inside[inside.length - 2], note, target, symbol) || enclosed;
    }
    note.approach = [...new Set([...note.approach, ...kinds])];
    if (kinds.length > 0) note.approachTo ??= symbol;
    return { note, enclosed };
  };

  const transitions = spans.slice(0, -1).map((from, i): Transition => {
    const to = spans[i + 1];
    const arrival = read.find((n) => n.beat === to.start) ?? null;
    const { note, enclosed } = to.chord
      ? prepare(from, to.chord, to.symbol, arrival)
      : { note: lastOf(inSpan(from)), enclosed: false };
    return { from, to, note, enclosed, asked: !!from.chord && !!to.chord && from.end - from.start >= 2 };
  });

  // Último acorde: vale chegar de volta ao começo da seção ou à seção seguinte. Nunca é pedido.
  const last = lastOf(spans);
  if (last && spans[0].chord && spans.length > 1) {
    prepare(last, spans[0].chord, spans[0].symbol, read.find((n) => n.beat === 0) ?? null);
  }
  if (last && after) prepare(last, after, after.symbol, null);

  // A 5ª do acorde atual também pode ser preparada, no meio dele.
  read.forEach((note, i) => {
    const next = read[i + 1];
    const chord = chordAt(note.beat);
    if (!next || !chord || chordAt(next.beat) !== chord) return;
    const fifth = fifthOf(chord);
    if (!fifth || mod12(next.midi) !== pitchClassOf(fifth)) return;
    const target: Target = { pc: pitchClassOf(fifth), midi: next.midi };
    const before = read[i - 1];
    if (before && chordAt(before.beat) === chord) enclose(before, note, target, `5ª de ${chord.symbol}`);
    if (note.degree || prepares(note)) return;
    note.approach = approachKinds(note.midi, target, acceptedScale(chord, chord, key), null);
    if (note.approach.length > 0) note.approachTo = `5ª de ${chord.symbol}`;
  });

  return { notes: read, spans, transitions };
}

/** Texto curto da nota na grade: função, aproximação ou "fora". */
export function noteRole(note: ReadNote, hasChord: boolean): string {
  if (note.degree) return note.degree;
  if (note.enclosure) return "cerco";
  if (note.approach.length > 0) return "aprox.";
  return hasChord ? "fora" : "";
}

// ---------------------------------------------------------------------------
// Níveis
// ---------------------------------------------------------------------------

export type LineLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export const LINE_LEVELS: Record<LineLevel, { name: string; rule: string; rhythm: string }> = {
  1: {
    name: "Tônica",
    rule: "Só a tônica, tocada quando cada acorde entra.",
    rhythm: "qualquer figura",
  },
  2: {
    name: "Oitava",
    rule: "Só a tônica, com pelo menos um salto de oitava.",
    rhythm: "colcheias",
  },
  3: {
    name: "Quinta",
    rule: "Cada acorde começa na tônica; as outras notas são tônica ou 5ª.",
    rhythm: "mínimas ou colcheias",
  },
  4: {
    name: "Aproximação cromática",
    rule: "A última nota antes da troca fica a meio tom da tônica seguinte.",
    rhythm: "mínima, pausa e semínima",
  },
  5: {
    name: "Aproximação da escala",
    rule: "A última nota antes da troca é a vizinha, na escala, da tônica seguinte.",
    rhythm: "mínima, pausa e semínima",
  },
  6: {
    name: "Aproximação dominante",
    rule: "A última nota antes da troca é a 5ª do acorde seguinte.",
    rhythm: "mínima, pausa e semínima",
  },
  7: {
    name: "Tríade com aproximação",
    rule: "Tônica, 3ª e 5ª em qualquer ordem depois da entrada, e uma aproximação antes da troca.",
    rhythm: "quatro semínimas; depois, semínima pontuada e colcheia",
  },
  8: {
    name: "Cerco",
    rule: "As duas últimas notas antes da troca cercam a tônica seguinte: meio tom acima e meio tom abaixo, em qualquer ordem.",
    rhythm: "duas colcheias no fim do acorde",
  },
  9: {
    name: "Começar na 3ª ou na 5ª",
    rule: "Cada acorde começa na nota escolhida, e não na tônica. A banda soa diferente quando o baixo faz isso.",
    rhythm: "um que você já toque bem",
  },
  10: {
    name: "Marcos próximos",
    rule: "Cada acorde começa em uma nota dele, a até um tom da primeira nota do acorde anterior. Toque só essas notas; depois preencha.",
    rhythm: "uma nota por acorde; depois, livre",
  },
  11: {
    name: "Frase",
    rule: "Um ritmo de pelo menos duas notas volta em outro compasso, e há ao menos uma pausa. As notas são livres.",
    rhythm: "com pausa de colcheia ou semínima pontuada",
  },
};

/** Nota em que cada acorde deve começar no nível 9. */
export type StartTone = "3" | "5";

/** 3ª ou 5ª do acorde. Sem 3ª (sus), vale a 4ª ou a 2ª que fica no lugar dela. */
export function startTone(chord: Chord, start: StartTone): string | null {
  const roles = start === "3" ? ["3", "4", "2"] : ["5"];
  return roles.map((r) => chord.tones.find((t) => t.role === r)).find(Boolean)?.note ?? null;
}

/** Distância até a nota do acorde mais próxima de `midi`. */
const nearestTone = (midi: number, chord: Chord) =>
  Math.min(...chord.tones.map((t) => Math.min(mod12(pitchClassOf(t.note) - midi), mod12(midi - pitchClassOf(t.note)))));

/** Maior distância aceita entre marcos: um tom ou, se nenhuma nota do acorde alcança, a mais próxima. */
export const landmarkReach = (from: number, chord: Chord) => Math.max(2, nearestTone(from, chord));

/** Silêncio a partir do qual se ouve uma pausa, em semínimas. */
const REST_BEATS = 0.5;

/** Pausas entre as notas e depois da última. O silêncio antes da primeira também conta. */
export function countRests(notes: readonly LineNote[], total: number): number {
  const starts = [...notes.map((n) => n.beat), total];
  const ends = [0, ...notes.map((n) => n.beat + n.beats)];
  return starts.filter((s, i) => s - ends[i] >= REST_BEATS).length;
}

/** Ataques de cada compasso, como texto comparável. Compasso sem nota fica "". */
export function barRhythms(notes: readonly LineNote[], barLen: number, bars: number): string[] {
  return Array.from({ length: bars }, (_, b) =>
    notes
      .filter((n) => Math.floor(n.beat / barLen) === b)
      .map((n) => n.beat - b * barLen)
      .join(" ")
  );
}

/** Em quantos compassos está o ritmo que mais volta; 0 = nenhum volta. Uma nota só não é ritmo. */
export function repeatedRhythm(rhythms: readonly string[]): number {
  const phrases = rhythms.filter((r) => r.includes(" "));
  const most = Math.max(0, ...phrases.map((r) => phrases.filter((o) => o === r).length));
  return most > 1 ? most : 0;
}

/** Trecho menor que isto não tem espaço para a tríade e a aproximação. */
const TRIAD_BEATS = 3;

/** Notas da tríade que se espera ouvir. Sem 3ª (sus), a 4ª ou a 2ª fica no lugar dela. */
const triadOf = (chord: Chord) => {
  const third = chord.tones.some((t) => t.role === "3");
  return chord.tones.filter(
    (t) => t.role === "T" || t.role === "5" || (t.role === "3" && !t.mayBeOmitted) || (!third && (t.role === "4" || t.role === "2"))
  );
};

const APPROACH_OF: Partial<Record<LineLevel, ApproachKind>> = { 4: "chromatic", 5: "scale", 6: "dominant" };

export interface LevelCheck {
  met: boolean;
  /** O que falta, na ordem da música. */
  missing: { beat: number; text: string }[];
  /** Trocas de acorde preparadas como o nível pede; null nos níveis sem aproximação. */
  prepared: { done: number; total: number } | null;
}

export interface LevelOptions {
  /** Nível 9: a nota de começo. */
  start?: StartTone;
  /** Nível 11: tamanho do compasso, em semínimas. */
  barLen?: number;
}

export function checkLevel(reading: LineReading, level: LineLevel, options: LevelOptions = {}): LevelCheck {
  const { start = "3", barLen = 4 } = options;
  const missing: LevelCheck["missing"] = [];
  const { notes, spans, transitions } = reading;

  if (level === 11) {
    const total = lastOf(spans)?.end ?? 0;
    if (repeatedRhythm(barRhythms(notes, barLen, Math.ceil(total / barLen))) === 0) {
      missing.push({ beat: 0, text: "nenhum ritmo de duas ou mais notas volta em outro compasso" });
    }
    if (countRests(notes, total) === 0) missing.push({ beat: 0, text: "falta uma pausa" });
    return { met: notes.length > 0 && missing.length === 0, missing, prepared: null };
  }

  let landmark: ReadNote | null = null;
  for (const span of spans) {
    if (!span.chord) continue;
    const first = notes.find((n) => n.beat === span.start);
    if (level <= 8) {
      if (first?.degree !== "T") missing.push({ beat: span.start, text: `${span.symbol} não começa na tônica` });
    } else if (!first) {
      missing.push({ beat: span.start, text: `${span.symbol} entra sem nota` });
    } else if (level === 9) {
      const wanted = startTone(span.chord, start);
      if (wanted && pitchClassOf(wanted) !== mod12(first.midi)) {
        missing.push({ beat: span.start, text: `${span.symbol} começa em ${first.name}, e não em ${wanted}` });
      }
    } else if (!first.degree) {
      missing.push({ beat: span.start, text: `${span.symbol} começa em ${first.name}, que não é do acorde` });
    } else {
      const gap: number = landmark ? Math.abs(first.midi - landmark.midi) : 0;
      if (landmark && gap > landmarkReach(landmark.midi, span.chord)) {
        missing.push({ beat: span.start, text: `${span.symbol} começa em ${first.name}, a ${gap} semitons de ${landmark.name}` });
      }
    }
    landmark = first ?? landmark;
  }

  const allowed = level <= 2 ? ["T"] : ["T", "5", "♭5", "♯5"];
  for (const note of notes) {
    const span = spans.find((s) => note.beat >= s.start && note.beat < s.end);
    if (!span?.chord || (note.degree && allowed.includes(note.degree))) continue;
    if (level >= 9 && note.degree) continue;
    if (level >= 7) {
      const chord = span.chord;
      if (chord.tones.some((t) => /^[T2345]$/.test(t.role) && pitchClassOf(t.note) === mod12(note.midi))) continue;
    }
    if (level >= 4 && note.approach.length > 0) continue;
    if (level >= 8 && note.enclosure) continue;
    if (note.beat === span.start) continue; // já apontada acima
    missing.push({
      beat: note.beat,
      text: `${note.name} em ${span.symbol} ${note.degree ? `é a ${note.degree}` : "não é do acorde"}`,
    });
  }

  if (level === 1) {
    notes.slice(1).forEach((note, i) => {
      if (Math.abs(note.midi - notes[i].midi) > 12) {
        missing.push({ beat: note.beat, text: `salto maior que uma oitava até ${note.name}` });
      }
    });
  }
  if (level === 2 && !notes.some((n, i) => i > 0 && Math.abs(n.midi - notes[i - 1].midi) === 12)) {
    missing.push({ beat: 0, text: "falta um salto de oitava" });
  }
  if (level === 3 && !notes.some((n) => n.degree?.endsWith("5"))) {
    missing.push({ beat: 0, text: "falta usar a 5ª" });
  }

  if (level === 7) {
    for (const span of spans) {
      if (!span.chord || span.end - span.start < TRIAD_BEATS) continue;
      const inside = notes.filter((n) => n.beat >= span.start && n.beat < span.end);
      // A aproximação vem depois da tríade: ela não conta como uma das três notas.
      const final = transitions.find((t) => t.from === span)?.note;
      const approaches = final && final.approach.length > 0 && final.degree !== "T";
      const heard = new Set(inside.filter((n) => !approaches || n !== final).map((n) => mod12(n.midi)));
      const absent = triadOf(span.chord).filter((t) => !heard.has(pitchClassOf(t.note)));
      if (absent.length > 0) {
        missing.push({ beat: span.start, text: `${span.symbol} sem ${absent.map((t) => t.note).join(" e ")}` });
      }
    }
  }

  const kind = APPROACH_OF[level];
  let prepared: LevelCheck["prepared"] = null;
  if (kind || level === 7 || level === 8) {
    // Baixo escrito com barra: preparar pela 5ª é opcional.
    const asked = transitions.filter(
      (t) =>
        t.asked &&
        !(kind === "dominant" && t.to.chord?.bass) &&
        (level !== 7 || t.from.end - t.from.start >= TRIAD_BEATS)
    );
    const done = asked.filter((t) =>
      level === 8 ? t.enclosed : kind ? t.note?.approach.includes(kind) : t.note && t.note.approach.length > 0 && t.note.degree !== "T"
    );
    prepared = { done: done.length, total: asked.length };
    for (const t of asked) {
      if (!done.includes(t)) missing.push({ beat: t.to.start, text: `${t.from.symbol} → ${t.to.symbol} sem ${level === 8 ? "cerco" : kind ? "essa aproximação" : "aproximação"}` });
    }
  }
  missing.sort((a, b) => a.beat - b.beat);
  return { met: notes.length > 0 && missing.length === 0, missing, prepared };
}

const count = (n: number, one: string, many: string) => `${n === 0 ? "nenhuma" : n} ${n > 1 ? many : one}`;

/** Resumo do que está escrito, sem julgar. */
export function describeLine(reading: LineReading, rests: number): string {
  const known = reading.spans.filter((s) => s.chord);
  const onRoot = known.filter((s) => reading.notes.find((n) => n.beat === s.start)?.degree === "T").length;
  // A própria tônica pode ser a 5ª do próximo acorde; isso não é uma nota de preparação.
  const prepared = reading.notes.filter((n) => n.approach.length > 0 && !n.enclosure && n.degree !== "T").length;
  const enclosures = reading.notes.filter((n, i) => n.enclosure && reading.notes[i + 1]?.enclosure).length;
  const outside = reading.notes.filter(
    (n) => !n.degree && !prepares(n) && known.some((s) => n.beat >= s.start && n.beat < s.end)
  ).length;
  const text = [
    `tônica na entrada de ${onRoot} de ${known.length} ${known.length === 1 ? "acorde" : "acordes"}`,
    count(prepared, "aproximação", "aproximações"),
    ...(enclosures > 0 ? [`${enclosures} ${enclosures > 1 ? "cercos" : "cerco"}`] : []),
    count(rests, "pausa", "pausas"),
    ...(outside > 0 ? [`${count(outside, "nota", "notas")} fora do acorde`] : []),
  ].join("; ");
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

// ---------------------------------------------------------------------------
// Sugestões
// ---------------------------------------------------------------------------

export interface Suggestion {
  kind: ApproachKind;
  note: string;
  /** Semitons até a chegada: -1 = meio tom abaixo dela. Na dominante, a 5ª (acima ou abaixo). */
  offset: number;
}

/** Notas que preparam `to` para quem está em `from`: cromáticas, da escala do tom e a dominante. */
export function suggestApproaches(from: Chord, to: Chord, key: string | null): Suggestion[] {
  const current = pitchClassOf(supportOf(from));
  const target = supportOf(to);
  const pc = pitchClassOf(target);
  if (pc === current) return [];
  const result: Suggestion[] = [];
  for (const offset of [-1, 1]) {
    if (mod12(pc + offset) !== current) {
      result.push({ kind: "chromatic", note: pitchClassName(midiToNoteName(60 + mod12(pc + offset))), offset });
    }
  }
  const scale = adjusted(scaleOfKey(key), from).filter((n) => n.length <= 2);
  for (const sign of [-1, 1]) {
    for (const step of [1, 2]) {
      const note = scale.find((n) => pitchClassOf(n) === mod12(pc + sign * step));
      if (!note) continue;
      if (pitchClassOf(note) !== current) result.push({ kind: "scale", note, offset: sign * step });
      break; // só a vizinha mais próxima de cada lado
    }
  }
  const fifth = transpose(target, interval("P", 5));
  result.push({ kind: "dominant", note: fifth.length <= 2 ? fifth : pitchClassName(midiToNoteName(60 + mod12(pc + 7))), offset: -5 });
  return result;
}
