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

describe("letra continua letra", () => {
  it.each(["E A VIDA", "A Deus", "E  Deus", "A casa  E a rua", "A B C do amor", "E agora", "Bis"])("%s", (line) => {
    expect(read(line)).toBe("");
  });
});
