import { describe, expect, it } from "vitest";
import { parseChordSheet, songChords } from "./chord-sheet";

const read = (line: string) => {
  const sheet = parseChordSheet(`${line}\nletra inventada aqui`);
  return songChords(sheet).map((c) => (c.chord ? c.symbol : `${c.symbol}?`)).join(" ");
};

describe("símbolo estranho no meio dos acordes não apaga os outros", () => {
  it.each(["N.C.", "NC", "*", "~", "->", "•", "bis", "(riff)", "Solo:", "devagar"])("G  %s  D", (extra) => {
    expect(read(`G  ${extra}  D`)).toBe("G D");
  });
  it("o que parece acorde fica para corrigir", () => {
    expect(read("G  H7  D")).toBe("G H7? D");
    expect(read("G  Dmx  C")).toBe("G Dmx? C");
  });
  it("o símbolo continua visível nas marcas da linha", () => {
    const [line] = parseChordSheet("G  N.C.  D  (riff)").sections[0].lines;
    expect(line).toMatchObject({ type: "chords", marks: ["N.C.", "riff"] });
  });
});

describe("anotação junto dos acordes não apaga nem inventa acorde", () => {
  it.each([
    ["G  bis", "G"], ["G  (bis)", "G"], ["D  (riff)", "D"], ["Am   Solo", "Am"], ["A   Solo", "A"],
    ["G (2 vezes)", "G"], ["G  D  (2 vezes)", "G D"], ["G  D  C  repete 2 vezes", "G D C"],
    ["G D - 2 vezes", "G D"], ["G  D  (ad libitum)", "G D"], ["G  D  3 vezes", "G D"],
    ["G  D  Ad lib", "G D"], ["G  D.", "G D"], ["G  D…", "G D"],
    ["G  D  (Bis)", "G D"], ["G  D  Final", "G D"], ["G  D  (Base)", "G D"], ["G  D  BIS", "G D"],
    ["G  D  Coro", "G D"], ["G  D  Baixo", "G D"],
  ])("%s", (line, chords) => {
    expect(read(line)).toBe(chords);
  });
  it("(Bis) não vira acorde de passagem nem encurta o anterior", () => {
    const chords = songChords(parseChordSheet("G  D  (Bis)"));
    expect(chords.map((c) => c.passing)).toEqual([false, false]);
  });
});

describe("letra continua letra", () => {
  it.each(["E A VIDA", "A Deus", "E  Deus", "A casa  E a rua", "A B C do amor", "E agora", "Bis", "E  A  GRAÇA", "E  A  VIDA", "A volta", "E fim", "A base."])("%s", (line) => {
    expect(read(line)).toBe("");
  });
});
