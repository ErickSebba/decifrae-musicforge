import { describe, expect, it } from "vitest";
import { parseChordSheet } from "./chord-sheet";
import type { BackingEvent } from "./backing";
import {
  degreeMarks, degreeNote, degreeOf, degreeQuestion, EAR_SETS, earExerciseId, intervalQuestion, itemLabel,
  itemsSound, parseEarExercise, passageItems, pickTonic, progressionQuestion, questionSound, songPassages, suggestedSet,
} from "./ear-training";
import { pitchClassOf } from "./note-utils";

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const bassNotes = (events: BackingEvent[]) => events.flatMap((e) => (e.part === "bass" ? [e.midi] : []));
const chordNotes = (events: BackingEvent[]) => events.flatMap((e) => (e.part === "chord" ? [e.midis] : []));

describe("graus", () => {
  it("grafa a nota do grau e evita acidente dobrado, em todos os tons", () => {
    expect(degreeNote("D", "3")).toBe("F#");
    expect(degreeNote("Eb", "4")).toBe("Ab");
    const rng = seeded(5);
    for (let i = 0; i < 60; i++) {
      const tonic = pickTonic(rng);
      EAR_SETS.degrees[4].items.forEach((item, semitones) => {
        const note = degreeNote(tonic, item);
        expect(note.length).toBeLessThanOrEqual(2);
        expect((pitchClassOf(note) - pitchClassOf(tonic) + 12) % 12).toBe(semitones);
      });
    }
  });

  it("a resposta vale em qualquer oitava; fora do conjunto não responde", () => {
    const { items } = EAR_SETS.degrees[0];
    expect(degreeOf("G", "B1", items)).toBe("3");
    expect(degreeOf("G", "B2", items)).toBe("3");
    expect(degreeOf("G", "C2", items)).toBeNull();
  });

  it("o braço destaca a tônica antes e a nota certa depois", () => {
    const { items } = EAR_SETS.degrees[0];
    expect(degreeMarks("C", items, "1").map((m) => [m.label, m.kind])).toEqual([["T", "main"], ["3", "optional"], ["5", "optional"]]);
    expect(degreeMarks("C", items, "5").find((m) => m.kind === "main")?.note).toBe("G");
  });

  it("a nota fica acima do pedal, que soa até o fim", () => {
    for (const item of EAR_SETS.degrees[4].items) {
      for (const tonic of ["Eb", "E", "B"]) {
        const events = itemsSound(degreeQuestion(item, tonic), [item, "1", item]);
        const pedal = events[0] as Extract<BackingEvent, { part: "bass" }>;
        expect(bassNotes(events)).toHaveLength(1);
        for (const e of events.slice(1)) if (e.part !== "drums") expect(e.beat + e.beats).toBeLessThanOrEqual(pedal.beat + pedal.beats);
        for (const [midi] of chordNotes(events)) expect(midi).toBeGreaterThan(bassNotes(events)[0]);
      }
    }
  });
});

describe("intervalos", () => {
  it("toca a distância pedida, na direção pedida, dentro do braço", () => {
    const rng = seeded(11);
    for (const item of EAR_SETS.intervals[2].items) {
      for (const direction of ["up", "down"] as const) {
        const q = intervalQuestion(item, direction, rng);
        const [from, to] = bassNotes(questionSound(q));
        expect(to - from).toBe(direction === "up" ? Number(item) : -Number(item));
        for (const other of bassNotes(itemsSound(q, EAR_SETS.intervals[2].items))) {
          expect(other).toBeGreaterThanOrEqual(28);
          expect(other).toBeLessThanOrEqual(55);
        }
      }
    }
  });

  it("os dois sentidos aparecem", () => {
    const rng = seeded(2);
    const ways = new Set(Array.from({ length: 20 }, () => intervalQuestion("7", "both", rng).direction));
    expect(ways.size).toBe(2);
  });
});

describe("progressões", () => {
  const sheet = parseChordSheet("[Verso]\nG  D/F#  Em  C\n[Refrão]\nC  G  D  D  Em\n[Fim]\nG  C");

  it("tira trechos de quatro acordes, com o grau de cada um no tom", () => {
    const passages = songPassages("Exemplo", sheet, "G");
    expect(passages.map((p) => p.chords.map((c) => c.symbol).join(" "))).toEqual(["G D/F# Em C", "C G D Em"]);
    expect(passages[0].chords.map((c) => itemLabel("progressions", c.item))).toEqual(["1", "5", "6m", "4"]);
    expect(passages[0].palette).toHaveLength(4);
  });

  it("em tom menor os graus contam da tônica menor", () => {
    const [p] = songPassages("Exemplo", parseChordSheet("Em  C  G  D"), "Em");
    expect(p.chords.map((c) => itemLabel("progressions", c.item))).toEqual(["1m", "♭6", "♭3", "♭7"]);
  });

  it("música com menos de três acordes diferentes não dá pergunta", () => {
    expect(songPassages("Curta", parseChordSheet("G  D  G  D"), "G")).toEqual([]);
  });

  it("esconde um acorde que não é o primeiro, com respostas sem repetição e a certa entre elas", () => {
    const passages = songPassages("Exemplo", sheet, "G");
    const rng = seeded(9);
    for (const item of passageItems(passages)) {
      for (let i = 0; i < 10; i++) {
        const q = progressionQuestion(item, passages, [], rng);
        expect(q.gap).toBeGreaterThan(0);
        expect(q.options.filter((o) => o.item === item)).toEqual([q.passage.chords[q.gap]]);
        expect(new Set(q.options.map((o) => o.item)).size).toBe(q.options.length);
        expect(bassNotes(questionSound(q))).toHaveLength(q.passage.chords.length);
        const wrong = q.options.find((o) => o.item !== item)!.item;
        expect(chordNotes(itemsSound(q, [item, wrong, item]))).toHaveLength(6);
      }
    }
  });

  it("oferece entre as respostas o acorde que mais se confunde", () => {
    const long = songPassages("Longa", parseChordSheet("C  Dm  Em  F  G  Am  Bb"), "C");
    const confusions = [{ mode: "progressions" as const, expected: "7", answered: "10", misses: 2, score: 2 }];
    for (let seed = 1; seed < 20; seed++) {
      const q = progressionQuestion("7", long, confusions, seeded(seed));
      expect(q.options.map((o) => o.symbol)).toContain("Bb");
    }
  });
});

describe("conjuntos", () => {
  it("abre no menor conjunto que tem a maior confusão", () => {
    const miss = (expected: string, answered: string, score = 1) => ({ mode: "degrees" as const, expected, answered, misses: 1, score });
    expect(suggestedSet("degrees", [])).toBe("triade");
    expect(suggestedSet("degrees", [miss("4", "3")])).toBe("maior");
    expect(suggestedSet("degrees", [miss("b3", "3"), miss("1", "5", 0.1)])).toBe("cromatica");
  });

  it("o id guardado no Progresso volta ao mesmo exercício", () => {
    expect(parseEarExercise(earExerciseId("degrees", "maior"))).toMatchObject({ mode: "degrees", setId: "maior", label: "Ouvido, graus: Escala maior" });
    expect(parseEarExercise("progressions")).toMatchObject({ mode: "progressions" });
    expect(parseEarExercise("degrees:sumiu")).toBeNull();
    expect(parseEarExercise("l1")).toBeNull();
  });
});
