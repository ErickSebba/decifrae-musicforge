import { describe, expect, it } from "vitest";
import { parseChord } from "./chord";
import { chordScaleMarks, degreeLabel } from "./chord-fretboard";
import { diatonicSevenths, harmonicMinorScale, majorScale, melodicMinorScale } from "./theory-engine";

describe("campo harmônico com sétimas", () => {
  it("tom maior: 7M, m7, m7, 7M, 7, m7, m7(b5)", () => {
    expect(diatonicSevenths("G", "major").map((c) => c.symbol)).toEqual([
      "G7M", "Am7", "Bm7", "C7M", "D7", "Em7", "F#m7(b5)",
    ]);
  });

  it("tom menor natural começa em m7 e tem o 7 no VII", () => {
    const symbols = diatonicSevenths("A", "naturalMinor").map((c) => c.symbol);
    expect(symbols[0]).toBe("Am7");
    expect(symbols[6]).toBe("G7");
  });

  it("as notas do símbolo são as mesmas do acorde montado na escala", () => {
    for (const mode of ["major", "naturalMinor"] as const) {
      for (const chord of diatonicSevenths("Eb", mode)) {
        expect(parseChord(chord.symbol)?.tones.map((t) => t.note), chord.symbol).toEqual(chord.notes);
      }
    }
  });
});

it("menor harmônica sobe a 7ª; melódica sobe a 6ª e a 7ª", () => {
  expect(harmonicMinorScale("A")).toEqual(["A", "B", "C", "D", "E", "F", "G#"]);
  expect(melodicMinorScale("A")).toEqual(["A", "B", "C", "D", "E", "F#", "G#"]);
});

it("acorde dentro da escala: as 7 notas, com as de fora do acorde só no contorno", () => {
  const marks = chordScaleMarks(parseChord("C")!, majorScale("G"));
  expect(marks.map((m) => m.note).sort()).toEqual([...majorScale("G")].sort());
  expect(marks.filter((m) => m.kind === "optional").map((m) => m.label)).toEqual(["6", "7", "2", "♯4"]);
  expect(degreeLabel("C", "Eb")).toBe("♭3");
});
