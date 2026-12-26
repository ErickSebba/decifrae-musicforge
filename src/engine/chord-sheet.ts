/**
 * Leitor de cifra colada (etapa 1a do ROTEIRO): texto do Cifra Club e parecidos → seções
 * com acordes posicionados sobre a letra. Puro, sem tela.
 *
 * Regra principal: NADA some. O que não for entendido continua visível — acorde
 * desconhecido vira `chord: null` com o símbolo original; linha estranha vira letra.
 */

import { parseChord, type Chord, type ChordOptions } from "./chord";

export interface PlacedChord {
  symbol: string;
  /** null = parece acorde, mas não foi entendido: a tela marca pra correção. */
  chord: Chord | null;
  /** Linha no texto já limpo por cleanSheetText (a primeira é 0). */
  line: number;
  /** Coluna do primeiro caractere na linha de acordes (alinha com a letra). */
  column: number;
  /** Entre parênteses ao lado de outros acordes: acorde de passagem. */
  passing: boolean;
}

export type SheetLine =
  | {
      type: "chords";
      chords: PlacedChord[];
      /** Letra logo abaixo, como veio (com "_" de alongamento); null = instrumental. */
      lyric: string | null;
      /** Outras marcas da linha: "2x", "|", "%"... */
      marks: string[];
    }
  | { type: "lyric"; text: string }
  /** Tablatura de outro instrumento, com os acordes escritos em cima dela. */
  | { type: "tab"; chords: PlacedChord[]; rows: string[] }
  /** Batida escrita com setas ou D/U ("D-DU -UD-"). */
  | { type: "strum"; text: string };

export interface SheetSection {
  /** "" quando a cifra não nomeia a seção. */
  name: string;
  lines: SheetLine[];
}

export interface ChordSheet {
  title: string | null;
  artist: string | null;
  /** Tom informado ("G", "Em"); null se a cifra não diz. */
  key: string | null;
  /** Tom em que os acordes estão ESCRITOS, quando difere do que soa (capotraste). */
  shapeKey: string | null;
  /** Casa do capotraste; os acordes escritos soam essa quantidade de semitons acima. */
  capo: number | null;
  source: string | null;
  sections: SheetSection[];
}

const TAB_STOP = 8;

/** Tira caracteres invisíveis e troca tabulação por espaços, preservando as colunas. */
function cleanLine(line: string): string {
  const visible = line
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .normalize("NFC");
  let out = "";
  for (const char of visible) {
    out += char === "\t" ? " ".repeat(TAB_STOP - (out.length % TAB_STOP)) : char;
  }
  return out.trimEnd();
}

/** Texto sem caracteres invisíveis nem tabulações: nele, `line` e `column` são exatos. */
export const cleanSheetText = (text: string): string =>
  text.split(/\r\n|\r|\n/).map(cleanLine).join("\n");

