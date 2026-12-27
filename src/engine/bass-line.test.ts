import { describe, expect, it } from "vitest";
import * as alphaTab from "@coderline/alphatab";
import { BASS_4_STRING } from "../config/instrument";
import {
  barBeats, barCount, barsAt, changeFigure, isValidLines, linePosition, lineNotes, lineToTex,
  changePitch, figureFits, fitBars, fittingFigure, matchSections, moveStep, realignLines, removeStep, tiedTo,
  toggleTie, writeStep, type BassLine, type LineBar,
} from "./bass-line";
import { parseChordSheet } from "./chord-sheet";
import type { FigureId } from "./rhythm-generator";

const FOUR = { count: 4, unit: 4 };
const SIX = { count: 6, unit: 8 };
const step = (figure: FigureId, midi: number | null = null, string: number | null = null) => ({ figure, midi, string });
const G = { midi: 31, string: 0 };

describe("escrever na linha", () => {
  it("acrescenta notas, encolhe a que não cabe e passa para o compasso seguinte", () => {
    let state = { bars: [] as LineBar[], cursor: { bar: 0, step: 0 } };
    state = writeStep(state.bars, state.cursor, "minima", G, FOUR, 2)!;
    state = writeStep(state.bars, state.cursor, "seminima", G, FOUR, 2)!;
    expect(state.cursor).toEqual({ bar: 0, step: 2 });
    state = writeStep(state.bars, state.cursor, "minima", G, FOUR, 2)!;
    expect(state.bars[0].map((s) => s.figure)).toEqual(["minima", "seminima", "seminima"]);
    expect(state.cursor).toEqual({ bar: 1, step: 0 });
  });
  it("trocar uma nota não mexe nos outros compassos", () => {
    const bars = [[step("minima", 31), step("minima", 31)], [step("semibreve", 38)]];
    const next = writeStep(bars, { bar: 0, step: 0 }, "seminima", { midi: 35, string: 1 }, FOUR, 2)!;
    expect(next.bars[0]).toEqual([step("seminima", 35, 1), step("minima", 31)]);
    expect(next.bars[1]).toBe(bars[1]);
    expect(next.cursor).toEqual({ bar: 0, step: 1 });
  });
  it("compasso cheio recusa mais uma nota; no último, o cursor fica no fim", () => {
    const full = [[step("semibreve", 31)]];
    expect(writeStep(full, { bar: 0, step: 1 }, "colcheia", G, FOUR, 1)).toBeNull();
    expect(writeStep([], { bar: 0, step: 0 }, "semibreve", G, FOUR, 1)!.cursor).toEqual({ bar: 0, step: 1 });
  });
  it("pausa maior que o espaço não entra", () => {
    const bars = [[step("minima", 31), step("seminima", 31), step("colcheia", 31)]];
    const next = writeStep(bars, { bar: 0, step: 3 }, "pausa-seminima", null, FOUR, 1);
    if (next) expect(barBeats(next.bars[0])).toBeLessThanOrEqual(4);
  });
  it("muda duração só se couber; apaga e troca de lugar", () => {
    const bars = [[step("minima", 31), step("seminima", 35)]];
    expect(changeFigure(bars, { bar: 0, step: 1 }, "minima", FOUR)![0][1].figure).toBe("minima");
    expect(changeFigure(bars, { bar: 0, step: 1 }, "semibreve", FOUR)).toBeNull();
    expect(removeStep(bars, { bar: 0, step: 0 })[0]).toEqual([bars[0][1]]);
    expect(moveStep(bars, { bar: 0, step: 0 }, 1)![0].map((s) => s.midi)).toEqual([35, 31]);
    expect(moveStep(bars, { bar: 0, step: 1 }, 1)).toBeNull();
  });
});

describe("tempo das notas", () => {
  it("compasso incompleto deixa silêncio e o fim da seção corta a nota", () => {
    const bars = [[step("seminima", 31)], [step("pausa-seminima"), step("minima", 38)]];
    expect(lineNotes(bars, FOUR, 6.5).map((n) => [n.beat, n.beats])).toEqual([[0, 1], [5, 1.5]]);
    expect(lineNotes(bars, FOUR, 4)).toHaveLength(1);
    expect(barCount(6.5, FOUR)).toBe(2);
    expect(barCount(6, SIX)).toBe(2);
  });
});

describe("tom", () => {
  const line = { transpose: 0, bars: [[step("minima", 31, 0), step("minima", 38, 1)]] };
  it("anda inteira para o tom novo, na mesma corda quando dá", () => {
    expect(barsAt(line, 2, BASS_4_STRING)[0]).toEqual([step("minima", 33, 0), step("minima", 40, 1)]);
    expect(barsAt(line, 0, BASS_4_STRING)).toBe(line.bars);
  });
  it("sem espaço embaixo, sobe a linha toda uma oitava", () => {
    expect(barsAt(line, -5, BASS_4_STRING)[0].map((s) => s.midi)).toEqual([38, 45]);
  });
  it("nenhuma nota sai do braço, em nenhum tom", () => {
    const wide = { transpose: 0, bars: [[step("seminima", 28, 0), step("seminima", 55, 3)]] };
    for (let t = -11; t <= 11; t++) {
      for (const s of barsAt(wide, t, BASS_4_STRING)[0]) {
        expect(s.midi).toBeGreaterThanOrEqual(28);
        expect(s.midi).toBeLessThanOrEqual(55);
      }
    }
  });
  it("posição pedida vale se existir na corda", () => {
    expect(linePosition(38, 1, BASS_4_STRING)).toEqual({ stringIndex: 1, fret: 5 });
    expect(linePosition(30, 3, BASS_4_STRING)).toEqual({ stringIndex: 0, fret: 2 });
  });
});

