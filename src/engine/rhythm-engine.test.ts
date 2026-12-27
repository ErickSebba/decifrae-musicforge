import { describe, it, expect } from "vitest";
import {
  countTaps,
  describeTaps,
  dictationSchedule,
  expectedTapTimes,
  judgeTap,
  metronomeClickTimes,
  patternDurationMs,
  patternToTex,
  splitBeats,
  splitIntoBars,
  texBeat,
  type RhythmPattern,
  type TapResult,
} from "./rhythm-engine";

const FOUR_QUARTERS: RhythmPattern = {
  tempo: 60, // 1000 ms/batida
  events: [{ beats: 1 }, { beats: 1 }, { beats: 1 }, { beats: 1 }],
};

describe("patternToTex — clave", () => {
  it("clef G emite \\clef G2 com pitch 8ª acima (c4), mantendo \\tempo e \\ts", () => {
    const tex = patternToTex(FOUR_QUARTERS, { timeSignature: { count: 4, unit: 4 }, clef: "G" });
    expect(tex).toContain("\\clef G2");
    expect(tex).toContain("c4"); // escrita sobe 8ª em sol (convenção de guitarra)
    expect(tex).not.toContain("c3");
    expect(tex).toContain("\\tempo 60");
    expect(tex).toContain("\\ts 4 4");
  });

  it("sem clef o default segue fá com pitch c3", () => {
    const tex = patternToTex(FOUR_QUARTERS);
    expect(tex).toContain("\\clef F4");
    expect(tex).toContain("c3");
  });

  it("pitch explícito tem precedência sobre a convenção da clave", () => {
    expect(patternToTex(FOUR_QUARTERS, { clef: "G", pitch: "e3" })).toContain("e3");
  });
});

describe("dictationSchedule", () => {
  it("lead-in gera N pulsos antes do zero do padrão e desloca notas e grade", () => {
    const s = dictationSchedule(FOUR_QUARTERS, 4); // 60 BPM → 1000 ms/batida
    // 4 pulsos de lead-in + 4 da grade do padrão, deslocados 4000 ms.
    expect(s.pulseTimesMs).toEqual([0, 1000, 2000, 3000, 4000, 5000, 6000, 7000]);
    expect(s.noteTimesMs).toEqual([4000, 5000, 6000, 7000]);
    expect(s.totalMs).toBe(8000);
  });

  it("pausas não geram nota (mas o pulso de fundo continua)", () => {
    const withRest: RhythmPattern = {
      tempo: 60,
      events: [{ beats: 1 }, { beats: 1, rest: true }, { beats: 1 }],
    };
    const s = dictationSchedule(withRest, 3);
    expect(s.noteTimesMs).toEqual([3000, 5000]); // 2ª batida do padrão é pausa
    expect(s.pulseTimesMs).toHaveLength(3 + 3); // lead-in + grade
  });

  it("leadInBeats = 0 degenera pros tempos originais do padrão", () => {
    const s = dictationSchedule(FOUR_QUARTERS, 0);
    expect(s.noteTimesMs).toEqual(expectedTapTimes(FOUR_QUARTERS));
    expect(s.pulseTimesMs).toEqual(metronomeClickTimes(FOUR_QUARTERS));
    expect(s.totalMs).toBe(patternDurationMs(FOUR_QUARTERS));
  });
});

describe("expectedTapTimes", () => {
  it("60 BPM, 4 semínimas → [0, 1000, 2000, 3000]", () => {
    expect(expectedTapTimes(FOUR_QUARTERS)).toEqual([0, 1000, 2000, 3000]);
  });

  it("pausa ocupa tempo mas não gera alvo", () => {
    const withRest: RhythmPattern = {
      tempo: 60,
      events: [{ beats: 1 }, { beats: 1, rest: true }, { beats: 1 }],
    };
    expect(expectedTapTimes(withRest)).toEqual([0, 2000]);
  });
});

describe("metronomeClickTimes", () => {
  it("um clique por batida", () => {
    expect(metronomeClickTimes(FOUR_QUARTERS)).toEqual([0, 1000, 2000, 3000]);
  });
});

describe("patternDurationMs", () => {
  it("soma das durações × ms por batida", () => {
    expect(patternDurationMs(FOUR_QUARTERS)).toBe(4000);
  });
});

