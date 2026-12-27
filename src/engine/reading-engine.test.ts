import { describe, it, expect } from "vitest";
import {
  DEFAULT_NOTE_RANGE,
  applyOutcome,
  createTimedRound,
  describeMiss,
  isCorrectAnswer,
  isRightReply,
  notePlaces,
  notePool,
  noteToBassTex,
  pickRandomNote,
  roundAccuracy,
  soundingOctave,
  timeLimitForDifficulty,
  type AnswerOutcome,
  type TimedRoundState,
} from "./reading-engine";
import { BASS_4_STRING } from "../config/instrument";

const POOL = notePool(DEFAULT_NOTE_RANGE, BASS_4_STRING);
const at = (sounding: string) => ({ sounding, position: { stringIndex: 0, fret: 0 } });

describe("isCorrectAnswer", () => {
  it("aceita a letra certa, ignorando a oitava", () => {
    expect(isCorrectAnswer("A2", "A")).toBe(true);
    expect(isCorrectAnswer("C3", "C")).toBe(true);
    expect(isCorrectAnswer("E2", "E")).toBe(true);
  });

  it("rejeita a letra errada", () => {
    expect(isCorrectAnswer("A2", "B")).toBe(false);
    expect(isCorrectAnswer("C3", "D")).toBe(false);
  });

  it("vale o nome escrito: Gb não é F#", () => {
    expect(isCorrectAnswer("F#2", "F#")).toBe(true);
    expect(isCorrectAnswer("Gb2", "F#")).toBe(false);
    expect(isCorrectAnswer("F#2", "F")).toBe(false);
  });
});

describe("região do braço", () => {
  it("o padrão são as naturais das casas 0 a 4", () => {
    expect(POOL).toEqual(["E2", "F2", "G2", "A2", "B2", "C3", "D3", "E3", "F3", "G3", "A3", "B3"]);
  });
  it("uma corda em uma região, com os dois nomes das pretas", () => {
    expect(notePool({ region: "meio", string: 0, accidentals: true }, BASS_4_STRING)).toEqual([
      "A2", "A#2", "Bb2", "B2", "C3",
    ]);
  });
  it("toda nota de toda região tem lugar no braço", () => {
    for (const region of ["inicio", "meio", "alto"] as const) {
      for (const string of [null, 0, 1, 2, 3]) {
        const pool = notePool({ region, string, accidentals: true }, BASS_4_STRING);
        expect(pool.length).toBeGreaterThan(1);
        expect(pool.every((n) => notePlaces(n, BASS_4_STRING).length > 0)).toBe(true);
      }
    }
  });
  it("não repete a nota anterior", () => {
    const draws = [0, 0, 0.5];
    expect(pickRandomNote(["E2", "F2"], () => draws.shift()!, "E2")).toBe("F2");
  });
});

describe("resposta no braço", () => {
  it("vale qualquer lugar com a mesma altura; em outra oitava, não", () => {
    expect(notePlaces("A2", BASS_4_STRING)).toEqual([{ stringIndex: 0, fret: 5 }, { stringIndex: 1, fret: 0 }]);
    expect(isRightReply("A2", at("A1"))).toBe(true);
    expect(isRightReply("Gb2", at("F#1"))).toBe(true);
    expect(isRightReply("A2", at("A2"))).toBe(false);
  });
  it("o erro diz o que houve", () => {
    expect(describeMiss("A2", at("A2"))).toBe("É A, mas em outra oitava.");
    expect(describeMiss("A2", at("B1"))).toBe("Era A.");
    expect(describeMiss("Gb2", { name: "F#" })).toBe("Mesmo som, mas está escrita como Gb.");
    expect(describeMiss("Gb2", { name: "G" })).toBe("Era Gb.");
  });
});

describe("pickRandomNote", () => {
  it("sempre retorna uma nota do pool", () => {
    for (let i = 0; i < 50; i++) {
      expect(POOL).toContain(pickRandomNote(POOL));
    }
  });

  it("usa o rng injetado para selecionar a posição (determinístico)", () => {
    expect(pickRandomNote(POOL, () => 0)).toBe(POOL[0]);
    expect(pickRandomNote(POOL, () => 0.999)).toBe(POOL[POOL.length - 1]);
    const pool = ["E2", "F2", "G2"];
    expect(pickRandomNote(pool, () => 0.5)).toBe("F2"); // floor(0.5 * 3) = 1 -> índice 1

  });
});

