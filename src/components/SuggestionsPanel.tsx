import { useEffect, useMemo, useState } from "react";
import { parseEarExercise } from "../engine/ear-training";
import { CURATED_LEVELS } from "../engine/levels";
import {
  filterDismissed,
  resolveSuggestionTarget,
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
import { useAppStore } from "../store/useAppStore";
import { Button } from "./ui";

/**
 * Sugestão adaptativa (5b) — painel COMPARTILHADO (Diário + aba Exercícios do Progresso;
 * um componente, não duplica UI). UI pura sobre `suggestPractice` (engine já testada) e
 * os módulos de acesso. Roteamento do clique cai do `source` (app → Tab do Módulo 1 no
 * nível certo; diary → registrar sessão pré-preenchido) via `resolveSuggestionTarget` +
 * intenções one-shot na store. Dispensa em memória de sessão (store).
 */

const LIMIT = 5;

/** Nome legível: app → CURATED_LEVELS (órfão = id cru, igual 3.1); diary → label já é o nome. */
function resolveLabel(s: PracticeSuggestion): string {
  if (s.source === "app") {
    return (s.kind === "ear" ? parseEarExercise(s.id)?.label : CURATED_LEVELS.find((l) => l.id === s.id)?.name) ?? s.id;
  }
  return s.label;
}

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
  const setReadingTarget = useAppStore((s) => s.setReadingTarget);
  const setEarTarget = useAppStore((s) => s.setEarTarget);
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
    const target = resolveSuggestionTarget(s);
    if (target.type === "log-diary") {
      setDiaryPrefillExerciseId(target.exerciseId);
      setActiveModule("practice");
    } else if (target.type === "ear") {
      setEarTarget(target.exerciseId);
      setActiveModule("ear");
    } else {
      setReadingTarget({ mode: target.mode, levelId: target.levelId });
      setActiveModule("reading");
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
