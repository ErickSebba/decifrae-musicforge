import { useEffect, useRef, useState } from "react";
import { BASS_4_STRING } from "../config/instrument";
import { ROUND_LABELS, THEORY_MAP } from "../data/theory-map";
import { saveExerciseResult } from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { noteAtFret, pitchClassName } from "../engine/note-utils";
import {
  DRILL_PASS,
  drillById,
  drillRound,
  drills,
  isStepNote,
  matchesStep,
  playedSound,
  stepPlaces,
  type DrillQuestion,
  type DrillStep,
} from "../engine/theory-drill";
import type { FretPosition } from "../engine/theory-tex";
import { useEarPlayer } from "../hooks/useEarPlayer";
import { useAppStore } from "../store/useAppStore";
import { Fretboard, type FretSpot } from "./Fretboard";
import { Button, Deck, Icon } from "./ui";

const samePlace = (a: FretPosition, b: FretPosition) => a.stringIndex === b.stringIndex && a.fret === b.fret;
const noteOf = (p: FretPosition) => pitchClassName(noteAtFret(BASS_4_STRING[p.stringIndex], p.fret));
const isMain = (label: string) => label === "T" || label === "alvo";

const GROUPS = Object.entries(ROUND_LABELS).map(([round, label]) => ({
  label,
  drills: THEORY_MAP.filter((t) => t.round === Number(round)).flatMap((t) => drills.filter((d) => d.id === t.id)),
}));

/** Por que a nota não serve; `fits` = cumpre o passo, mas a resposta não caberia no braço. */
function wrongText(step: DrillStep, position: FretPosition, name: string, fits: boolean): string {
  if (fits) return `É ${step.note}, mas daqui a próxima nota não cabe no braço. Toque ${step.note} em outro lugar.`;
  if (!isStepNote(step, position, BASS_4_STRING)) return `Essa é ${name}. Tente de novo.`;
  if (step.otherOctave) return "Essa altura você já tocou. Procure a nota em outra oitava.";
  if (step.rise !== undefined) {
    return `É ${step.note}, mas em outra oitava. ${step.rise > 0 ? "Suba" : "Desça"} pelo caminho mais curto.`;
  }
  return "A nota é essa, mas o lugar pedido é outro.";
}

interface Round {
  questions: DrillQuestion[];
  /** Uma por pergunta terminada: acertou sem erro nem ajuda? */
  results: boolean[];
}

