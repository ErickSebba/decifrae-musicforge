import { useEffect, useMemo, useState } from "react";
import {
  COMPLEXITY_MAX,
  COMPLEXITY_MIN,
  RATING_MAX,
  addSession,
  archiveExercise,
  unarchiveExercise,
  createExercise,
  deleteSession,
  getExercises,
  getSessions,
  updateExercise,
  type Exercise,
  type PracticeSession,
} from "../db/practice-diary";
import { ignoreDbError } from "../db/failure";
import { localDayString } from "../db/exercise-progress";
import { groupSessionsByExercise, suggestBpm, summarizeSessions } from "../engine/diary-stats";
import { SuggestionsPanel } from "./SuggestionsPanel";
import { Button, Icon } from "./ui";
import { useAppStore } from "../store/useAppStore";

/**
 * Diário de Prática (5a) — página própria do Módulo 5. Cadastro de exercícios do usuário
 * e registro de sessões reais no instrumento. UI sobre o CRUD do practice-diary (regras
 * de negócio em JS lá; aqui a UI filtra o caminho feliz e o try/catch é a rede de
 * segurança). Agregados por card = DERIVADOS das sessões na leitura (diary-stats), nunca
 * tabela paralela. `reload()` re-busca após cada mutação (fonte = banco, volume pequeno).
 */

const EMPTY_EXERCISE = { name: "", category: "", complexity: 3, targetBpm: "" };
type ExerciseDraft = typeof EMPTY_EXERCISE;

const EMPTY_SESSION = {
  exerciseId: "",
  practicedOn: "",
  bpm: "",
  durationMin: "",
  rating: null as number | null,
  note: "",
};
type SessionDraft = typeof EMPTY_SESSION;

/** String de input numérico → number|null (vazio vira NULL, nunca 0). */
function numOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function Stars({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="flex min-h-control items-center" role="group" aria-label="Autoavaliação">
      {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((star) => {
        const on = value != null && star <= value;
        return (
          <button
            key={star}
            type="button"
            aria-label={`${star} estrela${star > 1 ? "s" : ""}`}
            aria-pressed={on}
            onClick={() => onChange(star)}
            className={`grid size-10 place-items-center rounded-control hover:bg-well ${on ? "text-fg" : "text-edge"}`}
          >
            <Icon name="star" size={26} filled={on} />
          </button>
        );
      })}
      {value != null && (
        <Button look="bare" size="small" onClick={() => onChange(null)}>
          limpar
        </Button>
      )}
    </div>
  );
}

function fmtRating(rating: number | null): string {
  return rating == null ? "—" : `${rating}/${RATING_MAX}`;
}

