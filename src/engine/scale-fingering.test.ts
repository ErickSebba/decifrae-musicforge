import { describe, expect, it } from "vitest";
import { BASS_4_STRING } from "../config/instrument";
import { noteToMidi, pitchClassOf } from "./note-utils";
import { scalePositions, SEQUENCES, sequenceOrder, sequenceSchedule, sequenceToTex, signatureOf } from "./scale-fingering";
import { bluesScale, majorPentatonic, majorScale, minorPentatonic, MODES, modeScale, naturalMinorScale } from "./theory-engine";

const TONICS = ["C", "G", "D", "A", "E", "B", "F", "Bb", "Eb", "Ab"];
const SCALES: [string, (t: string) => string[]][] = [
  ["maior", majorScale], ["menor", naturalMinorScale], ["penta maior", majorPentatonic],
  ["penta menor", minorPentatonic], ["blues", bluesScale],
  ...MODES.map((m): [string, (t: string) => string[]] => [m, (t) => modeScale(t, m)]),
];
const at = (scale: string[], label: string) =>
  scalePositions(scale, BASS_4_STRING).find((p) => p.label === label)!;
const frets = (scale: string[], label: string) =>
  at(scale, label).notes.map((n) => `${n.stringIndex}:${n.fret}/${n.finger}`).join(" ");

describe("posições", () => {
  it("as fôrmas conhecidas: maior com o médio, menor com o indicador", () => {
    expect(frets(majorScale("C"), "corda A, casa 3")).toBe("1:3/2 1:5/4 2:2/1 2:3/2 2:5/4 3:2/1 3:4/3 3:5/4");
    expect(frets(naturalMinorScale("C"), "corda A, casa 3")).toBe("1:3/1 1:5/3 1:6/4 2:3/1 2:5/3 2:6/4 3:3/1 3:5/3");
    expect(frets(minorPentatonic("A"), "corda E, casa 5")).toBe("0:5/1 0:8/4 1:5/1 1:7/3 2:5/1 2:7/3");
  });

  it("usa corda solta no começo do braço", () => {
    expect(frets(majorScale("E"), "corda E, solta")).toBe("0:0/0 0:2/2 0:4/4 1:0/0 1:2/2 1:4/4 2:1/1 2:2/2");
  });

  it.each(SCALES)("%s: toda nota é da escala, sobe e cabe na mão, nos 10 tons", (_, make) => {
    for (const tonic of TONICS) {
      let scale: string[];
      try {
        scale = make(tonic);
      } catch {
        continue; // grafia impossível (Ab lócrio)
      }
      const positions = scalePositions(scale, BASS_4_STRING);
      expect(positions.length).toBeGreaterThan(0);
      for (const { notes } of positions) {
        expect(notes).toHaveLength(scale.length + 1);
        expect(notes[notes.length - 1].midi - notes[0].midi).toBe(12);
        notes.forEach((n, i) => {
          expect(n.midi).toBe(noteToMidi(BASS_4_STRING[n.stringIndex]) + n.fret);
          expect(n.midi % 12).toBe(pitchClassOf(scale[i % scale.length]));
          if (i > 0) expect(n.midi).toBeGreaterThan(notes[i - 1].midi);
        });
        const pressed = notes.map((n) => n.fret).filter((f) => f > 0);
        expect(Math.max(...pressed) - Math.min(...pressed)).toBeLessThanOrEqual(5);
      }
    }
  });

  it("funciona em baixo de 5 cordas", () => {
    const five = ["B0", ...BASS_4_STRING];
    expect(scalePositions(majorScale("C"), five)[0]).toMatchObject({ label: "corda B, casa 1" });
  });
});

describe("sequências", () => {
  const position = at(majorScale("C"), "corda A, casa 3");

  it("ordem das notas", () => {
    const order = (id: Parameters<typeof sequenceOrder>[0]) => sequenceOrder(id, 5).join("");
    expect(order("up")).toBe("01234");
    expect(order("upDown")).toBe("012343210");
    expect(order("thirds")).toBe("02132434");
    expect(order("threes")).toBe("012123234");
    expect(order("fours")).toBe("01231234");
  });

  it.each(SEQUENCES.map((s) => s.id))("%s: compassos de 4/4 cheios e tantas notas quanto o som", (id) => {
    for (const scale of [majorScale("C"), minorPentatonic("A"), bluesScale("A")]) {
      const p = scalePositions(scale, BASS_4_STRING)[0];
      const tex = sequenceToTex(p, id, { clef: "F", tempo: 80, tuning: BASS_4_STRING, fretted: true });
      const bars = tex.split("\n.\n")[1].split(" | ");
      for (const bar of bars) {
        const beats = [...bar.matchAll(/:(\d+) /g)].reduce((sum, [, d]) => sum + 4 / Number(d), 0);
        expect(beats).toBe(4);
      }
      expect(tex.match(/:\d+ \d+\.\d/g)).toHaveLength(sequenceSchedule(p, id, 80).notes.length);
    }
  });

  it("partitura e tablatura descrevem a mesma posição", () => {
    const opts = { clef: "F" as const, tempo: 80, tuning: BASS_4_STRING };
    expect(sequenceToTex(position, "up", { ...opts, fretted: false })).toContain(":4 c3 :4 d3 :4 e3 :4 f3 | :4 g3 :4 a3 :4 b3 :4 c4");
    expect(sequenceToTex(position, "up", { ...opts, fretted: true })).toContain(":4 3.3 :4 5.3 :4 2.2 :4 3.2");
  });

  it("o som é uma oitava abaixo do escrito, e colcheia dura metade", () => {
    const { notes, totalMs } = sequenceSchedule(position, "fours", 60);
    expect(notes[0]).toEqual({ name: "C", writtenOctave: 3, timeMs: 0, durationMs: 500 });
    expect(totalMs).toBe(notes.length * 500);
  });
});

describe("armadura", () => {
  it.each([
    [majorScale("F"), "F"], [naturalMinorScale("E"), "G"], [modeScale("D", "dorian"), "C"],
    [modeScale("F", "lydian"), "C"], [minorPentatonic("A"), "C"], [bluesScale("G"), "Bb"], [majorPentatonic("D"), "D"],
  ])("%s → %s", (scale, key) => expect(signatureOf(scale)).toBe(key));
});