describe("armadura", () => {
  const signature = (key: string) =>
    /\\ks (\S+)/.exec(lineToTex([], { ts: { count: 4, unit: 4 }, count: 1, clef: "F", tempo: 80, key, tuning: BASS_4_STRING, chords: [] }))![1];
  it("tom maior sem armadura usa o que soa igual", () => {
    expect(["D#", "G#", "A#", "E#", "Fb"].map(signature)).toEqual(["Eb", "Ab", "Bb", "F", "E"]);
    expect(["D", "C#", "Gb", "Em", "G#m", "D#m", "Dbm", "Gbm"].map(signature)).toEqual(["D", "C#", "Gb", "G", "B", "F#", "E", "A"]);
  });
});

describe("linha escrita em outro compasso", () => {
  const step = (figure: LineBar[number]["figure"], midi: number) => ({ figure, midi, string: 0 });
  const bars: LineBar[] = [[step("minima", 31), step("seminima", 38), step("seminima", 37)], [step("semibreve", 38)], []];
  it("cada compasso é cortado no fim, sem empurrar os outros", () => {
    const fitted = fitBars(bars, { count: 3, unit: 4 });
    expect(fitted.map((b) => b.map((s) => s.figure))).toEqual([["minima", "seminima"], ["minima-pontuada"], []]);
    expect(fitBars(bars, { count: 6, unit: 8 })).toEqual(fitted);
  });
  it("no compasso em que foi escrita é a mesma lista", () => {
    expect(fitBars(bars, { count: 4, unit: 4 })).toBe(bars);
  });
});

describe("seções", () => {
  const sheet = (names: string[]) => parseChordSheet(names.map((n) => `[${n}]\nG  D`).join("\n\n"));
  const line = (section: number | null): BassLine => ({ id: "a", section, name: "", transpose: 0, bars: [], active: true });
  it("seção nova no meio empurra as linhas; seção apagada deixa a linha guardada", () => {
    const before = sheet(["Intro", "Verso", "Refrão"]);
    expect(matchSections(before, sheet(["Intro", "Ponte", "Verso", "Refrão"]))).toEqual([0, 2, 3]);
    expect(realignLines([line(2), line(1)], before, sheet(["Intro", "Refrão"])).map((l) => l.section)).toEqual([1, null]);
  });
  it("trocar só o nome mantém o lugar", () => {
    expect(matchSections(sheet(["Intro", "Verso"]), sheet(["Intro", "Estrofe"]))).toEqual([0, 1]);
  });
  it("seções que trocaram de ordem levam as linhas junto", () => {
    expect(matchSections(sheet(["Parte A", "Parte B"]), sheet(["Parte B", "Parte A"]))).toEqual([1, 0]);
    expect(matchSections(sheet(["Parte A", "Parte B", "Parte C"]), sheet(["Parte C", "Nova", "Parte A", "Parte B"]))).toEqual([2, 3, 0]);
    expect(matchSections(sheet(["Verso", "Refrão", "Verso", "Ponte"]), sheet(["Ponte", "Verso", "Refrão", "Verso"]))).toEqual([1, 2, 3, 0]);
  });
  it("apagar uma e criar outra não passa a linha para a nova", () => {
    expect(matchSections(sheet(["Parte A", "Parte B", "Parte C"]), sheet(["Parte A", "Parte C", "Parte D"]))).toEqual([0, null, 1]);
  });
  it("recusa linha com figura ou seção que não existe", () => {
    const s = sheet(["Intro"]);
    expect(isValidLines([line(0)], s)).toBe(true);
    expect(isValidLines([line(4)], s)).toBe(false);
    expect(isValidLines([{ ...line(0), bars: [[{ figure: "fusa", midi: 31, string: 0 }]] }], s)).toBe(false);
  });
});