/** Exercícios de teoria respondidos no braço: escolher, responder a rodada e ver o que faltou. */
export function TheoryDrill({ initialDrill }: { initialDrill?: string }) {
  const setActiveModule = useAppStore((s) => s.setActiveModule);
  const setMapTarget = useAppStore((s) => s.setMapTarget);
  const { play, stop } = useEarPlayer();

  const [drillId, setDrillId] = useState(() => drillById(initialDrill ?? "")?.id ?? drills[0].id);
  const [showNames, setShowNames] = useState(true);
  const [round, setRound] = useState<Round | null>(null);
  const [index, setIndex] = useState(0);
  const [played, setPlayed] = useState<FretPosition[]>([]);
  const [wrong, setWrong] = useState<(FretPosition & { reason: string }) | null>(null);
  const [missed, setMissed] = useState(false);
  const [hint, setHint] = useState(false);
  const nextButton = useRef<HTMLButtonElement>(null);

  const drill = drillById(drillId)!;
  const question = round?.questions[index] ?? null;
  const done = question !== null && played.length === question.steps.length;

  // Pergunta terminada: Enter já leva à próxima.
  useEffect(() => {
    if (done) nextButton.current?.focus({ preventScroll: true });
  }, [done]);

  const clear = () => {
    stop();
    setPlayed([]);
    setWrong(null);
    setMissed(false);
    setHint(false);
  };
  const start = () => {
    clear();
    setRound({ questions: drillRound(drill, BASS_4_STRING), results: [] });
    setIndex(0);
  };
  const leave = () => {
    clear();
    setRound(null);
  };

  const press = (position: FretPosition) => {
    if (!round || !question || done) return;
    if (!stepPlaces(question.steps, BASS_4_STRING, played).some((p) => samePlace(p, position))) {
      const step = question.steps[played.length];
      const fits = matchesStep(step, position, BASS_4_STRING, played);
      setWrong({ ...position, reason: wrongText(step, position, noteOf(position), fits) });
      if (!fits) setMissed(true); // nota certa em lugar sem saída não conta como erro
      return;
    }
    const now = [...played, position];
    setPlayed(now);
    setWrong(null);
    setHint(false);
    if (now.length < question.steps.length) return;
    const results = [...round.results, !missed];
    setRound({ ...round, results });
    if (results.length === round.questions.length) {
      const ratio = results.filter(Boolean).length / results.length;
      saveExerciseResult("theory", drill.id, ratio, ratio >= DRILL_PASS).catch(ignoreDbError);
    }
  };

  if (!round) {
    return (
      <section className="panel flex flex-col gap-5 px-6 py-5" aria-label="Exercícios no braço">
        <label className="field-label max-w-md">
          Exercício
          <select className="field text-lg font-semibold" value={drillId} onChange={(e) => setDrillId(e.target.value)}>
            {GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.drills.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <p className="text-lg">{drill.hint}</p>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={showNames && !drill.hideNames}
            disabled={drill.hideNames}
            onChange={(e) => setShowNames(e.target.checked)}
          />
          Mostrar o nome das notas no braço
          {drill.hideNames && <span className="text-sm text-fg-soft">(aqui ele daria a resposta)</span>}
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <Button look="primary" size="play" onClick={start}>
            <Icon name="play" size={22} />
            Começar
          </Button>
          <p className="text-sm text-fg-soft">
            {drill.count} perguntas, respondidas no braço. Com {DRILL_PASS * 100}% você passa.
          </p>
        </div>
      </section>
    );
  }

  if (!question) {
    const right = round.results.filter(Boolean).length;
    const total = round.results.length;
    const missedQuestions = round.questions.filter((_, i) => !round.results[i]);
    return (
      <div className="flex flex-col gap-5 pb-6">
        <h3 className="text-2xl font-semibold">
          {right} de {total} certas ({Math.round((right / total) * 100)}%)
        </h3>
        <p className="text-fg-soft">
          {drill.label}: {right / total >= DRILL_PASS ? "você passou." : `para passar são ${DRILL_PASS * 100}%.`}
        </p>
        {missedQuestions.length > 0 && (
          <section className="panel flex flex-col gap-2 px-6 py-5" aria-label="Para rever">
            <h4 className="text-xl font-semibold">Para rever</h4>
            <ul className="flex flex-col gap-2">
              {missedQuestions.map((q) => (
                <li key={q.prompt}>
                  {q.prompt}: <strong className="text-lilac">{q.steps.map((s) => s.note).join(", ")}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex flex-wrap gap-3">
          <Button look="primary" onClick={start}>
            De novo
          </Button>
          <Button onClick={leave}>Escolher outro</Button>
          <Button
            look="bare"
            onClick={() => {
              setMapTarget(drill.id);
              setActiveModule("progress");
            }}
          >
            Ver no mapa
          </Button>
        </div>
      </div>
    );
  }

  const hideNames = !showNames || drill.hideNames;
  const spots: FretSpot[] = [
    ...(wrong ? [{ stringIndex: wrong.stringIndex, fret: wrong.fret, label: noteOf(wrong), kind: "wrong" as const }] : []),
    // Antes das já tocadas: o próximo lugar pode ser um que já está aceso.
    ...(hint && !done
      ? stepPlaces(question.steps, BASS_4_STRING, played).map((p) => ({
          ...p,
          label: question.steps[played.length].note,
          kind: "optional" as const,
        }))
      : []),
    // De trás para a frente: tocada duas vezes no mesmo lugar, vale a última.
    ...played
      .map((p, i): FretSpot => {
        const { label } = question.steps[i];
        return { ...p, label: label === "alvo" ? question.steps[i].note : label, kind: isMain(label) ? "main" : "tone" };
      })
      .reverse(),
  ].filter((spot, i, all) => all.findIndex((s) => samePlace(s, spot)) === i);

  return (
    <>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h3 className="text-2xl font-semibold">{question.prompt}</h3>
          <p className="text-sm text-fg-soft">
            Pergunta {index + 1} de {round.questions.length}
          </p>
        </div>
        <ol className="flex flex-wrap gap-2" aria-label="Notas da resposta">
          {question.steps.map((step, i) => {
            const filled = i < played.length;
            return (
              <li
                key={i}
                aria-current={i === played.length ? "step" : undefined}
                className={`grid h-14 min-w-14 place-items-center rounded-control border-2 px-2 text-center leading-tight ${filled ? "border-lilac" : i === played.length ? "border-vivid" : "border-rule"}`}
              >
                {filled ? (
                  <span>
                    <span className="block text-lg font-semibold">{step.note}</span>
                    {step.label !== step.note && <span className="block text-xs text-fg-soft">{step.label}</span>}
                  </span>
                ) : (
                  <span className="text-fg-soft">{i + 1}</span>
                )}
              </li>
            );
          })}
        </ol>
        <p className="min-h-7 text-lg" role="status">
          {done ? (
            missed ? (
              "Completa, mas com erro ou ajuda: esta não conta."
            ) : (
              <span className="text-good">Certo.</span>
            )
          ) : wrong ? (
            <span className="text-bad">{wrong.reason}</span>
          ) : hint ? (
            "Os lugares possíveis estão marcados. Toque um deles para seguir."
          ) : null}
        </p>
        <Fretboard
          tuning={BASS_4_STRING}
          names={hideNames ? "hidden" : "all"}
          spots={spots}
          onNotePlayed={(_, position) => press(position)}
        />
      </div>
      <Deck label="Exercício">
        <Button disabled={played.length === 0} onClick={() => play(playedSound(played, BASS_4_STRING))}>
          <Icon name="play" />
          Ouvir
        </Button>
        <Button
          disabled={done || hint}
          onClick={() => {
            setHint(true);
            setMissed(true);
            setWrong(null);
          }}
        >
          Mostrar
        </Button>
        <Button look="bare" className="ml-auto" onClick={leave}>
          Encerrar
        </Button>
        <button
          ref={nextButton}
          type="button"
          className="btn btn-primary min-w-36"
          disabled={!done}
          onClick={() => {
            clear();
            setIndex(index + 1);
          }}
        >
          {index + 1 === round.questions.length ? "Ver resultado" : "Próxima"}
        </button>
      </Deck>
    </>
  );
}
