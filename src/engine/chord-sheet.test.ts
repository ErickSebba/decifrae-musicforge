import { describe, expect, it } from "vitest";
import { lyricSegments, parseChordSheet, songChords, type SheetLine } from "./chord-sheet";

// Letras inventadas: o repositório é público, e cifras de terceiros não entram nele.
const Z = "\u200B"; // caractere invisível que o site põe no início das linhas
const text = (...lines: string[]) => lines.join("\n");
const symbols = (line: SheetLine) =>
  line.type === "chords" || line.type === "tab" ? line.chords.map((c) => c.symbol) : [];
const linesOf = (source: string) => parseChordSheet(source).sections.flatMap((s) => s.lines);

const SITE = text(
  "Canto de Exemplo",
  "Banda Fictícia",
  "",
  "Tom: G",
  "",
  `${Z}[Intro] D9  C9  D9`,
  `${Z}        C9`,
  "",
  "[Tab - Intro]",
  "",
  "   D9                   C9",
  "E|---------0---------0----------| ",
  "B|-----3----------3----------3--| ",
  "G|---2----------2----------0----| ",
  "D|-0----------0-----------------| ",
  "A|----------------------3-------| ",
  "E|------------------------------| ",
  "",
  `${Z}[Primeira Parte]`,
  "",
  `${Z}  D9        C9`,
  `${Z}O sol nasceu na serra`,
  `${Z}               D9   ( D4  D )`,
  `${Z}E o rio desceu cantando`,
  "",
  `${Z}[Refrão]`,
  "",
  `${Z}         Am    D9`,
  `${Z}Vem canta__mos`
);

describe("cifra no formato do site", () => {
  const sheet = parseChordSheet(SITE);

  it("título, artista, tom e seções na ordem", () => {
    expect(sheet).toMatchObject({ title: "Canto de Exemplo", artist: "Banda Fictícia", key: "G" });
    expect(sheet.sections.map((s) => s.name)).toEqual([
      "Intro",
      "Tab - Intro",
      "Primeira Parte",
      "Refrão",
    ]);
  });

  it("acordes na mesma linha do nome da seção", () => {
    expect(sheet.sections[0].lines.map(symbols)).toEqual([["D9", "C9", "D9"], ["C9"]]);
  });

  it("tablatura fica separada: E, B e G das cordas não viram acorde", () => {
    const [tab] = sheet.sections[1].lines;
    expect(sheet.sections[1].lines).toHaveLength(1);
    expect(tab).toMatchObject({ type: "tab" });
    expect(symbols(tab)).toEqual(["D9", "C9"]);
    expect(tab.type === "tab" && tab.rows).toHaveLength(6);
  });

  it("acordes da música na ordem, sem repetir os da tablatura", () => {
    expect(songChords(sheet).map((c) => c.symbol)).toEqual(
      "D9 C9 D9 C9 D9 C9 D9 D4 D Am D9".split(" ")
    );
    expect(songChords(sheet).every((c) => c.chord)).toBe(true);
  });

  it("acordes entre parênteses são de passagem", () => {
    const passing = songChords(sheet).filter((c) => c.passing);
    expect(passing.map((c) => c.symbol)).toEqual(["D4", "D"]);
  });

  it("coluna ignora o caractere invisível e alinha com a letra", () => {
    const [line] = sheet.sections[2].lines;
    if (line.type !== "chords") throw new Error("esperava acordes");
    expect(line.lyric).toBe("O sol nasceu na serra");
    expect(line.chords.map((c) => c.column)).toEqual([2, 12]);
  });

  it("segmentos juntam acorde e sílaba, sem os '_' de alongamento", () => {
    const [line] = sheet.sections[3].lines;
    if (line.type !== "chords") throw new Error("esperava acordes");
    expect(lyricSegments(line.chords, line.lyric!).map((s) => [s.chord?.symbol, s.text])).toEqual([
      [undefined, "Vem canta"],
      ["Am", "mos"],
      ["D9", ""],
    ]);
  });
});