const TAB_ROW = /^\s*[A-Ga-g][#b]?\s*[|:].*--/;
const isTabRow = (line: string) => TAB_ROW.test(line);

const isStrum = (line: string) =>
  /^[\sDUXdux↓↑.-]+$/.test(line) && /[↓↑]|[DU]-|-[DU]/.test(line);

/** Separadores e repetições que podem dividir a linha com os acordes. */
const MARK = /^(?:[^\p{L}\p{N}\s()]+|N\.?C\.?|\(?\d+\s*[xX]\)?|\(?[xX]\s*\d+\)?)$/u;
const REPEAT = /\d+\s*(?:[xX]|vez)|[xX]\s*\d+/;

/** Tem cara de cifra: começa por nota e traz algo que palavra não traz. */
const looksLikeChord = (token: string) => /^[A-H]\S*[\d#()°ºø+]\S*$/.test(token);

/** Anotações comuns junto dos acordes: "bis", "(riff)", "Solo:", "2 vezes". Nunca são acorde. */
const NOTE_WORD =
  /^(?:bis|riff|solo|intro|final|fim|refr[ãa]o|coro|ponte|base|baixo|volta|repete|repetir|pausa|vez|vezes|ad|lib|libitum|\d+)[:.]?$/i;

/** Acordes que também são palavras: sozinhos com texto ao lado, são letra ("A volta"). */
const WORD_CHORD = /^(?:A|E|Em)$/;

/**
 * Palavra no meio de acordes. Só com anotações conhecidas, basta um acorde que não se confunda
 * com palavra. Com outras palavras, os acordes precisam ser maioria e estar bem espaçados.
 * Assim "E A VIDA" continua letra, também com espaços largos.
 */
function isChordRowWithWords(line: string, chords: string[], words: string[]): boolean {
  const wide = /\S {2,}\S/.test(line);
  if (words.every((w) => NOTE_WORD.test(w))) {
    return chords.length >= 2 || (chords.length === 1 && (wide || !WORD_CHORD.test(chords[0])));
  }
  return (
    wide && chords.length >= 2 && chords.length > words.length && !chords.every((c) => /^[AE]$/.test(c))
  );
}

interface ChordRow {
  chords: PlacedChord[];
  marks: string[];
}

/** Interpreta a linha como linha de acordes; null se ela for letra. */
function parseChordRow(line: string, options: ChordOptions, lineIndex = 0): ChordRow | null {
  const chords: PlacedChord[] = [];
  const marks: string[] = [];
  const words: string[] = [];
  let depth = 0;

  for (const match of line.matchAll(/\S+/g)) {
    let token = match[0];
    let column = match.index;
    if (MARK.test(token)) {
      marks.push(token);
      continue;
    }
    while (token.startsWith("(")) {
      depth++;
      token = token.slice(1);
      column++;
    }
    // ")" sobrando fecha o grupo; o par de "D7(9)" pertence ao acorde.
    let closing = 0;
    const count = (char: string) => token.split(char).length - 1;
    while (token.endsWith(")") && count(")") > count("(")) {
      closing++;
      token = token.slice(0, -1);
    }
    if (token && MARK.test(token)) {
      marks.push(token);
    } else if (token) {
      // Ponto ou reticências colados ao acorde: "G  D."
      const bare = token.replace(/[.,;:…]+$/, "");
      if (bare !== token && parseChord(bare)) token = bare;
      const chord = parseChord(token, options);
      const shaped = chord !== null || looksLikeChord(token);
      if (!shaped) words.push(token);
      // Palavra curta que começa como nota pode ser acorde mal escrito: fica para corrigir.
      if (!shaped && (NOTE_WORD.test(token) || !/^[A-H]\S{0,5}$/.test(token))) marks.push(token);
      else chords.push({ symbol: token, chord, line: lineIndex, column, passing: depth > 0 });
    }
    depth = Math.max(0, depth - closing);
  }

  if (chords.length === 0) return null;
  const known = chords.map((c) => c.symbol).filter((s) => !words.includes(s));
  if (words.length > 0 && !isChordRowWithWords(line, known, words)) return null;
  // "(D9 C9) 2x" ou uma linha toda entre parênteses: agrupa um trecho, não marca passagem.
  if (REPEAT.test(marks.join(" ")) || chords.every((c) => c.passing)) {
    chords.forEach((c) => (c.passing = false));
  }
  return { chords, marks };
}

const SECTION_WORD =
  /^(?:intro(?:du[çc][ãa]o)?|(?:\S+\s+)?(?:parte|verso|estrofe)|pr[ée][- ]?refr[ãa]o|refr[ãa]o|coro|ponte|solo|interl[úu]dio|final|fim|tab)(?:\s+\d+)?$/i;

/** Cabeçalho de seção: "[Refrão]", "[Intro] D9 C9", "Refrão:", "Intro: D9 C9". */
function parseHeader(line: string): { name: string; rest: string } | null {
  const bracket = /^\s*\[([^\]]+)\]/.exec(line);
  if (bracket && !parseChord(bracket[1])) {
    const width = bracket[0].length;
    return { name: bracket[1].trim(), rest: " ".repeat(width) + line.slice(width) };
  }
  const colon = /^\s*([^:]+):/.exec(line);
  if (colon && SECTION_WORD.test(colon[1].trim())) {
    const width = colon[0].length;
    return { name: colon[1].trim(), rest: " ".repeat(width) + line.slice(width) };
  }
  return null;
}

const KEY_LINE = /^\s*tom\s*:\s*([A-G][#b]?m?)(?![A-Za-z#])/i;
const SHAPE_KEY = /forma\s.*?tom\s+de\s+([A-G][#b]?m?)(?![A-Za-z#])/i;
const CAPO_LINE = /^\s*capo(?:traste)?\b\D*(\d+)/i;
const URL_LINE = /^\s*(https?:\/\/\S+)\s*$/;

/** Lê a cifra inteira. Aceita qualquer texto; o pior caso é tudo virar letra. */
export function parseChordSheet(text: string, options: ChordOptions = {}): ChordSheet {
  const sheet: ChordSheet = {
    title: null,
    artist: null,
    key: null,
    shapeKey: null,
    capo: null,
    source: null,
    sections: [],
  };
  const lines = cleanSheetText(text).split("\n");

  // Título e artista só existem com segurança quando vêm antes do "Tom:".
  const keyIndex = lines.findIndex((l) => KEY_LINE.test(l));
  const heading = keyIndex > 0 ? lines.slice(0, keyIndex).filter((l) => l.trim() !== "") : [];
  const hasHeading =
    heading.length > 0 &&
    heading.length <= 2 &&
    heading.every((l) => !parseHeader(l) && !parseChordRow(l, options) && !isTabRow(l));
  if (hasHeading) {
    sheet.title = heading[0].trim();
    sheet.artist = heading[1]?.trim() ?? null;
  }

  let section: SheetSection | null = null;
  const push = (line: SheetLine) => {
    if (!section) {
      section = { name: "", lines: [] };
      sheet.sections.push(section);
    }
    section.lines.push(line);
  };
  const nextFilled = (from: number) => {
    let i = from;
    while (i < lines.length && lines[i].trim() === "") i++;
    return i;
  };

  let i = hasHeading ? keyIndex : 0;
  while (i < lines.length) {
    let line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    const key = KEY_LINE.exec(line);
    if (key && !sheet.key) {
      sheet.key = key[1][0].toUpperCase() + key[1].slice(1);
      sheet.shapeKey = SHAPE_KEY.exec(line)?.[1] ?? null;
      i++;
      continue;
    }
    const capo = CAPO_LINE.exec(line);
    if (capo) {
      sheet.capo = Number(capo[1]);
      i++;
      continue;
    }
    const url = URL_LINE.exec(line);
    if (url) {
      sheet.source = url[1];
      i++;
      continue;
    }

    // Antes do cabeçalho com dois-pontos: "E:---0---" e afins são tablatura.
    const header = isTabRow(line) ? null : parseHeader(line);
    if (header) {
      section = { name: header.name, lines: [] };
      sheet.sections.push(section);
      line = header.rest;
      if (line.trim() === "") {
        i++;
        continue;
      }
    }

    if (isTabRow(line)) {
      const rows: string[] = [];
      while (i < lines.length && isTabRow(lines[i])) rows.push(lines[i++]);
      push({ type: "tab", chords: [], rows });
      continue;
    }
    if (isStrum(line)) {
      push({ type: "strum", text: line.trim() });
      i++;
      continue;
    }

    const row = parseChordRow(line, options, i);
    if (!row) {
      push({ type: "lyric", text: line });
      i++;
      continue;
    }

    // Acordes escritos sobre uma tablatura descrevem a tablatura, não um trecho novo.
    const below = nextFilled(i + 1);
    if (below < lines.length && isTabRow(lines[below])) {
      const rows: string[] = [];
      i = below;
      while (i < lines.length && isTabRow(lines[i])) rows.push(lines[i++]);
      push({ type: "tab", chords: row.chords, rows });
      continue;
    }

    // A letra é a linha imediatamente abaixo, se for mesmo letra.
    const next = lines[i + 1];
    const isLyric =
      next !== undefined &&
      next.trim() !== "" &&
      !parseHeader(next) &&
      !parseChordRow(next, options) &&
      !isStrum(next) &&
      !URL_LINE.test(next) &&
      !KEY_LINE.test(next) &&
      !CAPO_LINE.test(next);
    push({ type: "chords", ...row, lyric: isLyric ? next : null });
    i += isLyric ? 2 : 1;
  }

  return sheet;
}

/** Todos os acordes da música na ordem, sem os que só descrevem tablatura. */
export function songChords(sheet: ChordSheet): PlacedChord[] {
  return sheet.sections.flatMap((s) => s.lines.flatMap((l) => (l.type === "chords" ? l.chords : [])));
}

/**
 * Troca o acorde no texto (de cleanSheetText), sem deslocar os que vêm depois na linha. O
 * símbolo novo precisa ser legível: um inválido faria a linha inteira virar letra.
 */
export function replaceChord(
  text: string,
  target: Pick<PlacedChord, "line" | "column" | "symbol">,
  symbol: string
): string {
  const next = symbol.trim();
  if (/\s/.test(next) || !parseChord(next)) throw new Error(`Acorde não reconhecido: ${next}`);
  const lines = text.split("\n");
  const line = lines[target.line] ?? "";
  if (!line.startsWith(target.symbol, target.column)) {
    throw new Error(`Acorde não está mais nesta posição: ${target.symbol}`);
  }
  const after = line.slice(target.column + target.symbol.length);
  const [, attached, gap, rest] = /^(\S*)(\s*)(.*)$/.exec(after)!;
  // A diferença de tamanho sai do espaço seguinte, que nunca some por completo.
  const width = rest ? Math.max(1, gap.length + target.symbol.length - next.length) : 0;
  lines[target.line] = line.slice(0, target.column) + next + attached + " ".repeat(width) + rest;
  return lines.join("\n");
}

export interface LyricSegment {
  chord: PlacedChord | null;
  text: string;
}

/**
 * Divide a letra nos pontos em que o acorde muda, já sem os "_" de alongamento
 * ("louva__mos" → "louva" | "mos"). Texto antes do primeiro acorde vem com chord null.
 */
export function lyricSegments(chords: PlacedChord[], lyric: string): LyricSegment[] {
  const slice = (from: number, to?: number) => lyric.slice(from, to).replace(/_+/g, "");
  const segments: LyricSegment[] = [];
  const first = chords[0]?.column ?? lyric.length;
  if (first > 0 && slice(0, first).trim() !== "") {
    segments.push({ chord: null, text: slice(0, first) });
  }
  chords.forEach((chord, i) => {
    segments.push({ chord, text: slice(chord.column, chords[i + 1]?.column) });
  });
  return segments;
}
