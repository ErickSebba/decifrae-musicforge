import { useEffect, useMemo, useState } from "react";
import { exerciseLabel } from "../engine/exercise-catalog";
import {
  filterDismissed,
  suggestPractice,
  suggestionKey,
  type PracticeSuggestion,
} from "../engine/practice-suggestion";
import {
  getExerciseProgress,
  type ExerciseProgressRecord,
} from "../db/exercise-progress";
import { getExercises, getSessions, type Exercise, type PracticeSession } from "../db/practice-diary";
import { ignoreDbError } from "../db/failure";
import { useOpenExercise } from "../hooks/useOpenExercise";
import { useAppStore } from "../store/useAppStore";
import { Button } from "./ui";

/**
 * Sugestão adaptativa (5b) — painel COMPARTILHADO (Diário + aba Exercícios do Progresso;
 * um componente, não duplica UI). UI pura sobre `suggestPractice` (engine já testada) e
 * os módulos de acesso. O clique abre o exercício do app (useOpenExercise) ou o registro
 * de sessão já preenchido. Dispensa em memória de sessão (store).
 */

const LIMIT = 5;

/** Nome legível: app → catálogo (órfão = id cru); diary → label já é o nome. */
const resolveLabel = (s: PracticeSuggestion) =>
  s.source === "app" ? exerciseLabel(s.kind ?? "tap", s.id) : s.label;

export function SuggestionsPanel({
  limit = LIMIT,
  hideKey,
}: {
  limit?: number;
  /** Sugestão já mostrada em outro lugar da tela (chave `source:id`). */
  hideKey?: string;
}) {
  const [progress, setProgress] = useState<ExerciseProgressRecord[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<PracticeSession[]>([]);
  const [loaded, setLoaded] = useState(false);

  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const openExercise = useOpenExercise();
  const setDiaryPrefillExerciseId = useAppStore((s) => s.setDiaryPrefillExerciseId);
  const dismissedSuggestions = useAppStore((s) => s.dismissedSuggestions);
  const dismissSuggestion = useAppStore((s) => s.dismissSuggestion);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getExerciseProgress(), getExercises(true), getSessions()]).then(
      ([progressResult, exercisesResult, sessionsResult]) => {
        if (cancelled) return;
        setProgress(progressResult);
        setExercises(exercisesResult);
        setSessions(sessionsResult);
        setLoaded(true);
      }
    ).catch(ignoreDbError);
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestions = useMemo(() => {
    const input = {
      appProgress: progress, // ExerciseProgressRecord encaixa em AppExerciseInput por forma
      exercises, // Exercise → DiaryExerciseInput
      sessions, // PracticeSession → DiarySessionInput
    };
    // Corta só DEPOIS de tirar as dispensadas, senão elas escondem as seguintes.
    const ranked = suggestPractice(input, new Date());
    return filterDismissed(ranked, dismissedSuggestions)
      .filter((s) => suggestionKey(s) !== hideKey)
      .slice(0, limit);
  }, [progress, exercises, sessions, dismissedSuggestions, hideKey, limit]);

  if (!loaded) return null;

  const act = (s: PracticeSuggestion) => {
    if (s.source === "app") openExercise(s.kind ?? "tap", s.id);
    else {
      setDiaryPrefillExerciseId(s.id);
      setActiveModule("practice");
    }
  };

  return (
    <section className="flex flex-col gap-2" aria-label="Sugestões de prática">
      <h3 className="text-xl font-semibold">Sugestão de prática</h3>

      {suggestions.length === 0 ? (
        <p className="text-fg-soft">
          Nada a sugerir agora. Cadastre ou pratique exercícios e volte aqui.
        </p>
      ) : (
        <ul>
          {suggestions.map((s, i) => (
            <li
              key={suggestionKey(s)}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule py-2.5"
            >
              <div className="min-w-60 flex-1">
                <span className="text-lg font-bold">{resolveLabel(s)}</span>
                <span className="block text-sm text-fg-soft">
                  {s.source === "app" ? "No app" : "No baixo"}
                  {s.reasons.length > 0 && `: ${s.reasons.join("; ")}`}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button look={i === 0 ? "solid" : "line"} onClick={() => act(s)}>
                  {s.source === "app" ? "Praticar" : "Registrar sessão"}
                </Button>
                <Button
                  look="bare"
                  aria-label={`Dispensar ${resolveLabel(s)}`}
                  onClick={() => dismissSuggestion(suggestionKey(s))}
                >
                  Dispensar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
