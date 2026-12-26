import { describe, expect, it } from "vitest";
import { THEORY_MAP } from "../data/theory-map";
import { exerciseInfo } from "./exercise-catalog";
import { CURATED_LEVELS } from "./levels";
import {
  clock,
  minutesDone,
  nextBlock,
  planBlocks,
  secondsLeft,
  startGuided,
} from "./guided-session";
import { GUIDED_NAME, suggestPractice } from "./practice-suggestion";
import type { TheoryNodeStatus } from "./theory-map";

const MIN = 60_000;
const EAR = "degrees:triade";
const passed = (levelId: string) => ({ levelId, bestRatio: 1, passed: true, attemptsCount: 1, lastAttemptedAt: "" });

describe("planBlocks", () => {
  it("começo do estudo: primeiro tópico do mapa, primeiro nível do Tap, ouvido e música", () => {
    const blocks = planBlocks(new Map(), [], EAR);
    expect(blocks.map((b) => b.title)).toEqual(["Braço", "Ritmo", "Ouvido", "Música"]);
    expect(blocks[0].exercise).toEqual({ kind: "theory", id: "notas-braco" });
    expect(blocks[1].exercise).toEqual({ kind: "tap", id: CURATED_LEVELS[0].id });
    expect(blocks[3].exercise).toBeUndefined();
  });

  it("próximo tópico só de ritmo, ou mapa completo: aquece com escala em posição", () => {
    const next = new Map<string, TheoryNodeStatus>([["notas-braco", "praticado"]]); // o próximo é figuras
    const all = new Map<string, TheoryNodeStatus>(THEORY_MAP.map((t) => [t.id, "dominado"]));
    for (const status of [next, all]) {
      expect(planBlocks(status, [], EAR)[0].exercise?.id).toBe("escala-posicao");
    }
  });

  it("todos os níveis passados: o ritmo vira ditado; todo exercício existe", () => {
    const blocks = planBlocks(new Map(), CURATED_LEVELS.map((l) => passed(l.id)), EAR);
    expect(blocks[1].exercise?.kind).toBe("dictation");
    for (const { exercise } of blocks) {
      if (exercise) expect(exerciseInfo(exercise.kind, exercise.id), exercise.id).not.toBeNull();
    }
  });
});

describe("andamento da sessão", () => {
  it("conta o tempo do bloco, para em zero e não troca sozinha", () => {
    const session = startGuided(planBlocks(new Map(), [], EAR), 0);
    expect(clock(secondsLeft(session, 0))).toBe("5:00");
    expect(clock(secondsLeft(session, 95_000))).toBe("3:25");
    expect(secondsLeft(session, 9 * MIN)).toBe(0);
    expect(session.index).toBe(0);
  });

  it("depois do último bloco termina, e o tempo para de correr", () => {
    let session = startGuided(planBlocks(new Map(), [], EAR), 0);
    for (let i = 1; i <= 4; i++) session = nextBlock(session, i * 6 * MIN);
    expect(session.index).toBe(4);
    expect(minutesDone(session, 90 * MIN)).toBe(24);
  });
});

it("a sessão guiada registrada no Diário não vira sugestão", () => {
  const exercise = (id: string, name: string) => ({ id, name, archived: false, targetBpm: null });
  const list = suggestPractice(
    { appProgress: [], exercises: [exercise("a", GUIDED_NAME), exercise("b", "Slap")], sessions: [] },
    new Date()
  );
  expect(list.map((s) => s.id)).toEqual(["b"]);
});
