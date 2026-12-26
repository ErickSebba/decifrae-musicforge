/** Nome, nota mínima e ordem de cada exercício do app, a partir do que o banco guarda. Puro. */

import { EAR_PASS, parseEarExercise } from "./ear-training";
import { drillById, DRILL_PASS } from "./theory-drill";
import { CURATED_LEVELS } from "./levels";
import { DIFFICULTY_LABELS, timeLimitForDifficulty, TIMED_PASS, type Difficulty } from "./reading-engine";

export interface ExerciseInfo {
  label: string;
  passThreshold: number;
  /** Posição na lista: Tap, Cronometrado, Ditado e depois o resto. */
  order: number;
}

/** null = o exercício não existe mais no app; quem chama mostra o id. */
export function exerciseInfo(kind: string, id: string): ExerciseInfo | null {
  if (kind === "tap" || kind === "dictation") {
    const index = CURATED_LEVELS.findIndex((l) => l.id === id);
    if (index < 0) return null;
    const { name, passThreshold } = CURATED_LEVELS[index];
    return kind === "tap"
      ? { label: name, passThreshold, order: index }
      : { label: `Ditado: ${name}`, passThreshold, order: 200 + index };
  }
  if (kind === "timed" && Object.keys(DIFFICULTY_LABELS).includes(id)) {
    const difficulty = id as Difficulty;
    const seconds = timeLimitForDifficulty(difficulty);
    return {
      label: `Cronometrado: ${DIFFICULTY_LABELS[difficulty].toLowerCase()}, ${seconds} s`,
      passThreshold: TIMED_PASS,
      order: 100 - seconds,
    };
  }
  if (kind === "ear") {
    const ear = parseEarExercise(id);
    return ear && { label: ear.label, passThreshold: EAR_PASS, order: 300 };
  }
  const drill = kind === "theory" ? drillById(id) : null;
  return drill && { label: `No braço: ${drill.label}`, passThreshold: DRILL_PASS, order: 400 };
}

export const exerciseLabel = (kind: string, id: string) => exerciseInfo(kind, id)?.label ?? id;
