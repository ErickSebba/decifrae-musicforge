import { describe, expect, it } from "vitest";
import { bassMidi, buildBacking, chordMidis, countInBeats, secondsPerBeat } from "./backing";
import { parseChord } from "./chord";
import { parseChordSheet } from "./chord-sheet";
import { buildSongChart } from "./song-chart";

const FOUR = { count: 4, unit: 4 };
const THREE = { count: 3, unit: 4 };
const SIX = { count: 6, unit: 8 };
const build = (text: string, ts = FOUR, beats: (number | null)[] = []) =>
  buildBacking(buildSongChart(parseChordSheet(text), ts, beats), ts);
const beatsOf = (b: ReturnType<typeof build>, part: string, hit?: string) =>
  b.events.filter((e) => e.part === part && (!hit || ("hit" in e && e.hit === hit))).map((e) => e.beat);

describe("notas da base", () => {
  it("baixo na região grave, com o baixo escrito quando há barra", () => {
    expect(["E", "D#", "G", "G/B"].map((c) => bassMidi(parseChord(c)!))).toEqual([28, 39, 31, 35]);
  });
  it("acorde fica acima do baixo; D9 sem a 3ª, como no violão", () => {
    expect(chordMidis(parseChord("D9")!)).toEqual([52, 57, 62]);
    for (const c of ["C", "F#m7(b5)", "Bb7M", "G/B"]) {
      const chord = parseChord(c)!;
      expect(Math.min(...chordMidis(chord))).toBeGreaterThan(bassMidi(chord));
    }
  });
});

describe("base da música", () => {
  it("4/4: acorde no início do compasso, baixo no 1 e no 3, caixa no 2 e no 4", () => {
    const b = build("G  D");
    expect(b.totalBeats).toBe(8);
    expect(b.chords).toEqual([{ index: 0, start: 0, end: 4 }, { index: 1, start: 4, end: 8 }]);
    expect(beatsOf(b, "chord")).toEqual([0, 4]);
    expect(beatsOf(b, "bass")).toEqual([0, 2, 4, 6]);
    expect(beatsOf(b, "drums", "snare")).toEqual([1, 3, 5, 7]);
    expect(beatsOf(b, "drums", "kick")).toEqual([0, 2, 4, 6]);
  });
  it("acorde de dois compassos repete o ataque; troca no meio ataca na hora certa", () => {
    const b = build("G  D  C", FOUR, [8, 1.5, 2.5]);
    expect(beatsOf(b, "chord")).toEqual([0, 4, 8, 9.5]);
    expect(beatsOf(b, "bass")).toEqual([0, 2, 4, 6, 8, 9.5, 10]);
  });
  it("3/4 e 6/8", () => {
    expect(beatsOf(build("G  D", THREE), "bass")).toEqual([0, 3]);
    expect(beatsOf(build("G  D", THREE), "drums", "snare")).toEqual([1, 2, 4, 5]);
    expect(beatsOf(build("G  D", SIX), "bass")).toEqual([0, 1.5, 3, 4.5]);
    expect(beatsOf(build("G  D", SIX), "drums", "snare")).toEqual([1.5, 4.5]);
  });
  it("nenhum som passa do fim do acorde", () => {
    const b = build("G  D  ( D4  D )  C7x  Em", FOUR, [3, null, null, null, 1, 6]);
    for (const e of b.events) {
      if (e.part === "drums") continue;
      const chord = b.chords.find((c) => e.beat >= c.start && e.beat < c.end)!;
      expect(e.beat + e.beats).toBeLessThanOrEqual(chord.end);
    }
  });
  it("acorde não entendido: silêncio com a bateria tocando", () => {
    const b = build("G  C7x  D");
    expect(beatsOf(b, "chord")).toEqual([0, 8]);
    expect(beatsOf(b, "drums", "snare")).toContain(5);
    expect(b.chords).toHaveLength(3);
  });
  it("seção que não fecha não desloca a batida da seguinte", () => {
    const b = build("[Verso]\nG\n[Refrão]\nD", FOUR, [3, 4]);
    expect(b.totalBeats).toBe(7);
    expect(beatsOf(b, "drums", "kick")).toEqual([0, 2, 3, 5]);
  });
  it("andamento e contagem seguem a fórmula", () => {
    expect(secondsPerBeat(60, FOUR)).toBe(1);
    expect(secondsPerBeat(60, SIX) * 1.5).toBe(1); // um pulso de semínima pontuada por segundo
    expect(countInBeats(FOUR)).toEqual([0, 1, 2, 3]);
    expect(countInBeats(SIX)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
  });
});

describe("linha do usuário na base", () => {
  it("troca o baixo só na seção que tem linha, no tempo certo", () => {
    const chart = buildSongChart(parseChordSheet("[Verso]\nG  D\n\n[Final]\nC"), FOUR);
    const note = { bar: 1, step: 0, beat: 1.5, beats: 1, midi: 43 };
    const { events } = buildBacking(chart, FOUR, [null, [note]]);
    const bass = events.filter((e) => e.part === "bass");
    expect(bass.map((e) => e.beat)).toEqual([0, 2, 4, 6, 9.5]);
    expect(bass[4]).toMatchObject({ midi: 43, beats: 1 });
  });
});
