import { useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import {
  degreeMarks,
  degreeOf,
  describeItem,
  itemLabel,
  type EarQuestion,
} from "../engine/ear-training";
import type { FretPosition } from "../engine/theory-tex";
import { Fretboard } from "./Fretboard";
import { Icon } from "./ui";

/** Pergunta e respostas de cada modo; use uma `key` por pergunta. `answered` = o que o usuário respondeu; null = ainda não. */
export function EarQuestionView({
  question,
  items,
  answered,
  onAnswer,
  onOtherNote,
}: {
  question: EarQuestion;
  items: readonly string[];
  answered: string | null;
  onAnswer: (item: string) => void;
  /** Clique no braço que não responde: nota fora do conjunto, ou pergunta já respondida. */
  onOtherNote: (note: string) => void;
}) {
  const done = answered !== null;
  /** Onde o usuário respondeu no braço. */
  const [picked, setPicked] = useState<FretPosition | null>(null);

  if (question.mode === "degrees") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-fg-soft">
          Tônica: <strong className="text-fg">{question.tonic}</strong>. Clique na nota em qualquer oitava.
        </p>
        <div className="mx-auto w-full max-w-4xl">
          <Fretboard
            tuning={BASS_4_STRING}
            marks={degreeMarks(question.tonic, items, done ? question.item : "1")}
            current={picked}
            sound={false}
            onNotePlayed={(note, position) => {
              const item = done ? null : degreeOf(question.tonic, note, items);
              if (item) {
                setPicked(position);
                onAnswer(item);
              }
              else onOtherNote(note);
            }}
          />
        </div>
      </div>
    );
  }

  const options =
    question.mode === "intervals"
      ? items.map((item) => ({ item, label: itemLabel("intervals", item) }))
      : question.options.map((c) => ({ item: c.item, label: c.symbol }));

  return (
    <div className="flex flex-col gap-4">
      {question.mode === "progressions" && (
        <>
          <p className="text-fg-soft">
            {question.passage.song}
            {question.passage.section && `, ${question.passage.section}`}
          </p>
          <ol className="grid grid-cols-4 gap-3" aria-label="Acordes do trecho">
            {question.passage.chords.map((c, i) => {
              const hidden = i === question.gap;
              return (
                <li
                  key={i}
                  className={`panel grid min-h-20 place-items-center px-2 text-2xl font-semibold ${hidden ? "border-2 border-lilac text-lilac" : ""}`}
                >
                  {hidden && !done ? <span aria-label="acorde escondido">?</span> : c.symbol}
                </li>
              );
            })}
          </ol>
        </>
      )}
      <div
        className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2"
        role="group"
        aria-label="Respostas"
      >
        {options.map(({ item, label }) => {
          const right = done && item === question.item;
          const wrong = done && !right && item === answered;
          return (
            <button
              key={item}
              type="button"
              disabled={done}
              onClick={() => onAnswer(item)}
              className={`answer answer-text ${right ? "answer-right" : wrong ? "answer-wrong" : ""}`}
            >
              <span className="flex items-center justify-center gap-1.5">
                {label}
                {right && <Icon name="check" size={18} />}
                {wrong && <Icon name="close" size={18} />}
              </span>
            </button>
          );
        })}
      </div>
      {question.mode === "intervals" && done && (
        <p className="text-fg-soft">
          As duas notas {question.direction === "up" ? "subiram" : "desceram"} {question.item === "6" ? "um" : "uma"} {describeItem(question, question.item)}.
        </p>
      )}
    </div>
  );
}
