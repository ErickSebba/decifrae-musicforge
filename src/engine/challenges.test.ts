import { describe, expect, it } from "vitest";
import { checkChallenge, type ChallengeId, type PlacedNote } from "./challenges";

/** [início, duração, corda, casa] */
const notes = (...list: [number, number, number?, number?][]): PlacedNote[] =>
  list.map(([beat, beats, stringIndex = 0, fret = 3], step) => ({
    beat, beats, stringIndex, fret, midi: 28 + stringIndex * 5 + fret, bar: Math.floor(beat / 4), step,
  }));
const check = (id: ChallengeId, list: PlacedNote[], total = 8) => checkChallenge(id, list, 4, total);
const texts = (id: ChallengeId, list: PlacedNote[], total = 8) => check(id, list, total).missing.map((m) => m.text);

describe("desafios", () => {
  it("limites de casa e de corda", () => {
    const line = notes([0, 1, 0, 0], [1, 1, 2, 5], [2, 1, 1, 7]);
    expect(texts("low-frets", line)).toEqual(["nota na casa 7"]);
    expect(texts("high-frets", line)).toEqual(["nota em corda solta"]);
    expect(texts("two-strings", line)).toEqual(["nota em outra corda"]);
  });
  it("poucas notas: até 3 por compasso", () => {
    expect(check("few-notes", notes([0, 1], [1, 1], [2, 1], [4, 1])).met).toBe(true);
    expect(check("few-notes", notes([0, 1], [4, 1], [5, 1], [6, 1], [7, 1])).missing).toEqual([{ beat: 4, text: "4 notas" }]);
  });
  it("espaço: 1 tempo de silêncio a cada dupla de compassos, em pedaços ou de uma vez", () => {
    expect(check("space", notes([0, 3.5], [4, 3.5])).met).toBe(true);
    expect(check("space", notes([0, 4], [4, 3.5])).met).toBe(false);
  });
  it("pergunta e resposta: outro ritmo, sem compasso vazio", () => {
    expect(check("answer", notes([0, 1], [1, 1], [4, 2], [6.5, 1])).met).toBe(true);
    expect(texts("answer", notes([0, 1], [1, 1], [4, 1], [5, 1]))).toEqual(["a resposta tem o ritmo da pergunta"]);
    expect(texts("answer", notes([0, 1]))).toEqual(["compasso sem nota"]);
    expect(texts("answer", notes([0, 1]), 4)).toEqual(["são precisos 2 compassos"]);
  });
  it("sem nota nenhuma, nada está cumprido", () => {
    expect(check("low-frets", []).met).toBe(false);
  });
});
