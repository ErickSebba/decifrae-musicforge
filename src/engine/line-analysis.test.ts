import { describe, expect, it } from "vitest";
import type { LineNote } from "./bass-line";
import { parseChord } from "./chord";
import { checkLevel, countRests, describeLine, lineSpans, noteRole, readLine, suggestApproaches, type LineChord } from "./line-analysis";
import { noteToMidi } from "./note-utils";

/** "G D/F#:2 C": acordes de 4 tempos, salvo os que trazem a duração. */
const chords = (text: string): LineChord[] => {
  let at = 0;
  return text.split(" ").map((token) => {
    const [symbol, beats = "4"] = token.split(":");
    const start = at;
    at += Number(beats);
    return { symbol, chord: parseChord(symbol), start, end: at };
  });
};
/** "G1:3 C#2": notas em sequência; duração padrão 1. "-" = pausa. */
const line = (text: string): LineNote[] => {
  let at = 0;
  return text.split(" ").flatMap((token, i) => {
    const [note, beats = "1"] = token.split(":");
    const beat = at;
    at += Number(beats);
    return note === "-" ? [] : [{ bar: 0, step: i, beat, beats: Number(beats), midi: noteToMidi(note) }];
  });
};
const read = (notes: string, song: string, key: string | null = "G") => readLine(line(notes), { chords: chords(song), key });

describe("função das notas", () => {
  it("pelo acorde do momento, com o baixo escrito valendo como tônica", () => {
    const r = read("G1 B1 D2 F#1 E1 G1 B1 C2", "G C/E");
    expect(r.notes.map((n) => noteRole(n, true))).toEqual(["T", "3", "5", "aprox.", "T", "5", "fora", "1"]);
  });
  it("grafia segue o acorde e o tom", () => {
    expect(readLine(line("Eb2 Ab1"), { chords: chords("Cm Fm"), key: "Cm" }).notes.map((n) => n.name)).toEqual(["Eb", "Ab"]);
    expect(read("C#2", "G").notes[0].name).toBe("C#");
  });
  it("acorde não entendido não julga a nota", () => {
    const r = read("A1", "X?");
    expect(noteRole(r.notes[0], false)).toBe("");
    expect(checkLevel(r, 1)).toMatchObject({ met: true, missing: [] });
  });
});

describe("trechos", () => {
  it("D9, D4 e D contam como um só", () => {
    expect(lineSpans(chords("D9:2 D4:1 D:1 G")).map((s) => [s.symbol, s.start, s.end])).toEqual([["D9", 0, 4], ["G", 4, 8]]);
  });
});

describe("aproximações", () => {
  const kinds = (last: string, to: string, arrival: string, key = "G", from = "G", root = "G1:3") =>
    readLine(line(`${root} ${last} ${arrival}`), { chords: chords(`${from} ${to}`), key }).notes[1].approach;

  it("em G → D: C# é cromática (e da escala de Ré), C é da escala, A é dominante", () => {
    expect(kinds("C#2", "D", "D2")).toEqual(["chromatic", "scale"]);
    expect(kinds("D#2", "D", "D2")).toEqual(["chromatic"]);
    expect(kinds("C2", "D", "D2")).toEqual(["scale"]);
    expect(kinds("A1", "D", "D2")).toEqual(["dominant"]);
  });
  it("distância é a real: C#1 não prepara D2 por meio tom", () => {
    expect(kinds("C#3", "D", "D2")).toEqual([]);
  });
  it("repetir a tônica atual não é movimento, mas serve como dominante", () => {
    expect(kinds("C2", "D", "D2", "G", "C", "C2:3")).toEqual([]);
    expect(kinds("A1", "D", "D2", "G", "Am", "A1:3")).toEqual(["dominant"]);
  });
  it("última nota pode preparar o começo da seção ou a seção seguinte", () => {
    const back = read("G1:4 D2:3 F#1:1", "G D");
    expect(back.notes[2]).toMatchObject({ degree: "3", approachTo: "G" });
    const onward = readLine(line("G1:3 B1"), { chords: chords("G"), key: "G", after: parseChord("C") });
    expect(onward.notes[1].approach).toContain("chromatic");
  });
  it("a 5ª do acorde também pode ser preparada no meio dele", () => {
    expect(read("G1:2 C#2 D2", "G").notes[1]).toMatchObject({ approach: ["chromatic"], approachTo: "5ª de G" });
  });
});

