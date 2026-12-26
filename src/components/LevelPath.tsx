import { Dot, Icon } from "./ui";

export interface LevelStep {
  id: string;
  name: string;
  /** Ausente quando a lista não tem travas. */
  locked?: boolean;
  /** Melhor resultado, só quando o nível já foi passado. */
  bestPercent?: number | null;
}

/** Trilha de níveis: a ordem importa, então eles ficam em fila sobre uma corda. */
export function LevelPath({
  steps,
  activeIndex,
  onSelect,
}: {
  steps: LevelStep[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="path" role="group" aria-label="Níveis">
      {steps.map((step, i) => {
        const passed = step.bestPercent != null;
        // Sem travas (Ditado) o nível é só um item da lista: o número entra no nome.
        const name =
          step.locked === undefined
            ? `${i + 1}. ${step.name}`
            : `${step.name}${step.locked ? " (bloqueado)" : ""}`;
        return (
          <button
            key={step.id}
            type="button"
            disabled={step.locked}
            aria-pressed={i === activeIndex}
            aria-label={name}
            onClick={(e) => {
              e.currentTarget.blur(); // Tap e Ditado escutam ESPAÇO
              onSelect(i);
            }}
          >
            <span className="path-mark">
              {step.locked ? (
                <Icon name="lock" size={16} />
              ) : (
                <Dot state={passed ? "full" : "empty"} />
              )}
            </span>
            <span className="path-name">
              {i + 1}. {step.name}
              {passed && <span className="font-semibold"> {step.bestPercent}%</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
