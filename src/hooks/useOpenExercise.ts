import { useAppStore } from "../store/useAppStore";
import { resolveSuggestionTarget } from "../engine/practice-suggestion";

/** Abre um exercício do app no lugar certo. */
export function useOpenExercise() {
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const setReadingTarget = useAppStore((s) => s.setReadingTarget);
  const setEarTarget = useAppStore((s) => s.setEarTarget);

  const setTheoryTarget = useAppStore((s) => s.setTheoryTarget);

  return (kind: string, id: string) => {
    const target = resolveSuggestionTarget({ source: "app", kind, id });
    if (target.type === "ear") {
      setEarTarget(target.exerciseId);
      setActiveModule("ear");
    } else if (target.type === "theory") {
      setTheoryTarget({ drill: target.exerciseId });
      setActiveModule("theory");
    } else if (target.type === "reading") {
      setReadingTarget({ mode: target.mode, levelId: target.levelId });
      setActiveModule("reading");
    }
  };
}