describe("níveis", () => {
  const met = (notes: string, song: string, level: 1 | 2 | 3 | 4 | 5 | 6) => checkLevel(read(notes, song), level).met;
  it("1: só tônicas, na entrada de cada acorde", () => {
    expect(met("G1:4 D2:4", "G D", 1)).toBe(true);
    expect(checkLevel(read("G1:4 -:1 D2:3", "G D"), 1).missing).toEqual([{ beat: 4, text: "D não começa na tônica" }]);
    expect(checkLevel(read("G1:2 B1:2", "G"), 1).missing[0].text).toBe("B em G é a 3");
  });
  it("2: pede um salto de oitava", () => {
    expect(met("G1:2 G2:2", "G", 2)).toBe(true);
    expect(met("G1:4", "G", 2)).toBe(false);
  });
  it("3: tônica e 5ª; a 5ª diminuta vale no m7(b5)", () => {
    expect(met("G1:2 D2:2", "G", 3)).toBe(true);
    expect(met("F#1:2 C2:2", "F#m7(b5)", 3)).toBe(true);
    expect(met("G1:2 B1:2", "G", 3)).toBe(false);
  });
  it("4, 5 e 6: cada troca com a sua aproximação", () => {
    expect(met("G1:3 C#2 D2:4", "G D", 4)).toBe(true);
    expect(met("G1:3 C2 D2:4", "G D", 4)).toBe(false);
    expect(met("G1:3 C2 D2:4", "G D", 5)).toBe(true);
    expect(met("G1:3 A1 D2:4", "G D", 6)).toBe(true);
    expect(checkLevel(read("G1:3 C#2 D2:4 E1:4", "G D Em"), 4).prepared).toEqual({ done: 1, total: 2 });
  });
  it("acorde curto não pede aproximação; dominante é opcional com baixo escrito", () => {
    expect(checkLevel(read("G1 D2:3", "G:1 D:3"), 4).prepared).toEqual({ done: 0, total: 0 });
    expect(checkLevel(read("G1:4 B1:4", "G G/B"), 6).prepared).toEqual({ done: 0, total: 0 });
  });
  it("linha vazia não cumpre nível nenhum", () => {
    expect(checkLevel(readLine([], { chords: chords("X?"), key: null }), 1).met).toBe(false);
  });
});

