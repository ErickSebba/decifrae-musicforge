import { describe, expect, it } from "vitest";
import { chordMarks } from "./chord-fretboard";
import { parseChord } from "./chord";
import { parseChordSheet, songChords } from "./chord-sheet";
import { shiftKey, shiftSymbol, transposeSheet, writtenKey } from "./song-key";

describe("troca de tom", () => {
  it("usa o nome usual do tom", () => {
    expect([1, 2, -1, 12].map((n) => shiftKey("G", n))).toEqual(["Ab", "A", "F#", "G"]);
    expect([2, 5, -2].map((n) => shiftKey("Em", n))).toEqual(["F#m", "Am", "Dm"]);
  });
  it("mantém o grau na grafia e leva o baixo junto", () => {
    expect(["G", "D/F#", "Bm7(b5)", "C9"].map((c) => shiftSymbol(c, "G", 2))).toEqual(["A", "E/G#", "C#m7(b5)", "D9"]);
    expect(["G", "D/F#", "Am"].map((c) => shiftSymbol(c, "G", 1))).toEqual(["Ab", "Eb/G", "Bbm"]);
  });
  it("nunca escreve dobrado sustenido ou bemol", () => {
    for (let n = -11; n <= 11; n++) {
      for (const c of ["A#", "D#m", "G#", "Eb", "Db/Ab", "F#"]) {
        expect(shiftSymbol(c, "B", n), `${c} ${n}`).not.toMatch(/##|bb/);
      }
    }
  });
  it("todo acorde transposto soa na distância certa", () => {
    const roots = ["C", "C#", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    const pc = (s: string) => "C D EF G A B".indexOf(s[0]) + (s[1] === "#" ? 1 : s[1] === "b" ? -1 : 0);
    for (const key of ["C", "Db", "F#", "Am", "Ebm"])
      for (const root of roots)
        for (let n = -11; n <= 11; n++)
          expect((pc(shiftSymbol(root, key, n)) - pc(root) - n + 48) % 12, `${root} ${key} ${n}`).toBe(0);
  });
  it("tom escrito: forma do capotraste, informado ou primeiro acorde", () => {
    expect(writtenKey(parseChordSheet("Tom: A (forma dos acordes no tom de G)\n\nG  D"), "A")).toBe("G");
    expect(writtenKey(parseChordSheet("Em  D"), "G")).toBe("G");
    expect(writtenKey(parseChordSheet("Em  D"), null)).toBe("Em");
  });
  it("tablatura e acorde não entendido não somem", () => {
    const sheet = parseChordSheet("[Intro]\n   G\nE|--3--|\n\n[Verso]\nG  C7x  D");
    const moved = transposeSheet(sheet, "G", 2);
    expect(songChords(moved).map((c) => [c.symbol, !!c.chord])).toEqual([["A", true], ["D7x", false], ["E", true]]);
    expect(moved.sections[0]).toEqual(sheet.sections[0]);
  });
});

describe("notas do acorde no braço", () => {
  const marks = (symbol: string) => chordMarks(parseChord(symbol)!).map((m) => `${m.note}:${m.label}:${m.kind}`);
  it("tônica em evidência, com a função de cada nota", () => {
    expect(marks("Em7(b5)")).toEqual(["E:T:main", "G:♭3:tone", "B♭:".replace("♭", "b") + "♭5:tone", "D:♭7:tone"]);
  });
  it("com barra, o apoio é o baixo escrito", () => {
    expect(marks("D/F#")).toEqual(["D:T:tone", "F#:3:main", "A:5:tone"]);
    expect(marks("G/A")[0]).toBe("A:B:main");
  });
  it("3ª da nona adicionada é opcional", () => {
    expect(marks("D9")).toContain("F#:3:optional");
  });
});
