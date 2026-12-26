import { describe, expect, it } from "vitest";
import { parseChord, type ChordOptions } from "./chord";

/** "grau:nota" na ordem dos graus — esperado escrito à mão, não copiado do motor. */
const spelled = (symbol: string, options?: ChordOptions) =>
  parseChord(symbol, options)
    ?.tones.map((t) => `${t.degree}:${t.note}`)
    .join(" ");

describe("parseChord — notas e funções", () => {
  it.each([
    ["G", "1:G 3:B 5:D"],
    ["Bb", "1:Bb 3:D 5:F"],
    ["F#m", "1:F# b3:A 5:C#"],
    ["Ebm", "1:Eb b3:Gb 5:Bb"],
    ["B°", "1:B b3:D b5:F"],
    ["Bdim7", "1:B b3:D b5:F bb7:Ab"],
    ["C+", "1:C 3:E #5:G#"],
    ["A7", "1:A 3:C# 5:E b7:G"],
    ["Am7", "1:A b3:C 5:E b7:G"],
    ["Bm7(b5)", "1:B b3:D b5:F b7:A"],
    ["Bø", "1:B b3:D b5:F b7:A"],
    ["D4", "1:D 4:G 5:A"],
    ["Dsus4", "1:D 4:G 5:A"],
    ["Dsus2", "1:D 2:E 5:A"],
    ["D7/4", "1:D 4:G 5:A b7:C"],
    ["D7(9)", "1:D 3:F# 5:A b7:C 9:E"],
    ["E7(b9)", "1:E 3:G# 5:B b7:D b9:F"],
    ["C6", "1:C 3:E 5:G 6:A"],
    ["C6/9", "1:C 3:E 5:G 6:A 9:D"],
    ["C7(#11)", "1:C 3:E 5:G b7:Bb #11:F#"],
    ["C7(13)", "1:C 3:E 5:G b7:Bb 13:A"],
    ["A5", "1:A 5:E"],
    ["Am4", "1:A b3:C 5:E 11:D"],
  ])("%s", (symbol, expected) => {
    expect(spelled(symbol)).toBe(expected);
  });

  it.each([
    [["C7M", "Cmaj7", "CM7", "C7+", "CΔ"], "1:C 3:E 5:G 7:B"],
    [["Cm7M", "CmM7", "Cm(maj7)"], "1:C b3:Eb 5:G 7:B"],
    [["Bm7(b5)", "Bm7b5", "Bm7/5-", "Bm7(5-)", "Bm7-5"], "1:B b3:D b5:F b7:A"],
    [["E7(#9)", "E7/9+", "E7(9+)"], "1:E 3:G# 5:B b7:D #9:F##"],
    [["G7(#5)", "G7/5+", "G7(5+)"], "1:G 3:B #5:D# b7:F"],
  ])("grafias equivalentes: %s", (symbols, expected) => {
    for (const symbol of symbols) expect(spelled(symbol), symbol).toBe(expected);
  });
});

describe("'9' sem sétima", () => {
  it("é nona adicionada: sem b7, e a 3ª pode estar omitida no violão", () => {
    expect(spelled("D9")).toBe("1:D 3:F# 5:A 9:E");
    expect(spelled("Cadd9")).toBe(spelled("C9"));
    const omitted = parseChord("D9")!.tones.filter((t) => t.mayBeOmitted);
    expect(omitted.map((t) => t.note)).toEqual(["F#"]);
    expect(parseChord("D7(9)")!.tones.some((t) => t.mayBeOmitted)).toBe(false);
  });

  it("a música pode pedir a leitura como dominante; add9 e 7M não mudam", () => {
    const options = { extensionWithoutSeventh: "dominant" } as const;
    expect(spelled("D9", options)).toBe("1:D 3:F# 5:A b7:C 9:E");
    expect(spelled("Dadd9", options)).toBe("1:D 3:F# 5:A 9:E");
    expect(spelled("D7M(9)", options)).toBe("1:D 3:F# 5:A 7:C# 9:E");
    expect(spelled("D4", options)).toBe("1:D 4:G 5:A");
  });
});

describe("baixo depois da barra", () => {
  it("separa o baixo sem mudar as notas do acorde", () => {
    expect(parseChord("D/F#")).toMatchObject({ root: "D", bass: "F#" });
    expect(spelled("D/F#")).toBe(spelled("D"));
    expect(parseChord("Am7/G")).toMatchObject({ root: "A", bass: "G" });
    expect(parseChord("G")!.bass).toBeNull();
  });

  it("número depois da barra é extensão, não baixo", () => {
    expect(parseChord("C7/9")!.bass).toBeNull();
    expect(spelled("C7/9")).toBe(spelled("C7(9)"));
  });
});

it("não inventa: palavra ou sufixo desconhecido devolve null", () => {
  for (const text of ["", "Glória", "Deus", "Ele", "Com", "H7", "am", "C7(xyz)", "D-DU", "Cb°7"]) {
    expect(parseChord(text), text).toBeNull();
  }
});