describe("partitura", () => {
  const base = { ts: FOUR, count: 2, clef: "F" as const, tempo: 80, tuning: BASS_4_STRING };
  const load = (tex: string) => {
    const importer = new alphaTab.importer.AlphaTexImporter();
    importer.initFromString(tex, new alphaTab.Settings());
    return importer.readScore();
  };
  it("o AlphaTab lê compassos, alturas, pausas e acordes", () => {
    const tex = lineToTex([[step("seminima", 31, 0), step("colcheia", 38, 1)]], {
      ...base, key: "Em", chords: [{ symbol: "G", start: 0 }, { symbol: "D/F#", start: 4 }],
    });
    const score = load(tex);
    expect(score.masterBars).toHaveLength(2);
    const bars = score.tracks[0].staves[0].bars;
    const beats = bars[0].voices[0].beats;
    expect(beats[0].notes[0].realValue).toBe(31);
    expect(beats[1].notes[0].realValue).toBe(38);
    expect(beats.slice(2).every((b) => b.isRest)).toBe(true);
    expect(beats[0].text).toBe("G");
    expect(bars[1].voices[0].beats[0].text).toBe("D/F#");
    expect(bars[0].keySignature).toBe(1);
  });
  it("todos os tons e os três compassos são aceitos", () => {
    for (const key of ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B", "Cm", "C#m", "Ebm", "G#m", "Bbm"]) {
      expect(load(lineToTex([], { ...base, key, chords: [] })).masterBars).toHaveLength(2);
    }
    expect(load(lineToTex([], { ...base, ts: SIX, key: null, chords: [] })).masterBars[0].timeSignatureDenominator).toBe(8);
  });
});

describe("figuras rápidas e ligadura (etapa 8)", () => {
  it("a tercina começa em um tempo e o grupo é fechado antes de outra figura", () => {
    expect(figureFits("tercina", 4)).toBe(true);
    expect(figureFits("tercina", 3.5)).toBe(false);
    expect(figureFits("seminima", 4 - 1 / 3)).toBe(false);
    expect(fittingFigure("seminima", 2 / 3)).toBe("tercina");
    expect(fittingFigure("colcheia", 0.25)).toBe("semicolcheia");
  });

  it("doze tercinas enchem o compasso e passam para o seguinte", () => {
    let state = { bars: [] as LineBar[], cursor: { bar: 0, step: 0 } };
    for (let i = 0; i < 12; i++) state = writeStep(state.bars, state.cursor, "tercina", G, FOUR, 2)!;
    expect(barBeats(state.bars[0])).toBe(4);
    expect(state.cursor).toEqual({ bar: 1, step: 0 });
  });

  const long = toggleTie([[step("semibreve", 31, 0)]], { bar: 1, step: 0 }, "minima", FOUR, 2)!;
  it("ligar escreve a continuação; a nota soa uma vez só, mais longa", () => {
    expect(long.bars[1]).toEqual([{ ...step("minima", 31, 0), tie: true }]);
    expect(lineNotes(long.bars, FOUR, 8)).toEqual([{ bar: 0, step: 0, beat: 0, beats: 6, midi: 31 }]);
    expect(isValidLines([{ id: "a", section: 0, name: "", transpose: 0, bars: long.bars, active: true }], parseChordSheet("[A]\nG D"))).toBe(true);
  });
  it("trocar a altura leva as ligadas junto; mudar o que vem antes desfaz a ligadura", () => {
    const moved = changePitch(long.bars, { bar: 0, step: 0 }, { midi: 33, string: 0 }, 2, FOUR)!;
    expect(moved.bars.flat().map((s) => s.midi)).toEqual([33, 33]);
    expect(tiedTo(moved.bars, { bar: 1, step: 0 }, FOUR)).toEqual({ bar: 0, step: 0 });
    const shorter = changeFigure(long.bars, { bar: 0, step: 0 }, "minima", FOUR)!;
    expect(lineNotes(shorter, FOUR, 8)).toHaveLength(2);
  });
  it("ligar de novo desfaz; nota diferente não liga", () => {
    expect(toggleTie(long.bars, { bar: 1, step: 0 }, "minima", FOUR, 2)!.bars[1][0].tie).toBeUndefined();
    expect(toggleTie([[step("minima", 31, 0), step("minima", 33, 0)]], { bar: 0, step: 1 }, "minima", FOUR, 1)).toBeNull();
    expect(toggleTie([[step("pausa-seminima")]], { bar: 0, step: 1 }, "minima", FOUR, 1)).toBeNull();
  });

  it("o AlphaTab lê semicolcheia, tercina aberta e ligadura com o compasso exato", () => {
    const bars = [
      [step("colcheia-pontuada", 31, 0), step("semicolcheia", 31, 0), step("tercina", 31, 0)],
      [step("semibreve", 31, 0)],
      [{ ...step("semicolcheia", 31, 0), tie: true as const }],
    ];
    const importer = new alphaTab.importer.AlphaTexImporter();
    const tex = lineToTex(bars, { ts: FOUR, count: 3, clef: "F", tempo: 80, key: "G", tuning: BASS_4_STRING, chords: [] });
    importer.initFromString(tex, new alphaTab.Settings());
    const read = importer.readScore().tracks[0].staves[0].bars.map((b) => b.voices[0].beats);
    for (const beats of read) expect(beats.reduce((sum, b) => sum + b.playbackDuration, 0)).toBe(4 * 960);
    expect(read[2][0].notes[0].isTieDestination).toBe(true);
  });
});

it("andamento quebrado (55 BPM em 6/8) vai exato para a pauta", () => {
  const tex = lineToTex([], { ts: SIX, count: 1, clef: "F", tempo: 82.50000001, key: null, tuning: BASS_4_STRING, chords: [] });
  expect(tex).toContain("\\tempo 82.5\n");
});
