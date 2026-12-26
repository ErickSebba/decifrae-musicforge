import { RECENT_SESSIONS } from "./practice-suggestion";

/**
 * Agregados DERIVADOS das sessões do diário (Módulo 5) — na leitura, nunca tabela
 * paralela (regra 3+5.0). Puro, sem I/O; tipos estruturais (as PracticeSession do db
 * encaixam por forma). Importa só de practice-suggestion (engine→engine).
 */

export interface SessionSummary {
  count: number;
  /** Maior BPM já registrado (ignora sessões sem BPM); null se nenhuma tem BPM. */
  maxBpm: number | null;
  /** Média das últimas RECENT_SESSIONS COM avaliação; null se nenhuma recente tem nota. */
  avgRatingRecent: number | null;
  /** Dia da prática mais recente ('YYYY-MM-DD'); null se vazio. */
  lastPracticedOn: string | null;
}

type SessionLike = {
  exerciseId: string;
  practicedOn: string;
  bpm: number | null;
  rating: number | null;
};

/**
 * Janela "recente" da média de avaliação = RECENT_SESSIONS, IMPORTADA do
 * practice-suggestion (fonte única da janela recente do M5 — nunca número solto;
 * mesma disciplina do STALE_CAP_DAYS na 3.1). Se um dia divergir, separar é decisão
 * explícita nos dois módulos.
 */
export function summarizeSessions(sessions: SessionLike[]): SessionSummary {
  if (sessions.length === 0) {
    return { count: 0, maxBpm: null, avgRatingRecent: null, lastPracticedOn: null };
  }

  const bpms = sessions.map((s) => s.bpm).filter((b): b is number => b != null);
  const maxBpm = bpms.length > 0 ? Math.max(...bpms) : null;

  // Ordena por dia (createdAt não faz parte do tipo mínimo; o dia basta pra "recente").
  const chronological = [...sessions].sort((a, b) => a.practicedOn.localeCompare(b.practicedOn));
  const recentRatings = chronological
    .slice(-RECENT_SESSIONS)
    .map((s) => s.rating)
    .filter((r): r is number => r != null);
  const avgRatingRecent =
    recentRatings.length > 0
      ? recentRatings.reduce((a, b) => a + b, 0) / recentRatings.length
      : null;

  const lastPracticedOn = chronological[chronological.length - 1].practicedOn;

  return { count: sessions.length, maxBpm, avgRatingRecent, lastPracticedOn };
}

const BPM_STEP = 4;
const GOOD_RATING = 4;
const LOW_RATING = 2;

export interface BpmHint {
  bpm: number;
  /** De onde veio: BPM e nota da última sessão. */
  lastBpm: number;
  lastRating: number | null;
}

/**
 * BPM para a próxima sessão: a última foi boa, sobe um pouco (até o alvo); foi ruim, desce; sem
 * nota ou no meio, mantém. `sessions` é de um exercício só, da mais recente para a mais antiga.
 */
export function suggestBpm(
  sessions: Pick<SessionLike, "bpm" | "rating">[],
  targetBpm: number | null
): BpmHint | null {
  const last = sessions.find((s) => s.bpm !== null);
  if (!last || last.bpm === null) return null;
  const { bpm: lastBpm, rating: lastRating } = last;
  const step = lastRating === null ? 0 : lastRating >= GOOD_RATING ? BPM_STEP : lastRating <= LOW_RATING ? -BPM_STEP : 0;
  // Quem já passou do alvo mantém o que toca: o alvo limita a subida, não puxa para baixo.
  const ceiling = targetBpm === null ? Infinity : Math.max(targetBpm, lastBpm);
  return { bpm: Math.max(1, Math.min(lastBpm + step, ceiling)), lastBpm, lastRating };
}

/** Agrupa sessões por exercício (pro resumo por card). */
export function groupSessionsByExercise<T extends { exerciseId: string }>(
  sessions: T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const session of sessions) {
    const list = map.get(session.exerciseId);
    if (list) list.push(session);
    else map.set(session.exerciseId, [session]);
  }
  return map;
}
