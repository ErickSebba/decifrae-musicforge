import * as alphaTab from "@coderline/alphatab";
import { describe, expect, it } from "vitest";
import { lineToTex } from "./bass-line";
import { parseChordSheet } from "./chord-sheet";
import {
  chordsAround, describeLate, describeTake, fitToGrid, isTake, keyPosition, lapBars, lapsOf, notesToBars,
  playedChords, repeatChords, sameSection, takeBacking, takeBeats, takeChords, type PlayedNote, type Take,
} from "./improv";
import { readLine } from "./line-analysis";
import { buildSongChart } from "./song-chart";

const TS = { count: 4, unit: 4 };
const TUNING = ["E1", "A1", "D2", "G2"];
const section = buildSongChart(parseChordSheet("[Verso]\nG  D"), TS)[0];
/** [início, duração, corda, casa] */
const played = (...list: [number, number, number, number][]): PlayedNote[] =>
  list.map(([beat, beats, stringIndex, fret]) => ({ beat, beats, stringIndex, fret, midi: 28 + stringIndex * 5 + fret }));
const take = (notes: PlayedNote[], extra: Partial<Take> = {}): Take => ({
  id: "t", songId: "s", createdAt: "2026-12-26T10:00:00.000Z", section: "Verso", chords: repeatChords(section, 2),
  lapBeats: 8, timeSignature: TS, key: "G", transpose: 0, bpm: 60, challenge: "none", notes, ...extra,
});

describe("ajuste à divisão de colcheia", () => {
  it("guarda o atraso, junta notas no mesmo lugar e corta na nota seguinte", () => {
    const { notes, merged } = fitToGrid(played([-0.1, 1.4, 0, 3], [1.04, 0.1, 1, 2], [1.1, 0.1, 1, 3], [7.9, 0.3, 1, 5]), 8, 4);
    expect(notes.map((n) => [n.beat, n.beats, n.bar, +n.late.toFixed(2)])).toEqual([
      [0, 1, 0, -0.1], [1, 0.5, 0, 0.04], [7.5, 0.5, 1, 0.4],
    ]);
    expect(merged).toBe(1);
  });
});

describe("escrita", () => {
  const { notes } = fitToGrid(played([0.5, 5, 0, 3], [6, 1, 1, 5]), 8, 4);
  it("na pauta, a nota longa continua ligada no compasso seguinte", () => {
    const tex = lineToTex(notesToBars(notes, TS, 2, true), { ts: TS, count: 2, clef: "F", tempo: 60, key: "G", tuning: TUNING, chords: [] });
    expect(tex.split("\n.\n")[1]).toBe(":8 r :2 3.4 :4 {d} -.4 | :4 {d} -.4 :8 r :4 5.3 :4 r".replace(/:4 \{d\} -\.4/g, ":4 -.4 {d}"));
  });
  it("o AlphaTab lê a nota ligada", () => {
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(
      lineToTex(notesToBars(notes, TS, 2, true), { ts: TS, count: 2, clef: "F", tempo: 60, key: "G", tuning: TUNING, chords: takeChords({ chords: section.chords }) }),
      new alphaTab.Settings()
    );
    const beats = importer.readScore().tracks[0].staves[0].bars.map((b) => b.voices[0].beats);
    expect(beats[0].map((b) => b.notes[0]?.isTieDestination ?? null)).toEqual([null, false, true]);
    expect(beats[1][0].notes[0]).toMatchObject({ isTieDestination: true, realValue: 31 });
  });
  it("como linha, sem ligadura: a maior figura e o resto em pausa", () => {
    expect(notesToBars(notes, TS, 2, false).map((b) => b.map((s) => s.figure))).toEqual([
      ["pausa-colcheia", "minima", "pausa-seminima", "pausa-colcheia"],
      ["pausa-seminima", "pausa-seminima", "seminima"],
    ]);
  });
  it("cada volta vira uma linha própria, sem ligadura", () => {
    const t = take(played([0, 4, 0, 3], [8, 4, 0, 5], [12, 4, 1, 5]));
    const grid = fitToGrid(t.notes, takeBeats(t), 4).notes;
    expect(lapsOf(t)).toBe(2);
    expect(lapBars(grid, t, 0).map((b) => b.map((s) => s.midi))).toEqual([[31], []]);
    expect(lapBars(grid, t, 1).map((b) => b.map((s) => s.midi))).toEqual([[33], [38]]);
  });
});

