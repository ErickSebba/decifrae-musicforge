import { describe, expect, it } from "vitest";
import { parseChordSheet, songChords } from "./chord-sheet";
import {
  buildSongChart,
  isValidBeats,
  realignBeats,
  setSectionBeats,
  SONG_TIME_SIGNATURES,
  suggestBeats,
} from "./song-chart";

const [FOUR, THREE, SIX] = SONG_TIME_SIGNATURES;
const suggest = (line: string, ts = FOUR) => suggestBeats(songChords(parseChordSheet(line)), ts);

describe("duração sugerida", () => {
  it("cada acorde vale 1 compasso", () => {
    expect(suggest("G D Em")).toEqual([4, 4, 4]);
    expect(suggest("G D", THREE)).toEqual([3, 3]);
    expect(suggest("G D", SIX)).toEqual([3, 3]);
  });

  it("acordes de passagem saem do compasso do acorde anterior", () => {
    expect(suggest("G D9 ( D4 D ) C")).toEqual([4, 2, 1, 1, 4]);
    expect(suggest("D9 ( D4 D )", THREE)).toEqual([1, 1, 1]);
    expect(suggest("D9 ( D4 D )", SIX)).toEqual([2, 0.5, 0.5]);
  });

  it("passagem longa demais ocupa mais um compasso e ainda fecha", () => {
    expect(suggest("G ( C D C D )")).toEqual([4, 1, 1, 1, 1]);
    expect(suggest("G ( C D C D C )")).toEqual([3, 1, 1, 1, 1, 1]);
  });
});

describe("cifra com durações", () => {
  const sheet = parseChordSheet("[Verso]\nG D9 ( D4 D )\n[Refrão]\nC G");

  it("sugestão fecha as seções; índice corre pela música inteira", () => {
    const chart = buildSongChart(sheet, FOUR);
    expect(chart.map((s) => [s.name, s.bars, s.closed])).toEqual([
      ["Verso", 2, true],
      ["Refrão", 2, true],
    ]);
    expect(chart[1].chords.map((c) => c.index)).toEqual([4, 5]);
  });

  it("ajuste vale só para o acorde, e a seção que não fecha é apontada", () => {
    const chart = buildSongChart(sheet, FOUR, [null, null, null, null, 2, null]);
    expect(chart[1].chords.map((c) => [c.beats, c.edited])).toEqual([
      [2, true],
      [4, false],
    ]);
    expect(chart[1]).toMatchObject({ bars: 1.5, closed: false });
    expect(chart[0].closed).toBe(true);
  });

  it("trocar o compasso recalcula só o que não foi ajustado", () => {
    const chart = buildSongChart(sheet, THREE, [null, null, null, null, 6, null]);
    expect(chart[1].chords.map((c) => c.beats)).toEqual([6, 3]);
  });

  it("seção só com letra ou tablatura fica vazia e fechada", () => {
    const chart = buildSongChart(parseChordSheet("[Final]\nlua cheia"), FOUR);
    expect(chart).toEqual([{ name: "Final", chords: [], bars: 0, closed: true }]);
  });

  it("duração da seção inteira poupa os de passagem e as outras seções; null desfaz tudo", () => {
    const chart = buildSongChart(sheet, FOUR);
    const half = setSectionBeats(chart, [], 0, 2);
    expect(half).toEqual([2, 2, null, null, null, null]);
    const edited = [1, 1, 1, 1, 8, null];
    expect(setSectionBeats(chart, edited, 0, null)).toEqual([null, null, null, null, 8, null]);
    expect(edited[0]).toBe(1); // não altera a lista recebida
  });
});

describe("manter durações ao editar a cifra", () => {
  const realign = (before: string, after: string, beats: (number | null)[]) =>
    realignBeats(before.split(" "), after.split(" ").filter(Boolean), beats);

  it("corrigir um acorde mantém a duração dele e das outras", () => {
    expect(realign("G D C", "G D/F# C", [1, 2, 3])).toEqual([1, 2, 3]);
  });

  it("acorde inserido começa na sugestão; removido leva só a dele", () => {
    expect(realign("G D C", "G Em D C", [1, 2, 3])).toEqual([1, null, 2, 3]);
    expect(realign("G D C", "G C", [1, 2, 3])).toEqual([1, 3]);
  });

  it("mudanças em dois pontos ao mesmo tempo", () => {
    expect(realign("G D C Em A", "Bm D C A7 Em F A", [1, 2, 3, 4, 5])).toEqual([
      null, 2, 3, null, 4, null, 5,
    ]);
  });

  it("cifra apagada ou lista curta não quebram", () => {
    expect(realign("G D", "", [1, 2])).toEqual([]);
    expect(realign("G D", "G D", [1])).toEqual([1, null]);
  });
});

it("duração válida: positiva, múltipla de colcheia e com limite", () => {
  expect([0.5, 1, 1.5, 64].every(isValidBeats)).toBe(true);
  expect([0, -1, 0.3, 65, NaN, Infinity].some(isValidBeats)).toBe(false);
});
