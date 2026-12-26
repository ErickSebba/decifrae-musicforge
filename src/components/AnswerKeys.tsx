import { Icon } from "./ui";

const ANSWER_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];

/** Teclas de resposta do Livre e do Cronometrado. Depois de responder, a certa sempre acende. */
export function AnswerKeys({
  answered,
  correct,
  picked = null,
  onAnswer,
}: {
  answered: boolean;
  correct: string;
  /** Letra escolhida, para marcar o erro (o Cronometrado não marca). */
  picked?: string | null;
  onAnswer: (letter: string) => void;
}) {
  return (
    <div className="flex min-w-80 flex-1 gap-2" role="group" aria-label="Nome da nota">
      {ANSWER_LETTERS.map((letter) => {
        const right = answered && letter === correct;
        const wrong = answered && !right && letter === picked;
        return (
          <button
            key={letter}
            type="button"
            onClick={() => onAnswer(letter)}
            disabled={answered}
            className={`answer ${right ? "answer-right" : wrong ? "answer-wrong" : ""}`}
          >
            <span className="flex flex-col items-center gap-1">
              {letter}
              {right && <Icon name="check" size={18} />}
              {wrong && <Icon name="close" size={18} />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
