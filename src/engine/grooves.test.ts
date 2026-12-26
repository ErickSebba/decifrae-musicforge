import { describe, expect, it } from "vitest";
import * as alphaTab from "@coderline/alphatab";
import { BASS_4_STRING } from "../config/instrument";
import { addVersion, barBeats, changePitch, chooseVersion, lineNotes, lineToTex, type LineBar } from "./bass-line";
import { parseChordSheet } from "./chord-sheet";
import { applyGroove, GROOVES, groovesFor, type GrooveContext } from "./grooves";
import { checkLevel, lineChords, readLine } from "./line-analysis";
import { beatsPerBar } from "./rhythm-engine";
import { buildSongChart } from "./song-chart";

const FOUR = { count: 4, unit: 4 };
const of = (text: string, ts = FOUR, beats: (number | null)[] = []): GrooveContext => {
  const chords = lineChords(buildSongChart(parseChordSheet(text), ts, beats)[0]);
  const count = Math.ceil(chords[chords.length - 1].end / beatsPerBar(ts));
  return { chords, count, ts, key: "G", after: null, tuning: BASS_4_STRING, keep: null };
};
const groove = (id: string) => GROOVES.find((g) => g.id === id)!;
const shape = (bar: LineBar) => bar.map((s) => `${s.figure}${s.midi === null ? "" : `:${s.midi}`}`).join(" ");

describe("levadas", () => {
  it("cada uma enche exatamente um compasso da fórmula dela", () => {
    for (const ts of [FOUR, { count: 3, unit: 4 }, { count: 6, unit: 8 }]) {
      expect(groovesFor(ts).length).toBeGreaterThanOrEqual(2);
      for (const g of groovesFor(ts)) {
        const bars = applyGroove(g, of("G  D", ts));
        expect(bars.map(barBeats)).toEqual([beatsPerBar(ts), beatsPerBar(ts)]);
      }
    }
  });
  it("balada: T longa, T curta e 5ª", () => {
    expect(shape(applyGroove(groove("balada"), of("G"))[0])).toBe("seminima-pontuada:31 colcheia:31 minima:38");
  });
  it("troca no meio da figura corta a figura e começa na tônica nova, mesmo sobre pausa", () => {
    const [bar] = applyGroove(groove("respiro"), of("G  D", FOUR, [1, 3]));
    expect(shape(bar)).toBe("seminima:31 colcheia:38 colcheia:38 pausa-seminima seminima:45");
    const [late] = applyGroove(groove("respiro"), of("G  D", FOUR, [2, 2]));
    expect(shape(late)).toBe("seminima-pontuada:31 colcheia:31 seminima:38 seminima:45");
  });
  it("acorde não entendido vira pausa e o compasso continua cheio", () => {
    const bars = applyGroove(groove("pulso"), of("G  C7x", FOUR, [2.5, 1.5]));
    expect(barBeats(bars[0])).toBe(4);
    expect(bars[0].filter((s) => s.midi === null).length).toBeGreaterThan(0);
  });
  it("tríade com aproximação cumpre o nível 7; as de tônica e 5ª, o 3", () => {
    const context = of("G  D  Em  C  G");
    const level = (id: string, n: 3 | 7) => {
      const notes = lineNotes(applyGroove(groove(id), context), FOUR, 20);
      return checkLevel(readLine(notes, { chords: context.chords, key: "G" }), n);
    };
    expect(level("triade", 7)).toMatchObject({ met: true, prepared: { done: 4, total: 4 } });
    expect(level("pulso", 3).met).toBe(true);
    expect(level("pulso", 7).missing[0].text).toBe("G sem B");
  });
  it("com as notas travadas, muda o ritmo e mantém as alturas", () => {
    const context = of("G");
    const keep = [[{ figure: "minima" as const, midi: 31, string: 0 }, { figure: "minima" as const, midi: 35, string: 1 }]];
    expect(shape(applyGroove(groove("pulso"), { ...context, keep })[0])).toBe("seminima:31 seminima:35 seminima:31 seminima:35");
  });
  it("nenhuma nota sai do braço, e o AlphaTab lê pontuada e pausas", () => {
    const context = of("G  D#  E  B  A#");
    for (const g of groovesFor(FOUR)) {
      const bars = applyGroove(g, context);
      for (const s of bars.flat()) if (s.midi !== null) expect(s.midi >= 28 && s.midi <= 55).toBe(true);
      const importer = new alphaTab.importer.AlphaTexImporter();
      importer.initFromString(
        lineToTex(bars, { ts: FOUR, count: 5, clef: "F", tempo: 80, key: "G", tuning: BASS_4_STRING, chords: context.chords }),
        new alphaTab.Settings()
      );
      const read = importer.readScore().tracks[0].staves[0].bars[0].voices[0].beats;
      expect(read.map((b) => b.dots)).toEqual(bars[0].map((s) => (s.figure === "seminima-pontuada" ? 1 : 0)));
      expect(read[0].text).toBe("G");
    }
  });
});

describe("ritmo travado e versões", () => {
  const bars: LineBar[] = [[
    { figure: "seminima", midi: 31, string: 0 }, { figure: "pausa-seminima", midi: null, string: null }, { figure: "minima", midi: 31, string: 0 },
  ]];
  it("troca só a altura e pula a pausa", () => {
    const first = changePitch(bars, { bar: 0, step: 0 }, { midi: 38, string: 1 }, 1)!;
    expect(first.cursor).toEqual({ bar: 0, step: 2 });
    expect(shape(first.bars[0])).toBe("seminima:38 pausa-seminima minima:31");
    expect(changePitch(bars, { bar: 0, step: 3 }, { midi: 38, string: 1 }, 1)).toBeNull();
  });
  it("nova versão copia e passa a tocar; dá para voltar", () => {
    const line = { id: "a", section: 0, name: "Versão 1", transpose: 0, bars, active: true };
    const two = addVersion([line], line, "b");
    expect(two.map((l) => [l.name, l.active])).toEqual([["Versão 1", false], ["Versão 2", true]]);
    expect(chooseVersion(two, 0, "a").map((l) => l.active)).toEqual([true, false]);
  });
});