describe("noteToBassTex", () => {
  it("monta alphaTex em clave de fá com a nota escrita", () => {
    expect(noteToBassTex("G2")).toContain("\\clef F4");
    expect(noteToBassTex("G2")).toContain("g2");
    expect(noteToBassTex("C3")).toContain("c3");
  });

  it("clave de sol emite \\clef G2 com a escrita UMA 8ª ACIMA (convenção de guitarra)", () => {
    const tex = noteToBassTex("A3", "G");
    expect(tex).toContain("\\clef G2");
    expect(tex).toContain("a4"); // mesma nota soante, escrita 8ª acima em sol
    expect(noteToBassTex("E2", "G")).toContain("e3");
  });

  it("sem parâmetro o default segue fá (contrato dos chamadores antigos)", () => {
    expect(noteToBassTex("A3")).toContain("\\clef F4");
  });
});

describe("soundingOctave", () => {
  it("é uma oitava abaixo do escrito (baixo soa 8ª abaixo)", () => {
    expect(soundingOctave("E2")).toBe(1); // escrito E2 -> soa E1
    expect(soundingOctave("A2")).toBe(1); // escrito A2 -> soa A1
    expect(soundingOctave("C3")).toBe(2); // escrito C3 -> soa C2
  });
});

describe("timeLimitForDifficulty", () => {
  it("valores positivos e estritamente decrescentes de Fácil → Difícil", () => {
    const facil = timeLimitForDifficulty("facil");
    const medio = timeLimitForDifficulty("medio");
    const dificil = timeLimitForDifficulty("dificil");
    expect(dificil).toBeGreaterThan(0);
    expect(facil).toBeGreaterThan(medio);
    expect(medio).toBeGreaterThan(dificil);
  });
});

/** Aplica uma sequência de resultados de uma vez (leitura dos cenários fica linear). */
function play(state: TimedRoundState, outcomes: AnswerOutcome[]): TimedRoundState {
  return outcomes.reduce(applyOutcome, state);
}

describe("rodada fixa — término e contagens", () => {
  it("termina exatamente na N-ésima resposta, não antes", () => {
    const almost = play(createTimedRound({ kind: "fixed", total: 3 }), ["correct", "wrong"]);
    expect(almost.finished).toBe(false);
    const done = applyOutcome(almost, "timeout");
    expect(done.finished).toBe(true);
    expect(done.answered).toBe(3);
  });

  it("conta correct/wrong/timeout separados e calcula a acurácia", () => {
    const s = play(createTimedRound({ kind: "fixed", total: 4 }), [
      "correct",
      "wrong",
      "correct",
      "timeout",
    ]);
    expect(s.correct).toBe(2);
    expect(s.wrong).toBe(1);
    expect(s.timeouts).toBe(1);
    expect(roundAccuracy(s)).toBeCloseTo(0.5, 6);
  });

  it("acurácia sem respostas é 0 (sem divisão por zero)", () => {
    expect(roundAccuracy(createTimedRound({ kind: "fixed", total: 5 }))).toBe(0);
  });
});

describe("streak", () => {
  it("cresce com acertos e zera em erro E em timeout; bestStreak não regride", () => {
    let s = play(createTimedRound({ kind: "fixed", total: 10 }), [
      "correct",
      "correct",
      "correct",
    ]);
    expect(s.streak).toBe(3);
    expect(s.bestStreak).toBe(3);

    s = applyOutcome(s, "wrong");
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(3); // recorde preservado

    s = play(s, ["correct", "timeout"]);
    expect(s.streak).toBe(0); // timeout também zera
    expect(s.bestStreak).toBe(3); // streak de 1 não bate o recorde
  });
});

describe("rodada contínua — término", () => {
  it("não termina enquanto só há acertos", () => {
    const s = play(createTimedRound({ kind: "continuous" }), ["correct", "correct", "correct"]);
    expect(s.finished).toBe(false);
    expect(s.streak).toBe(3);
  });

  it("termina no primeiro erro", () => {
    const s = play(createTimedRound({ kind: "continuous" }), ["correct", "wrong"]);
    expect(s.finished).toBe(true);
    expect(s.bestStreak).toBe(1);
  });

  it("termina no primeiro timeout", () => {
    const s = play(createTimedRound({ kind: "continuous" }), ["correct", "correct", "timeout"]);
    expect(s.finished).toBe(true);
    expect(s.bestStreak).toBe(2);
  });
});

describe("applyOutcome em rodada terminada", () => {
  it("é no-op (guarda contra double-fire da UI)", () => {
    const done = play(createTimedRound({ kind: "continuous" }), ["correct", "wrong"]);
    expect(done.finished).toBe(true);
    expect(applyOutcome(done, "correct")).toEqual(done);
    expect(applyOutcome(done, "timeout")).toEqual(done);
  });
});