describe("judgeTap — um único toque por nota", () => {
  const targets = [0, 1000, 2000];
  const play = (taps: number[], notes = targets) => {
    const judged = new Map<number, TapResult>();
    for (const t of taps) {
      const { result, index } = judgeTap(t, notes, judged);
      judged.set(index, result);
    }
    return countTaps(judged);
  };

  it("margens de 50 e 120 ms, incluídas, para os dois lados", () => {
    expect([950, 1050, 880, 1120, 879, 1121].map((t) => judgeTap(t, targets).result)).toEqual([
      "perfect", "perfect", "good", "good", "miss", "miss",
    ]);
  });
  it("a vez muda no meio do caminho, e o empate é da nota seguinte", () => {
    expect([-80, 499, 500, 1499, 5000].map((t) => judgeTap(t, targets).index)).toEqual([0, 0, 1, 1, 2]);
  });
  it("o segundo toque anula a nota, tenha vindo antes ou depois do certo", () => {
    expect(play([0, 200, 1000, 2000])).toEqual({ perfect: 2, good: 0, miss: 0, extra: 1 });
    expect(play([0, 700, 1000, 2000])).toEqual({ perfect: 2, good: 0, miss: 0, extra: 1 });
  });
  it("bater sem parar não acerta nada", () => {
    const hammer = Array.from({ length: 30 }, (_, i) => i * 100);
    expect(play(hammer)).toEqual({ perfect: 0, good: 0, miss: 0, extra: 3 });
  });
  it("semicolcheias a 50 BPM: tocar certo dá tudo certo; o dobro, nada", () => {
    const notes = Array.from({ length: 16 }, (_, i) => i * 300);
    expect(play(notes.map((t) => t + 60), notes).good).toBe(16);
    expect(play(notes.flatMap((t) => [t, t + 140]), notes).extra).toBe(16);
  });
  it("o resumo põe cada nota em um grupo só", () => {
    expect(describeTaps(play([0, 200, 1300]), 3)).toBe(
      "0 de 3 notas (0 perfeitas, 0 boas). Perdidas: 1 fora de hora, 1 com toque a mais, 1 sem toque."
    );
  });
});

describe("patternToTex", () => {
  it("contém o tempo, a clave de fá e uma nota por evento", () => {
    const tex = patternToTex(FOUR_QUARTERS);
    expect(tex).toContain("\\tempo 60");
    expect(tex).toContain("\\clef F4");
    expect(tex.match(/c3/g)).toHaveLength(4);
  });

  it("renderiza pausa como 'r'", () => {
    const tex = patternToTex({ tempo: 60, events: [{ beats: 1, rest: true }] });
    expect(tex).toContain(":4 r");
  });
});
describe("ligadura, 6/8 e tercina (etapa 8)", () => {
  const T = 1 / 3;
  const tied: RhythmPattern = { tempo: 60, events: [{ beats: 1 }, { beats: 1, tie: true }, { beats: 2 }] };

  it("a nota ligada não pede toque e soma na anterior", () => {
    expect(expectedTapTimes(tied)).toEqual([0, 2000]);
    expect(dictationSchedule(tied, 4).noteDurationsMs).toEqual([2000, 2000]);
    expect(patternToTex(tied)).toContain(":4 c3 :4 c3{t} :2 c3");
  });

  it("6/8: um clique por colcheia", () => {
    const six = { tempo: 60, events: [{ beats: 1.5 }, { beats: 1.5 }], timeSignature: { count: 6, unit: 8 } };
    expect(metronomeClickTimes(six)).toEqual([0, 500, 1000, 1500, 2000, 2500]);
    expect(dictationSchedule(six, 6).noteTimesMs).toEqual([3000, 4500]);
  });

  it("doze tercinas fecham o compasso sem sobra", () => {
    const events = Array.from({ length: 24 }, () => ({ beats: T }));
    expect(splitIntoBars(events, { count: 4, unit: 4 }).map((b) => b.length)).toEqual([12, 12]);
    expect(patternDurationMs({ tempo: 60, events })).toBe(8000);
    expect(expectedTapTimes({ tempo: 60, events })[21]).toBe(7000);
  });

  it("figuras: pontuada, tercina e o que não tem figura", () => {
    expect(texBeat(0.75, "c3")).toBe(":8 c3 {d}");
    expect(texBeat(T, "r", ['txt "G"'])).toBe(':8 r {tu 3 txt "G"}');
    expect(() => texBeat(2.5, "c3")).toThrow();
    expect(splitBeats(2.5)).toEqual([2, 0.5]);
    expect(splitBeats(5 * T)).toEqual([1.5, 1 / 6]);
  });
});
