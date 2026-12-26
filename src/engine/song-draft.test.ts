import { describe, expect, it } from "vitest";
import { songChords } from "./chord-sheet";
import { buildSongChart, setSectionBeats } from "./song-chart";
import {
  beatChoices,
  changeBeats,
  changeChord,
  changeText,
  describeBars,
  describeBeats,
  draftFromSong,
  draftFromText,
  draftToInput,
  hasUnsaved,
  ninthModeMatters,
  readDraft,
  sectionBeats,
} from "./song-draft";

const TEXT = "Canção de teste\nAutor\n\nTom: G\n\n[Intro] G  D9\n\n[Verso]\nEm      C\nlinha inventada";
const FOUR = { count: 4, unit: 4 };
const SIX = { count: 6, unit: 8 };

describe("rascunho da música", () => {
  it("lê título, artista e tom da cifra e começa com durações sugeridas", () => {
    expect(draftFromText(TEXT, "novo")).toMatchObject({
      id: "novo", stored: false, title: "Canção de teste", artist: "Autor", key: "G", bpm: "",
      beats: [null, null, null, null], dirty: true,
    });
  });
  it("texto sem acorde é recusado", () => {
    expect(() => draftFromText("só uma frase\ncomum", "x")).toThrow(/Não encontrei acordes/);
    expect(() => changeText(draftFromText(TEXT, "novo"), "")).toThrow(/sem nenhum acorde/);
  });
  it("ida e volta com a música gravada", () => {
    const saved = {
      id: "x", title: "T", artist: "", key: null, timeSignature: FOUR, bpm: 92,
      text: "G  D9", ninthMode: "added" as const, beats: [2, null], transpose: 2, lines: [],
    };
    const draft = draftFromSong(saved);
    expect(draft).toMatchObject({ key: "", bpm: "92", dirty: false });
    const { id: _id, ...fields } = saved;
    expect(draftToInput(draft)).toEqual(fields);
  });
  it("texto aberto e mudado conta como não salvo; só aberto, não", () => {
    const saved = { ...draftFromText(TEXT, "novo"), dirty: false };
    expect(hasUnsaved(saved)).toBe(false);
    expect(hasUnsaved({ ...saved, editingText: saved.text })).toBe(false);
    expect(hasUnsaved({ ...saved, editingText: "outro" })).toBe(true);
  });
  it("BPM vazio é null; texto que não é número não vira zero", () => {
    const draft = draftFromText(TEXT, "novo");
    expect(draftToInput(draft).bpm).toBeNull();
    expect(draftToInput({ ...draft, bpm: "abc" }).bpm).toBeNaN();
  });
  it("corrigir acorde mantém as durações; símbolo ilegível não muda nada", () => {
    const draft = changeBeats(draftFromText(TEXT, "novo"), 2, 2);
    const target = songChords(readDraft(draft))[2];
    const next = changeChord(draft, target, "Em7");
    expect(songChords(readDraft(next)).map((c) => c.symbol)).toEqual(["G", "D9", "Em7", "C"]);
    expect(next.beats).toEqual([null, null, 2, null]);
    expect(() => changeChord(draft, target, "H2")).toThrow(/não reconhecido/);
  });
  it("acorde novo no texto não desloca as durações", () => {
    const draft = changeBeats(draftFromText(TEXT, "novo"), 3, 8);
    expect(changeText(draft, TEXT.replace("G  D9", "G  A  D9")).beats).toEqual([null, null, null, null, 8]);
  });
  it("duração inválida é recusada", () => {
    expect(() => changeBeats(draftFromText(TEXT, "novo"), 0, 0.3)).toThrow();
    expect(changeBeats(changeBeats(draftFromText(TEXT, "novo"), 0, 2), 0, null).beats[0]).toBeNull();
  });
  it('a opção do "9" só importa quando há nona sem sétima', () => {
    expect(ninthModeMatters("G  D9")).toBe(true);
    expect(ninthModeMatters("G  D7(9)  Em")).toBe(false);
  });
});

describe("durações para mostrar", () => {
  it("usa a unidade da fórmula de compasso", () => {
    expect([4, 1, 1.5].map((b) => describeBeats(b, FOUR))).toEqual(["4 tempos", "1 tempo", "1,5 tempo"]);
    expect(describeBeats(3, SIX)).toBe("6 colcheias");
    expect([1, 7.5].map(describeBars)).toEqual(["1 compasso", "7,5 compassos"]);
  });
  it("opções em ordem, sem repetir, sempre com a atual", () => {
    expect(beatChoices(FOUR, 4)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 12, 16]);
    expect(beatChoices(SIX, 4.5)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 9, 12]);
    expect(beatChoices(FOUR, 20)).toContain(20);
  });
  it("duração comum da seção ignora os acordes de passagem", () => {
    const sheet = readDraft({ text: "G  D  ( D4 )", ninthMode: "added" });
    const chart = buildSongChart(sheet, FOUR);
    expect(sectionBeats(chart[0])).toBeNull();
    const half = setSectionBeats(chart, [], 0, 2);
    expect(sectionBeats(buildSongChart(sheet, FOUR, half)[0])).toBe(2);
    expect(sectionBeats(buildSongChart(sheet, FOUR, [2, null, null])[0])).toBe("mixed");
  });
});