export function PracticeDiaryPanel() {
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<PracticeSession[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Forms
  const [exerciseDraft, setExerciseDraft] = useState<ExerciseDraft | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [exerciseError, setExerciseError] = useState("");
  const [sessionDraft, setSessionDraft] = useState<SessionDraft>(EMPTY_SESSION);
  const [sessionError, setSessionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [filterExerciseId, setFilterExerciseId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // includeArchived sempre true no fetch — filtramos em JS conforme o toggle, pra um
  // fetch só alimentar tanto a lista quanto o resumo agregado.
  const reload = async () => {
    const [ex, se] = await Promise.all([getExercises(true), getSessions()]);
    setExercises(ex);
    setSessions(se);
  };

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getExercises(true), getSessions()]).then(([ex, se]) => {
      if (cancelled) return;
      setExercises(ex);
      setSessions(se);
      setLoaded(true);
    }).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const activeExercises = useMemo(() => exercises.filter((e) => !e.archived), [exercises]);
  const visibleExercises = showArchived ? exercises : activeExercises;

  // Pré-preenchimento vindo da sugestão (5b): assim que os exercícios carregam, se há um
  // id pendente e ele é um exercício ATIVO, pré-seleciona no form de sessão e limpa a
  // intenção (one-shot). Exercício inexistente/arquivado: só limpa (sem pré-seleção).
  const diaryPrefillExerciseId = useAppStore((s) => s.diaryPrefillExerciseId);
  const setDiaryPrefillExerciseId = useAppStore((s) => s.setDiaryPrefillExerciseId);
  useEffect(() => {
    if (!loaded || !diaryPrefillExerciseId) return;
    if (activeExercises.some((e) => e.id === diaryPrefillExerciseId)) {
      setSessionDraft((d) => ({ ...d, exerciseId: diaryPrefillExerciseId }));
    }
    setDiaryPrefillExerciseId(null);
  }, [loaded, diaryPrefillExerciseId, activeExercises, setDiaryPrefillExerciseId]);
  const sessionsByExercise = useMemo(() => groupSessionsByExercise(sessions), [sessions]);
  const exerciseName = useMemo(
    () => new Map(exercises.map((e) => [e.id, e.name])),
    [exercises]
  );

  const bpmHint = suggestBpm(
    sessionsByExercise.get(sessionDraft.exerciseId) ?? [],
    exercises.find((e) => e.id === sessionDraft.exerciseId)?.targetBpm ?? null
  );

  const visibleSessions = filterExerciseId
    ? sessions.filter((s) => s.exerciseId === filterExerciseId)
    : sessions;

  const openNewExercise = () => {
    setEditingId(null);
    setExerciseError("");
    setExerciseDraft({ ...EMPTY_EXERCISE });
  };

  const openEditExercise = (ex: Exercise) => {
    setEditingId(ex.id);
    setExerciseError("");
    setExerciseDraft({
      name: ex.name,
      category: ex.category,
      complexity: ex.complexity,
      targetBpm: ex.targetBpm == null ? "" : String(ex.targetBpm),
    });
  };

  const submitExercise = async () => {
    if (!exerciseDraft || saving) return;
    setSaving(true);
    setExerciseError("");
    try {
      const input = {
        name: exerciseDraft.name,
        category: exerciseDraft.category,
        complexity: exerciseDraft.complexity,
        targetBpm: numOrNull(exerciseDraft.targetBpm),
      };
      if (editingId) await updateExercise(editingId, input);
      else await createExercise(input);
      await reload();
      setExerciseDraft(null);
      setEditingId(null);
    } catch (err) {
      setExerciseError(err instanceof Error ? err.message : "Erro ao salvar exercício");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (id: string) => {
    try {
      await archiveExercise(id);
      await reload();
    } catch (error) {
      ignoreDbError(error); // id válido não lança erro de negócio; falha do banco já foi avisada
    }
  };

  const unarchive = async (id: string) => {
    try {
      await unarchiveExercise(id);
      await reload();
    } catch (error) {
      ignoreDbError(error);
    }
  };

  const submitSession = async () => {
    if (saving) return;
    setSaving(true);
    setSessionError("");
    try {
      await addSession({
        exerciseId: sessionDraft.exerciseId,
        practicedOn: sessionDraft.practicedOn || undefined,
        bpm: numOrNull(sessionDraft.bpm),
        durationMin: numOrNull(sessionDraft.durationMin),
        rating: sessionDraft.rating,
        note: sessionDraft.note,
      });
      await reload();
      setSessionDraft({ ...EMPTY_SESSION });
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : "Erro ao registrar sessão");
    } finally {
      setSaving(false);
    }
  };

  const removeSession = async (id: string) => {
    setConfirmDeleteId(null);
    try {
      await deleteSession(id);
      await reload();
    } catch (error) {
      ignoreDbError(error);
    }
  };

  if (!loaded) return null;

  const noExercises = exercises.length === 0;

  return (
    <div className="flex flex-col gap-8">
      <SuggestionsPanel />

      {/* ————— Exercícios ————— */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-semibold">Exercícios</h3>
          <div className="flex items-center gap-4">
            {exercises.some((e) => e.archived) && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                />
                Mostrar arquivados
              </label>
            )}
            <Button look={noExercises ? "solid" : "line"} onClick={openNewExercise}>
              Novo exercício
            </Button>
          </div>
        </div>

        {noExercises && !exerciseDraft && (
          <p className="text-fg-soft">
            Cadastre seu primeiro exercício para começar a registrar o que você pratica no baixo.
          </p>
        )}

        {/* Form inline de exercício (novo/edição) */}
        {exerciseDraft && (
          <div className="panel flex flex-col gap-4 px-5 py-5">
            <div className="flex flex-wrap gap-4">
              <label className="field-label min-w-56 flex-1">
                Nome
                <input
                  value={exerciseDraft.name}
                  onChange={(e) => setExerciseDraft({ ...exerciseDraft, name: e.target.value })}
                  className="field"
                />
              </label>
              <label className="field-label min-w-56 flex-1">
                Categoria
                <input
                  value={exerciseDraft.category}
                  onChange={(e) => setExerciseDraft({ ...exerciseDraft, category: e.target.value })}
                  placeholder="ex.: escalas, groove, leitura"
                  className="field"
                />
              </label>
              <label className="field-label">
                Complexidade ({COMPLEXITY_MIN}–{COMPLEXITY_MAX})
                <input
                  type="number"
                  min={COMPLEXITY_MIN}
                  max={COMPLEXITY_MAX}
                  value={exerciseDraft.complexity}
                  onChange={(e) =>
                    setExerciseDraft({ ...exerciseDraft, complexity: Number(e.target.value) })
                  }
                  className="field w-36"
                />
              </label>
              <label className="field-label">
                BPM-alvo (opcional)
                <input
                  type="number"
                  value={exerciseDraft.targetBpm}
                  onChange={(e) => setExerciseDraft({ ...exerciseDraft, targetBpm: e.target.value })}
                  className="field w-36"
                />
              </label>
            </div>
            {exerciseError && (
              <span className="font-bold text-bad" role="alert">
                {exerciseError}
              </span>
            )}
            <div className="flex gap-2">
              <Button look="solid" onClick={() => void submitExercise()} disabled={saving}>
                {editingId ? "Salvar" : "Cadastrar"}
              </Button>
              <Button
                look="bare"
                onClick={() => {
                  setExerciseDraft(null);
                  setEditingId(null);
                }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {/* Exercícios cadastrados: uma linha cada, o recorde em destaque. */}
        {visibleExercises.length > 0 && (
          <div className="flex flex-col">
            {visibleExercises.map((ex) => {
              const summary = summarizeSessions(sessionsByExercise.get(ex.id) ?? []);
              return (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-rule py-3"
                >
                  <div className="min-w-60 flex-1">
                    <span
                      className={`text-lg font-bold ${ex.archived ? "text-fg-soft" : ""}`}
                    >
                      {ex.name}
                    </span>
                    {ex.archived && (
                      <span className="ml-2 rounded-control border-2 border-edge px-1.5 text-xs text-fg-soft">
                        arquivado
                      </span>
                    )}
                    <span className="block text-sm text-fg-soft">
                      {ex.category || "sem categoria"}, complexidade {ex.complexity}/{COMPLEXITY_MAX}
                      {ex.targetBpm != null && `, alvo ${ex.targetBpm} BPM`}
                    </span>
                    <span className="block text-sm">
                      {summary.count === 0
                        ? "sem sessões registradas"
                        : `${summary.count} ${summary.count > 1 ? "sessões" : "sessão"}` +
                          (summary.maxBpm != null ? `, recorde ${summary.maxBpm} BPM` : "") +
                          (summary.avgRatingRecent != null
                            ? `, média recente ${summary.avgRatingRecent.toFixed(1)}/${RATING_MAX}`
                            : "") +
                          (summary.lastPracticedOn ? `, última ${summary.lastPracticedOn}` : "")}
                    </span>
                  </div>
                  {ex.archived ? (
                    <Button look="bare" onClick={() => void unarchive(ex.id)}>
                      Reativar
                    </Button>
                  ) : (
                    <div className="flex gap-1">
                      <Button look="bare" onClick={() => openEditExercise(ex)}>
                        Editar
                      </Button>
                      <Button look="bare" onClick={() => void archive(ex.id)}>
                        Arquivar
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ————— Registrar sessão ————— */}
      <section className="flex flex-col gap-3">
        <h3 className="text-xl font-semibold">Registrar sessão</h3>

        {activeExercises.length === 0 ? (
          <p className="text-fg-soft">
            {noExercises
              ? "Cadastre um exercício acima para poder registrar sessões."
              : "Todos os exercícios estão arquivados: reative ou cadastre um novo para registrar sessões."}
          </p>
        ) : (
          <div className="panel flex flex-col gap-4 px-5 py-5">
            <div className="flex flex-wrap gap-4">
              <label className="field-label min-w-64 flex-1">
                Exercício
                <select
                  value={sessionDraft.exerciseId}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, exerciseId: e.target.value })}
                  className="field"
                >
                  <option value="">— escolha —</option>
                  {activeExercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Data
                <input
                  type="date"
                  value={sessionDraft.practicedOn || localDayString(new Date())}
                  max={localDayString(new Date())}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, practicedOn: e.target.value })}
                  className="field"
                />
              </label>
              <label className="field-label">
                BPM (opcional)
                <input
                  type="number"
                  value={sessionDraft.bpm}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, bpm: e.target.value })}
                  className="field w-36"
                />
              </label>
              <label className="field-label">
                Duração (min, opcional)
                <input
                  type="number"
                  value={sessionDraft.durationMin}
                  onChange={(e) => setSessionDraft({ ...sessionDraft, durationMin: e.target.value })}
                  className="field w-44"
                />
              </label>
              <div className="field-label">
                Autoavaliação (opcional)
                <Stars
                  value={sessionDraft.rating}
                  onChange={(rating) => setSessionDraft({ ...sessionDraft, rating })}
                />
              </div>
            </div>
            {bpmHint && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Para hoje: <strong>{bpmHint.bpm} BPM</strong>. Na última vez foram {bpmHint.lastBpm} BPM
                  {bpmHint.lastRating === null
                    ? ", sem avaliação."
                    : `, com ${bpmHint.lastRating} de ${RATING_MAX} estrelas.`}
                </span>
                <Button
                  size="small"
                  onClick={() => setSessionDraft({ ...sessionDraft, bpm: String(bpmHint.bpm) })}
                >
                  Usar {bpmHint.bpm} BPM
                </Button>
              </p>
            )}
            <label className="field-label">
              Observação
              <textarea
                value={sessionDraft.note}
                onChange={(e) => setSessionDraft({ ...sessionDraft, note: e.target.value })}
                rows={2}
                placeholder="Como foi, o que travou, o que melhorou"
                className="field resize-y"
              />
            </label>
            {sessionError && (
              <span className="font-bold text-bad" role="alert">
                {sessionError}
              </span>
            )}
            <div>
              <Button
                look="solid"
                onClick={() => void submitSession()}
                disabled={saving || !sessionDraft.exerciseId}
              >
                Registrar
              </Button>
            </div>
          </div>
        )}

        {/* Listagem de sessões */}
        {sessions.length > 0 && (
          <div className="flex flex-col gap-3 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className="text-xl font-semibold">Sessões registradas</h4>
              <label className="flex items-center gap-2 text-sm text-fg-soft">
                Filtrar
                <select
                  value={filterExerciseId}
                  onChange={(e) => setFilterExerciseId(e.target.value)}
                  className="field"
                >
                  <option value="">todos</option>
                  {exercises.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="panel overflow-x-auto p-1">
              <table className="table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Exercício</th>
                    <th>BPM</th>
                    <th>Duração</th>
                    <th>Avaliação</th>
                    <th>Observação</th>
                    <th>
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleSessions.map((s) => (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap">{s.practicedOn}</td>
                      <td className="font-bold">{exerciseName.get(s.exerciseId) ?? s.exerciseId}</td>
                      <td>{s.bpm ?? "—"}</td>
                      <td>{s.durationMin == null ? "—" : `${s.durationMin} min`}</td>
                      <td>{fmtRating(s.rating)}</td>
                      <td className="max-w-36 truncate lg:max-w-72" title={s.note}>
                        {s.note || "—"}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {confirmDeleteId === s.id ? (
                          <span className="flex items-center justify-end gap-2">
                            <span className="font-bold text-bad">Excluir?</span>
                            <Button size="small" onClick={() => void removeSession(s.id)}>
                              Sim
                            </Button>
                            <Button
                              size="small"
                              look="solid"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Não
                            </Button>
                          </span>
                        ) : (
                          <Button look="bare" size="small" onClick={() => setConfirmDeleteId(s.id)}>
                            Excluir
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
