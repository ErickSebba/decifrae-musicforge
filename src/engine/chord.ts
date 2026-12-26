/**
 * Acorde a partir da cifra (etapa 1a do ROTEIRO). Puro: texto → notas grafadas com a
 * função de cada uma. A grafia vem do transpose do theory-engine (letra antes do acidente).
 *
 * Convenções das cifras brasileiras (Cifra Club), diferentes do inglês:
 * - "D9" SEM sétima é nona adicionada (decisão do usuário), configurável por música;
 * - "D4" é sus4; "7M" e "7+" são sétima maior; "5-", "9+" põem o acidente depois do número.
 *
 * Cifra não entendida devolve null — quem chama mostra o símbolo original, nunca o descarta.
 */

import { interval, spell, spelledName, transpose, type Interval } from "./theory-engine";

/** Função da nota no acorde, sem o acidente. "T" = tônica. */
export type ChordRole = "T" | "2" | "3" | "4" | "5" | "6" | "7" | "9" | "11" | "13";

export interface ChordTone {
  role: ChordRole;
  /** Grau com acidente: "1", "b3", "#5", "bb7", "9"... */
  degree: string;
  /** Nome grafado, sem oitava. */
  note: string;
  /** true = quem acompanha costuma omitir (a 3ª do "9" sem sétima: D9 no violão é D-A-D-E). */
  mayBeOmitted: boolean;
}

export interface Chord {
  /** Como veio escrito. */
  symbol: string;
  root: string;
  /** Baixo escrito depois da barra (D/F# → "F#"); null = a própria tônica. */
  bass: string | null;
  tones: ChordTone[];
}

export interface ChordOptions {
  /** "9", "11" ou "13" sem sétima escrita: nota adicionada (padrão) ou dominante com b7. */
  extensionWithoutSeventh?: "added" | "dominant";
}

/**
 * Grau, função e intervalo, na ordem em que o acorde é apresentado. Map e não objeto: o JS
 * reordena chaves numéricas ("5" viria antes de "b3"). Extensões ficam dentro da oitava (9ª = 2ª).
 */
const DEGREES = new Map<string, [ChordRole, Interval]>([
  ["1", ["T", interval("P", 1)]],
  ["2", ["2", interval("M", 2)]],
  ["b3", ["3", interval("m", 3)]],
  ["3", ["3", interval("M", 3)]],
  ["4", ["4", interval("P", 4)]],
  ["b5", ["5", interval("d", 5)]],
  ["5", ["5", interval("P", 5)]],
  ["#5", ["5", interval("A", 5)]],
  ["6", ["6", interval("M", 6)]],
  ["bb7", ["7", interval("d", 7)]],
  ["b7", ["7", interval("m", 7)]],
  ["7", ["7", interval("M", 7)]],
  ["b9", ["9", interval("m", 2)]],
  ["9", ["9", interval("M", 2)]],
  ["#9", ["9", interval("A", 2)]],
  ["11", ["11", interval("P", 4)]],
  ["#11", ["11", interval("A", 4)]],
  ["b13", ["13", interval("m", 6)]],
  ["13", ["13", interval("M", 6)]],
]);

const SIGN: Record<string, string> = { "+": "#", "-": "b", "#": "#", b: "b" };

/** Graus do acorde a partir do sufixo ("m7(b5)" → 1 b3 b5 b7), ou null se não entendeu. */
function degreesOf(suffix: string, options: ChordOptions): Set<string> | null {
  let third: string | null = "3";
  let fifth = "5";
  let seventh: string | null = null;
  let diminished = false;
  const extras = new Set<string>();
  let bareExtension = false;

  let rest = suffix;
  const take = (pattern: RegExp): RegExpExecArray | null => {
    const match = pattern.exec(rest);
    if (match) rest = rest.slice(match[0].length);
    return match;
  };

  // Qualidade: só vale logo depois da tônica.
  if (take(/^(?:min|mi|m(?!aj)|-(?!\d))/)) third = "b3";
  else if (take(/^(?:dim|°|º)/)) {
    third = "b3";
    fifth = "b5";
    diminished = true;
  } else if (take(/^ø7?/)) {
    third = "b3";
    fifth = "b5";
    seventh = "b7";
  } else if (take(/^(?:aug|\+(?!\d))/)) fifth = "#5";

  while (rest) {
    if (take(/^[(),/\s]+/)) continue;
    let m: RegExpExecArray | null;

    if (take(/^(?:[Mm]aj7|M7|7M|7\+(?!\d)|Δ7?)/)) {
      seventh = "7";
    } else if (take(/^(?:maj|M)(?=9|11|13)/)) {
      seventh = "7";
    } else if (take(/^maj/i)) {
      // "Cmaj" = C
    } else if (take(/^sus2/)) {
      third = null;
      extras.add("2");
    } else if (take(/^sus4?/)) {
      third = null;
      extras.add("4");
    } else if (take(/^(?:no|omit)3/)) {
      third = null;
    } else if ((m = take(/^add(2|4|9|11|13)/))) {
      extras.add({ "2": "9", "4": "11" }[m[1]] ?? m[1]);
    } else if ((m = take(/^([#b+-])(5|9|11|13)/))) {
      const degree = SIGN[m[1]] + m[2];
      if (!DEGREES.has(degree)) return null;
      if (m[2] === "5") fifth = degree;
      else extras.add(degree);
    } else if ((m = take(/^(5|9|11|13)([+-])/))) {
      const degree = SIGN[m[2]] + m[1];
      if (!DEGREES.has(degree)) return null;
      if (m[1] === "5") fifth = degree;
      else extras.add(degree);
    } else if ((m = take(/^(9|11|13)/))) {
      extras.add(m[1]);
      bareExtension = true;
    } else if (take(/^2/)) {
      extras.add("9");
    } else if (take(/^4/)) {
      // Com terça menor não há sus: o 4 é nota acrescentada (Am4).
      if (third === "b3") extras.add("11");
      else {
        third = null;
        extras.add("4");
      }
    } else if (take(/^5/)) {
      if (suffix === "5") third = null; // power chord
    } else if (take(/^6/)) {
      extras.add("6");
    } else if (take(/^7/)) {
      seventh = diminished ? "bb7" : "b7";
    } else {
      return null;
    }
  }

  if (bareExtension && !seventh && !extras.has("6") && options.extensionWithoutSeventh === "dominant") {
    seventh = "b7";
  }
  const degrees = new Set(["1", fifth, ...extras]);
  if (third) degrees.add(third);
  if (seventh) degrees.add(seventh);
  return degrees;
}

/** Lê uma cifra ("F#m7(b5)", "D/F#", "C9"). null = não é acorde ou não foi entendido. */
export function parseChord(symbol: string, options: ChordOptions = {}): Chord | null {
  const text = symbol.trim().replace(/♯/g, "#").replace(/♭/g, "b");
  const match = /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(text);
  if (!match) return null;
  const [, root, suffix, bass] = match;

  const degrees = degreesOf(suffix, options);
  if (!degrees) return null;

  const addedNinth = degrees.has("9") && degrees.has("3") && !degrees.has("7") && !degrees.has("b7");
  try {
    const tones = [...DEGREES].filter(([degree]) => degrees.has(degree)).map(([degree, [role, itv]]) => {
      return {
        role,
        degree,
        note: transpose(root, itv),
        mayBeOmitted: degree === "3" && addedNinth,
      };
    });
    return { symbol: symbol.trim(), root, bass: bass ? spelledName(spell(bass)) : null, tones };
  } catch {
    return null; // grafia além de bb/## (ex.: Cb°7) — melhor marcar que inventar nota
  }
}