describe("cifra sem tom nem seções", () => {
  const sheet = parseChordSheet(
    text(
      "D-DU -UD- D-DU -UD-",
      "",
      "D                C   ",
      "Lua cheia na varanda   ",
      "          Am  {     D   ",
      "Noite clara   ",
      "D ",
      "fim.",
      "",
      "https://exemplo.com/cifra"
    )
  );

  it("batida escrita com D/U não vira acorde de Ré", () => {
    expect(sheet.sections[0].lines[0]).toEqual({ type: "strum", text: "D-DU -UD- D-DU -UD-" });
  });

  it("sinal solto não atrapalha os acordes e continua registrado", () => {
    expect(songChords(sheet).map((c) => c.symbol)).toEqual(["D", "C", "Am", "D", "D"]);
    expect(sheet.sections[0].lines[2]).toMatchObject({ marks: ["{"] });
  });

  it("não inventa título, tom nem seção; guarda o link", () => {
    expect(sheet).toMatchObject({
      title: null,
      artist: null,
      key: null,
      source: "https://exemplo.com/cifra",
    });
    expect(sheet.sections.map((s) => s.name)).toEqual([""]);
  });
});

describe("casos de borda", () => {
  it("acorde não entendido aparece marcado, com o símbolo original", () => {
    const [chord, unknown] = songChords(parseChordSheet("G  C7(xyz)"));
    expect(chord.chord).not.toBeNull();
    expect(unknown).toMatchObject({ symbol: "C7(xyz)", chord: null });
  });

  it("letra que começa com A, E ou Com não vira acorde", () => {
    for (const lyric of ["A noite vem", "E o dia vai", "Com a gente", "Em paz", "Ele e ela"]) {
      expect(linesOf(lyric), lyric).toEqual([{ type: "lyric", text: lyric }]);
    }
  });

  it("parêntese com repetição agrupa; sem ela, é passagem", () => {
    const [grouped] = linesOf("(D9 C9) 2x");
    expect(grouped).toMatchObject({
      marks: ["2x"],
      chords: [{ passing: false }, { passing: false }],
    });
    const [extension] = linesOf("(D7(9) G)");
    expect(symbols(extension)).toEqual(["D7(9)", "G"]);
  });

  it("barras e traços entre acordes não viram tablatura nem batida", () => {
    expect(symbols(linesOf("| D | A - Bm |")[0])).toEqual(["D", "A", "Bm"]);
    expect(symbols(linesOf("D | A - Bm")[0])).toEqual(["D", "A", "Bm"]);
    expect(symbols(linesOf("D - D")[0])).toEqual(["D", "D"]);
  });

  it("seção com dois-pontos e capotraste com tom de forma", () => {
    const sheet = parseChordSheet(
      text(
        "Tom: A (forma dos acordes no tom de G)",
        "Capotraste na 2ª casa",
        "Intro: G D",
        "Refrão:",
        "C"
      )
    );
    expect(sheet).toMatchObject({ key: "A", shapeKey: "G", capo: 2 });
    expect(sheet.sections.map((s) => s.name)).toEqual(["Intro", "Refrão"]);
  });

  it("quebra de linha do Windows e tabulação preservam a coluna", () => {
    const [line] = linesOf("\tD\r\nLuz do luar\r\n");
    expect(line).toMatchObject({ lyric: "Luz do luar", chords: [{ column: 8 }] });
  });

  it("texto vazio devolve cifra vazia", () => {
    expect(parseChordSheet(" \n\n").sections).toEqual([]);
  });

  it("nada some: todo texto visível da cifra está no resultado", () => {
    const kept = JSON.stringify(parseChordSheet(SITE));
    const words = SITE.split(Z).join("").split(/[\s[\]()]+/);
    for (const word of words.filter((w) => w && w !== "Tom:")) {
      expect(kept, word).toContain(word);
    }
  });
});