describe("níveis 8 a 11", () => {
  const check = (notes: string, song: string, level: 8 | 9 | 10 | 11, options = {}) => checkLevel(read(notes, song), level, options);

  it("8: meio tom acima e meio tom abaixo da chegada, em qualquer ordem", () => {
    expect(check("G1:3 D#2:0.5 C#2:0.5 D2:4", "G D", 8).met).toBe(true);
    expect(check("G1 B1 D2 C#2:0.5 D#2:0.5 D2:4", "G D", 8).met).toBe(true);
    expect(check("G1:3 E2:0.5 C#2:0.5 D2:4", "G D", 8).missing.map((m) => m.text)).toContain("G → D sem cerco");
    expect(check("G1:3 D#1:0.5 C#1:0.5 D2:4", "G D", 8).met).toBe(false); // cerca o D de outra oitava
  });
  it("8: as duas notas do cerco dizem o que preparam, e o resumo conta um cerco", () => {
    const r = read("G1:3 D#2:0.5 C#2:0.5 D2:4", "G D");
    expect(r.notes.map((n) => noteRole(n, true))).toEqual(["T", "cerco", "cerco", "T"]);
    expect(r.notes[1].approachTo).toBe("D");
    expect(describeLine(r, 0)).toBe("Tônica na entrada de 2 de 2 acordes; nenhuma aproximação; 1 cerco; nenhuma pausa.");
  });
  it("cerco da 5ª, no meio do acorde", () => {
    expect(read("G1 D#2:0.5 C#2:0.5 D2:2", "G").notes[1]).toMatchObject({ enclosure: true, approachTo: "5ª de G" });
  });
  it("9: cada acorde começa na 3ª ou na 5ª escolhida; no sus, na nota que substitui a 3ª", () => {
    expect(check("B1:4 F#1:4", "G D", 9, { start: "3" }).met).toBe(true);
    expect(check("B1:4 F#1:4", "G D", 9, { start: "5" }).missing[0].text).toBe("G começa em B, e não em D");
    expect(check("G1:4", "Dsus4", 9, { start: "3" }).met).toBe(true);
    expect(check("E1:4", "C/E", 9, { start: "3" }).met).toBe(true);
  });
  it("9: quem chega na 3ª prepara a 3ª", () => {
    expect(read("B1:3 F1:1 F#1:4", "G D").notes[1]).toMatchObject({ approach: ["chromatic"], approachTo: "D" });
  });
  it("10: primeira nota de cada acorde a até um tom da anterior", () => {
    expect(check("G1:4 F#1:4 G1:4 G1:4", "G D Em C", 10).met).toBe(true);
    expect(check("G1:4 D2:4", "G D", 10).missing[0].text).toBe("D começa em D, a 7 semitons de G");
    expect(check("G1:4 G1:4", "G D", 10).missing[0].text).toBe("D começa em G, que não é do acorde");
    expect(check("G1:4 -:1 F#1:3", "G D", 10).missing[0].text).toBe("D entra sem nota");
  });
  it("10: se nenhuma nota do acorde alcança, vale a mais próxima", () => {
    // De D, o Bdim (B D F) tem D; de G#, as mais próximas são B e F, a 3 semitons.
    expect(check("G#1:4 B1:4", "E Bdim", 10).met).toBe(true);
  });
  it("11: um ritmo que volta e uma pausa; as notas são livres", () => {
    expect(check("G1:1.5 B1:0.5 -:2 D2:1.5 F2:0.5 -:2", "G D", 11).met).toBe(true);
    expect(check("G1:1.5 B1:2.5 D2:1.5 F#1:2.5", "G D", 11).missing.map((m) => m.text)).toEqual(["falta uma pausa"]);
    expect(check("G1:4 D2:3 -:1", "G D", 11).missing[0].text).toMatch(/^nenhum ritmo/);
  });
  it("pausas: silêncio antes, entre e depois das notas", () => {
    expect(countRests(line("-:1 G1 -:0.5 G1:1.5"), 4)).toBe(2);
    expect(countRests(line("G1 G1:2"), 4)).toBe(1);
  });
});

describe("resumo", () => {
  it("descreve sem julgar", () => {
    expect(describeLine(read("G1:3 C#2 D2:4", "G D"), 0)).toBe("Tônica na entrada de 2 de 2 acordes; 1 aproximação; nenhuma pausa.");
    expect(describeLine(read("G1:2 F2 G1", "G"), 2)).toContain("2 pausas; 1 nota fora do acorde");
  });
});

describe("sugestões (exemplo do plano: G – D – Em – C em Sol)", () => {
  const names = (from: string, to: string) => {
    const all = suggestApproaches(parseChord(from)!, parseChord(to)!, "G");
    const of = (kind: string) => all.filter((s) => s.kind === kind).map((s) => s.note).sort().join(" ");
    return [of("chromatic"), of("scale"), of("dominant")];
  };
  it("batem com a tabela", () => {
    expect(names("G", "D")).toEqual(["C# D#", "C E", "A"]);
    expect(names("D", "Em")).toEqual(["D# F", "F#", "B"]);
    expect(names("Em", "C")).toEqual(["B C#", "B D", "G"]);
    expect(names("C", "G")).toEqual(["F# G#", "A F#", "D"]);
  });
  it("toda sugestão é reconhecida como o que ela é", () => {
    for (const [from, to] of [["G", "D"], ["D", "Em"], ["Em", "C"], ["C", "D"], ["E", "A"], ["G", "D/F#"], ["C9", "G/B"]]) {
      for (const s of suggestApproaches(parseChord(from)!, parseChord(to)!, "G")) {
        const target = noteToMidi(`${parseChord(to)!.bass ?? parseChord(to)!.root}2`);
        const notes: LineNote[] = [
          { bar: 0, step: 0, beat: 3, beats: 1, midi: target + s.offset },
          { bar: 1, step: 0, beat: 4, beats: 4, midi: target },
        ];
        expect(readLine(notes, { chords: chords(`${from} ${to}`), key: "G" }).notes[0].approach).toContain(s.kind);
      }
    }
  });
});
