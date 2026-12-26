/** Regras do mapa de teoria: o estado que os exercícios dão a um tópico e o próximo a estudar. Puro. */

import { THEORY_MAP, type MapTopic } from "../data/theory-map";

export type TheoryNodeStatus = "nao_iniciado" | "estudando" | "praticado" | "dominado";
export const STATUS_ORDER: TheoryNodeStatus[] = ["nao_iniciado", "estudando", "praticado", "dominado"];

export const STATUS_LABELS: Record<TheoryNodeStatus, string> = {
  nao_iniciado: "Não iniciado",
  estudando: "Estudando",
  praticado: "Praticado",
  dominado: "Dominado",
};

export const MASTER_RATIO = 0.9;
export const MASTER_ATTEMPTS = 3;

interface ExerciseResult {
  kind: string;
  exerciseId: string;
  bestRatio: number;
  passed: boolean;
  attemptsCount: number;
}

/**
 * Estado que os resultados sustentam: tentou = estudando; passou em todos = praticado; em todos
 * 90% e três tentativas = dominado. Tópico sem exercício só muda à mão.
 */
export function earnedStatus(topic: MapTopic, results: readonly ExerciseResult[]): TheoryNodeStatus {
  const own = topic.exercises.map((e) => results.find((r) => r.kind === e.kind && r.exerciseId === e.id));
  if (!own.some(Boolean)) return "nao_iniciado";
  if (!own.every((r) => r?.passed)) return "estudando";
  return own.every((r) => r!.bestRatio >= MASTER_RATIO && r!.attemptsCount >= MASTER_ATTEMPTS)
    ? "dominado"
    : "praticado";
}

export const topicsWith = (kind: string, exerciseId: string) =>
  THEORY_MAP.filter((t) => t.exercises.some((e) => e.kind === kind && e.id === exerciseId));

const learned = (status: TheoryNodeStatus | undefined) => status === "praticado" || status === "dominado";

/** Próximo tópico: o primeiro ainda não praticado que tem os pré-requisitos prontos. */
export const nextTopic = (status: ReadonlyMap<string, TheoryNodeStatus>): MapTopic | null =>
  THEORY_MAP.find((t) => !learned(status.get(t.id)) && t.requires.every((id) => learned(status.get(id)))) ?? null;

export const missingRequirements = (topic: MapTopic, status: ReadonlyMap<string, TheoryNodeStatus>) =>
  topic.requires.filter((id) => !learned(status.get(id)));

export const topicById = (id: string) => THEORY_MAP.find((t) => t.id === id) ?? null;
