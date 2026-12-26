import { describe, expect, it } from "vitest";
import { THEORY_MAP } from "../data/theory-map";
import { exerciseInfo } from "./exercise-catalog";
import { drills } from "./theory-drill";
import { earnedStatus, missingRequirements, nextTopic, topicById, type TheoryNodeStatus } from "./theory-map";

const result = (kind: string, exerciseId: string, bestRatio: number, attemptsCount = 1) => ({
  kind,
  exerciseId,
  bestRatio,
  passed: bestRatio >= 0.8,
  attemptsCount,
});

describe("mapa de teoria: dados", () => {
  it("ids únicos e pré-requisitos sempre antes na lista", () => {
    const seen = new Set<string>();
    for (const topic of THEORY_MAP) {
      expect(seen.has(topic.id), topic.id).toBe(false);
      for (const id of topic.requires) expect(seen.has(id), `${topic.id} pede ${id}`).toBe(true);
      seen.add(topic.id);
    }
  });

  it("todo tópico tem texto, e todo exercício citado existe", () => {
    for (const topic of THEORY_MAP) {
      expect(!!topic.lesson || !!topic.scales?.length, topic.id).toBe(true);
      for (const { kind, id } of topic.exercises) expect(exerciseInfo(kind, id), `${kind}:${id}`).not.toBeNull();
    }
  });

  it("cada exercício no braço tem um tópico de mesmo id", () => {
    for (const { id } of drills) {
      expect(topicById(id)?.exercises, id).toContainEqual({ kind: "theory", id });
    }
  });
});

describe("earnedStatus", () => {
  const topic = topicById("intervalos")!; // um exercício no braço e um de ouvido

  it("sem tentativa, nada; tentou, estudando", () => {
    expect(earnedStatus(topic, [])).toBe("nao_iniciado");
    expect(earnedStatus(topic, [result("theory", "intervalos", 0.3)])).toBe("estudando");
  });

  it("só vira praticado quando passa em todos", () => {
    const drill = result("theory", "intervalos", 1, 5);
    expect(earnedStatus(topic, [drill])).toBe("estudando");
    expect(earnedStatus(topic, [drill, result("ear", "intervals:basico", 0.8)])).toBe("praticado");
  });

  it("dominado pede 90% e três tentativas em cada um", () => {
    const drill = result("theory", "intervalos", 0.9, 3);
    expect(earnedStatus(topic, [drill, result("ear", "intervals:basico", 0.95, 2)])).toBe("praticado");
    expect(earnedStatus(topic, [drill, result("ear", "intervals:basico", 0.95, 3)])).toBe("dominado");
  });

  it("tópico sem exercício nunca muda sozinho", () => {
    expect(earnedStatus(topicById("sincope")!, [result("theory", "sincope", 1, 9)])).toBe("nao_iniciado");
  });
});

describe("próximo tópico", () => {
  it("começa pelo primeiro e pula o que falta pré-requisito", () => {
    expect(nextTopic(new Map())?.id).toBe("notas-braco");
    const status = new Map<string, TheoryNodeStatus>([
      ["notas-braco", "praticado"],
      ["figuras-basicas", "dominado"],
      ["tonica-oitava", "praticado"],
      ["intervalos", "estudando"],
    ]);
    expect(nextTopic(status)?.id).toBe("intervalos");
    expect(missingRequirements(topicById("triades")!, status)).toEqual(["intervalos"]);
  });

  it("tudo praticado: null", () => {
    expect(nextTopic(new Map(THEORY_MAP.map((t) => [t.id, "praticado"])))).toBeNull();
  });
});
