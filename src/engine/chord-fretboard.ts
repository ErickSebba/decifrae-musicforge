/** Notas de um acorde para o braço, com a função de cada uma (etapa 1c). Puro. */

import type { Chord } from "./chord";
import { pitchClassOf } from "./note-utils";
import { intervalBetween } from "./theory-engine";

export interface FretMark {
  /** Nome grafado, sem oitava. */
  note: string;
  /** Função curta: "T", "b3", "5", "9"... "B" = baixo escrito que não é do acorde. */
  label: string;
  /** main = onde o baixo se apoia; optional = nota que quem acompanha costuma omitir. */
  kind: "main" | "tone" | "optional";
}

const ACCIDENTAL: Record<string, string> = { b: "♭", "#": "♯" };
const pretty = (degree: string) => degree.replace(/[b#]/g, (c) => ACCIDENTAL[c]);

/** O apoio é o baixo escrito, quando há barra (D/F# → F#); senão, a tônica. */
export function chordMarks(chord: Chord): FretMark[] {
  const support = pitchClassOf(chord.bass ?? chord.root);
  const marks = chord.tones.map((tone): FretMark => ({
    note: tone.note,
    label: tone.role === "T" ? "T" : pretty(tone.degree),
    kind: pitchClassOf(tone.note) === support ? "main" : tone.mayBeOmitted ? "optional" : "tone",
  }));
  return marks.some((m) => m.kind === "main")
    ? marks
    : [{ note: chord.bass!, label: "B", kind: "main" }, ...marks];
}

/** Grau curto de uma nota a partir de outra: "T", "♭3", "♯4", "6". */
export function degreeLabel(from: string, to: string): string {
  const { number, quality } = intervalBetween(from, to);
  if (number === 1 && quality === "P") return "T";
  // Diminuto a partir de um intervalo justo desce 1 semitom; a partir de um maior, 2.
  const sign = { P: "", M: "", m: "♭", A: "♯", d: [4, 5].includes(number) ? "♭" : "♭♭" }[quality];
  return sign + number;
}

/** O acorde dentro da escala: notas do acorde cheias, as outras da escala só no contorno. */
export function chordScaleMarks(chord: Chord, scale: readonly string[]): FretMark[] {
  const marks = chordMarks(chord);
  const used = new Set(marks.map((m) => pitchClassOf(m.note)));
  return [
    ...marks,
    ...scale
      .filter((n) => !used.has(pitchClassOf(n)))
      .map((note): FretMark => ({ note, label: degreeLabel(chord.root, note), kind: "optional" })),
  ];
}

const ROLE_NAMES: Record<string, string> = {
  T: "tônica", "♭2": "2ª menor", "♯4": "4ª aumentada", "♭6": "6ª menor", "2": "2ª", "♭3": "3ª menor", "3": "3ª maior", "4": "4ª", "♭5": "5ª diminuta",
  "5": "5ª", "♯5": "5ª aumentada", "6": "6ª", "♭♭7": "7ª diminuta", "♭7": "7ª menor",
  "7": "7ª maior", "♭9": "9ª menor", "9": "9ª", "♯9": "9ª aumentada", "11": "11ª",
  "♯11": "11ª aumentada", "♭13": "13ª menor", "13": "13ª", B: "baixo escrito",
};

export const describeMark = (mark: FretMark) => ROLE_NAMES[mark.label] ?? mark.label;
