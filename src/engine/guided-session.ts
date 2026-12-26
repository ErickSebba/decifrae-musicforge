/** Sessão guiada (etapa 6e): 20 minutos em quatro blocos, montados pelo que falta estudar. Puro. */

import { CURATED_LEVELS, type ProgressRecord } from "./levels";
import { nextLevelIndex } from "./home-summary";
import { drillById } from "./theory-drill";
import { nextTopic, type TheoryNodeStatus } from "./theory-map";

export interface GuidedBlock {
  title: string;
  detail: string;
  /** Exercício do app a abrir; ausente = a página Músicas. */
  exercise?: { kind: string; id: string };
}

export interface GuidedSession {
  blocks: GuidedBlock[];
  /** Bloco atual; igual a blocks.length = sessão terminada. */
  index: number;
  /** Relógio em ms (Date.now). */
  startedAt: number;
  blockStartedAt: number;
  endedAt: number | null;
}

export const BLOCK_MINUTES = 5;

/** Exercício de aquecimento quando o próximo tópico do mapa não é treinado no braço. */
const WARM_UP = "escala-posicao";

export function planBlocks(
  status: ReadonlyMap<string, TheoryNodeStatus>,
  levels: ProgressRecord[],
  earExercise: string
): GuidedBlock[] {
  const topic = nextTopic(status);
  const drillId = topic?.exercises.find((e) => e.kind === "theory")?.id ?? WARM_UP;
  const levelIndex = nextLevelIndex(CURATED_LEVELS.map((l) => l.id), levels);
  const level = levelIndex === null ? null : CURATED_LEVELS[levelIndex];
  return [
    {
      title: "Braço",
      detail: drillById(drillId)!.label,
      exercise: { kind: "theory", id: drillId },
    },
    level
      ? { title: "Ritmo", detail: `Tap, ${level.name}`, exercise: { kind: "tap", id: level.id } }
      : {
          title: "Ritmo",
          detail: "Ditado rítmico",
          exercise: { kind: "dictation", id: CURATED_LEVELS[CURATED_LEVELS.length - 1].id },
        },
    { title: "Ouvido", detail: "Graus da escala", exercise: { kind: "ear", id: earExercise } },
    { title: "Música", detail: "Toque uma música sua com a base" },
  ];
}

export const startGuided = (blocks: GuidedBlock[], now: number): GuidedSession => ({
  blocks,
  index: 0,
  startedAt: now,
  blockStartedAt: now,
  endedAt: null,
});

export const endGuided = (session: GuidedSession, now: number): GuidedSession => ({
  ...session,
  index: session.blocks.length,
  endedAt: now,
});

export const nextBlock = (session: GuidedSession, now: number): GuidedSession =>
  session.index + 1 >= session.blocks.length
    ? endGuided(session, now)
    : { ...session, index: session.index + 1, blockStartedAt: now };

/** Segundos que faltam no bloco; 0 = tempo cumprido (o bloco não troca sozinho). */
export const secondsLeft = (session: GuidedSession, now: number): number =>
  Math.max(0, Math.ceil(BLOCK_MINUTES * 60 - (now - session.blockStartedAt) / 1000));

export const minutesDone = (session: GuidedSession, now: number): number =>
  Math.round(((session.endedAt ?? now) - session.startedAt) / 60_000);

export const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
