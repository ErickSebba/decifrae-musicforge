/**
 * Desafios (etapa 7b): um limite por vez, para sair do que a mão já sabe. Puro. São opcionais e
 * valem para a linha escrita e para o improviso; dizem onde o limite foi passado, sem nota.
 */

import type { LineNote } from "./bass-line";
import { barRhythms, type LevelCheck } from "./line-analysis";
import type { FretPosition } from "./theory-tex";

/** Nota com o lugar em que foi tocada. */
export type PlacedNote = LineNote & FretPosition;

export type ChallengeId = "none" | "low-frets" | "high-frets" | "two-strings" | "few-notes" | "space" | "answer";

export const CHALLENGES: Record<ChallengeId, { name: string; rule: string }> = {
  none: { name: "Sem desafio", rule: "" },
  "low-frets": { name: "Até a casa 5", rule: "Use só as cordas soltas e as casas 1 a 5." },
  "high-frets": { name: "Da casa 5 em diante", rule: "Use só da casa 5 para cima, sem corda solta." },
  "two-strings": { name: "Duas cordas graves", rule: "Use só as duas cordas mais graves." },
  "few-notes": { name: "Poucas notas", rule: "No máximo 3 notas por compasso." },
  space: { name: "Espaço", rule: "Deixe pelo menos 1 tempo de silêncio a cada 2 compassos." },
  answer: {
    name: "Pergunta e resposta",
    rule: "A cada 2 compassos, o segundo responde ao primeiro com outro ritmo.",
  },
};

const MAX_NOTES = 3;

const placeLimit: Partial<Record<ChallengeId, (n: PlacedNote) => string | null>> = {
  "low-frets": (n) => (n.fret > 5 ? `nota na casa ${n.fret}` : null),
  "high-frets": (n) => (n.fret === 0 ? "nota em corda solta" : n.fret < 5 ? `nota na casa ${n.fret}` : null),
  "two-strings": (n) => (n.stringIndex > 1 ? "nota em outra corda" : null),
};

/** Silêncio dentro de um trecho, em semínimas. Notas em ordem e sem sobreposição. */
const silence = (notes: readonly LineNote[], from: number, to: number) =>
  to - from - notes.reduce((sum, n) => sum + Math.max(0, Math.min(to, n.beat + n.beats) - Math.max(from, n.beat)), 0);

/** `total` e `barLen` em semínimas. */
export function checkChallenge(
  id: ChallengeId,
  notes: readonly PlacedNote[],
  barLen: number,
  total: number
): Pick<LevelCheck, "met" | "missing"> {
  const missing: LevelCheck["missing"] = [];
  const limit = placeLimit[id];
  if (limit) {
    for (const note of notes) {
      const text = limit(note);
      if (text) missing.push({ beat: note.beat, text });
    }
  }
  const bars = Math.ceil(total / barLen);
  const rhythms = barRhythms(notes, barLen, bars);
  if (id === "few-notes") {
    rhythms.forEach((r, b) => {
      const count = r === "" ? 0 : r.split(" ").length;
      if (count > MAX_NOTES) missing.push({ beat: b * barLen, text: `${count} notas` });
    });
  }
  if (id === "space") {
    for (let b = 0; b < bars; b += 2) {
      const from = b * barLen;
      if (silence(notes, from, Math.min(total, from + 2 * barLen)) < 1) {
        missing.push({ beat: from, text: "sem 1 tempo de silêncio até o fim da dupla de compassos" });
      }
    }
  }
  if (id === "answer") {
    if (bars < 2) missing.push({ beat: 0, text: "são precisos 2 compassos" });
    for (let b = 0; b + 1 < bars; b += 2) {
      const [question, answer] = [rhythms[b], rhythms[b + 1]];
      if (!question || !answer) missing.push({ beat: (question ? b + 1 : b) * barLen, text: "compasso sem nota" });
      else if (question === answer) missing.push({ beat: (b + 1) * barLen, text: "a resposta tem o ritmo da pergunta" });
    }
  }
  return { met: notes.length > 0 && missing.length === 0, missing };
}