describe("acordes do improviso", () => {
  it("parar no meio guarda só o que soou", () => {
    const all = repeatChords(section, 2);
    expect(playedChords(all, 9).map((c) => c.placed.symbol)).toEqual(["G", "D", "G"]);
    expect(playedChords(all, 0)).toEqual([]);
  });
  it("a base não tem baixo; na escuta, o baixo é o que foi tocado", () => {
    const bass = (notes: PlayedNote[] | null) =>
      takeBacking(repeatChords(section, 2), TS, notes).events.filter((e) => e.part === "bass");
    expect(bass(null)).toEqual([]);
    expect(bass(played([1.07, 0.4, 0, 3]))).toEqual([{ part: "bass", beat: 1.07, beats: 0.4, midi: 31 }]);
    expect(takeBacking(repeatChords(section, 2), TS, null).totalBeats).toBe(16);
  });
  it("mostra o acorde de agora, o próximo e quanto falta", () => {
    const around = chordsAround(takeChords({ chords: repeatChords(section, 1) }), 2.5);
    expect([around.now?.symbol, around.next?.symbol, around.left]).toEqual(["G", "D", 1.5]);
  });
  it("só vira linha se a seção ainda for a mesma", () => {
    const other = buildSongChart(parseChordSheet("[Verso]\nG  C"), TS)[0];
    expect(sameSection(take([]), section)).toBe(true);
    expect(sameSection(take([]), other)).toBe(false);
    expect(sameSection(take([], { chords: repeatChords(section, 1).slice(0, 1) }), section)).toBe(true); // parou antes
  });
});

describe("descrição", () => {
  const facts = (t: Take) => {
    const { notes, merged } = fitToGrid(t.notes, takeBeats(t), 4);
    const reading = readLine(notes, { chords: takeChords(t), key: "G" });
    return Object.fromEntries(describeTake(t, notes, merged, reading).map((f) => [f.label, f.text]));
  };
  it("notas, começos, ritmo e tempo", () => {
    const f = facts(take(played([0.03, 1, 0, 3], [1.03, 1, 1, 2], [4.03, 1, 0, 2], [5.1, 1, 1, 0], [8.03, 1, 1, 5])));
    expect(f["Notas"]).toBe("5 notas em 4 compassos, de F#1 a D2, entre as casas 0 e 5.");
    expect(f["Começo dos acordes"]).toBe("1 na tônica, 1 na 3ª, 1 na 5ª, 1 sem nota na entrada.");
    expect(f["Ritmo"]).toBe("Um mesmo ritmo aparece em 2 compassos.");
    expect(f["Tempo"]).toBe("Em média, 44 ms depois do tempo; 4 de 5 notas a até 50 ms.");
    expect(f["Fora do acorde"]).toBeUndefined();
  });
  it("nota de fora que leva à seguinte não é erro", () => {
    expect(facts(take(played([0, 1, 0, 3], [1, 1, 1, 0], [2, 1, 1, 2])))["Fora do acorde"]).toBe("1 nota, que leva à nota seguinte. As aproximações contam aqui.");
    expect(facts(take(played([0, 1, 0, 3], [1, 1, 1, 0], [2, 1, 2, 5])))["Fora do acorde"]).toBe("1 nota; nenhuma leva à nota seguinte. As aproximações contam aqui.");
  });
  it("nenhuma nota, nenhuma frase", () => {
    expect(facts(take([]))).toEqual({});
  });
  it("atraso em palavras", () => {
    expect([describeLate(4), describeLate(-30), describeLate(45)]).toEqual(["no tempo", "30 ms antes", "45 ms depois"]);
  });
});

describe("teclado do computador", () => {
  it("uma fila por corda, a partir da casa escolhida", () => {
    expect(keyPosition("KeyZ", 0, 4, 12)).toEqual({ stringIndex: 0, fret: 0 });
    expect(keyPosition("KeyS", 3, 4, 12)).toEqual({ stringIndex: 1, fret: 4 });
    expect(keyPosition("Digit0", 3, 4, 12)).toEqual({ stringIndex: 3, fret: 12 });
    expect(keyPosition("Digit0", 4, 4, 12)).toBeNull();
    expect(keyPosition("Digit1", 0, 3, 12)).toBeNull();
    expect(keyPosition("Space", 0, 4, 12)).toBeNull();
  });
});

describe("leitura do banco", () => {
  it("confere o formato", () => {
    expect(isTake(JSON.parse(JSON.stringify(take(played([0, 1, 0, 3])))))).toBe(true);
    for (const bad of [null, {}, { ...take([]), chords: [] }, { ...take([]), notes: [{ beat: 0 }] }]) expect(isTake(bad)).toBe(false);
  });
});
