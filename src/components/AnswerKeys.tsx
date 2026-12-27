import { useState } from "react";
import { Icon, Segmented } from "./ui";

const ACCIDENTALS = [
  { id: "b", label: "♭" },
  { id: "", label: "♮" },
  { id: "#", label: "♯" },
];
const ANSWER_LETTERS = ["C", "D", "E", "F", "G", "A", "B"];

/** Teclas de resposta do Livre e do Cronometrado. Depois de responder, a certa sempre acende. */
export function AnswerKeys({
  answered,
  correct,
  picked = null,
  accidentals = false,
  onAnswer,
}: {
  answered: boolean;
  correct: string;
  /** Nome escolhido, para marcar o erro. */
  picked?: string | null;
  /** Mostra ♭ ♮ ♯: escolhe-se o acidente e depois a letra, que responde. */
  accidentals?: boolean;
  onAnswer: (name: string) => void;
}) {
  const [chosen, setAccidental] = useState("");
  // Sem o controle na tela, um acidente escolhido antes não pode valer.
  const accidental = accidentals ? chosen : "";
  return (
    <>
      {accidentals && (
        <Segmented
          label="Acidente"
          className="seg-glyph"
          options={ACCIDENTALS}
          value={answered ? correct.slice(1) : accidental}
          onChange={setAccidental}
          disabled={answered}
        />
      )}
      <div className="flex min-w-80 flex-1 gap-2" role="group" aria-label="Nome da nota">
        {ANSWER_LETTERS.map((letter) => {
          const right = answered && letter === correct[0];
          const wrong = answered && !right && letter === picked?.[0];
          return (
            <button
              key={letter}
              type="button"
              onClick={() => {
                setAccidental("");
                onAnswer(letter + accidental);
              }}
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
    </>
  );
}
