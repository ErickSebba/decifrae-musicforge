/**
 * Números do Início, derivados do que já é guardado. Puro: `today` injetado e nenhum import
 * de src/db. Nada é estimado: sem registro, o número é zero.
 */

import { deriveUnlockedLevels, type ProgressRecord } from "./levels";
import { mergePracticeDayCounts } from "./progress-stats";

/** Próximo nível a estudar: o primeiro liberado e ainda não passado; null = todos passados. */
export function nextLevelIndex(levelOrder: string[], progress: ProgressRecord[]): number | null {
  const open = deriveUnlockedLevels(levelOrder, progress);
  const passed = new Set(progress.filter((p) => p.passed).map((p) => p.levelId));
  const index = levelOrder.findIndex((id) => open.has(id) && !passed.has(id));
  return index === -1 ? null : index;
}

export interface WeekDay {
  date: Date;
  count: number;
}

export interface WeekSummary {
  /** Os últimos 7 dias, do mais antigo até hoje. */
  days: WeekDay[];
  activeDays: number;
  /** Minutos anotados no Diário nesses dias; exercício do app não mede tempo. */
  minutes: number;
  /** Tentativas nos exercícios do app nesses dias, sem as sessões do Diário. */
  attempts: number;
}

export function summarizeWeek(
  appDays: { day: string; count: number }[],
  sessions: { practicedOn: string; durationMin: number | null }[],
  today: Date,
  dayKey: (date: Date) => string
): WeekSummary {
  const dayCounts = mergePracticeDayCounts(appDays, sessions);
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i);
    return { date, count: dayCounts.get(dayKey(date)) ?? 0 };
  });
  const keys = new Set(days.map((d) => dayKey(d.date)));
  return {
    days,
    activeDays: days.filter((d) => d.count > 0).length,
    minutes: sessions.reduce(
      (sum, s) => sum + (keys.has(s.practicedOn) ? (s.durationMin ?? 0) : 0),
      0
    ),
    attempts: appDays.reduce((sum, d) => sum + (keys.has(d.day) ? d.count : 0), 0),
  };
}

/** 84 → "1h 24min"; 60 → "1h"; 0 → "0min". */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes}min`;
  return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}min`;
}
