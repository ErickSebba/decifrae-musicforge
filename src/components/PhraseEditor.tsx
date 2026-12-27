import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Fretboard } from "./Fretboard";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";
import { StaveDisplayToggle } from "./StaveDisplayToggle";
import { Button, Deck, Icon, Segmented } from "./ui";
import { useAppStore } from "../store/useAppStore";
import { useScalePlayback } from "../hooks/useScalePlayback";
import { FIGURES, FIGURE_LABELS, type FigureId } from "../engine/rhythm-generator";
import { pulseBeats } from "../engine/rhythm-engine";
import {
  isTied,
  phrasePlaybackSchedule,
  phraseToFrettedTex,
  phraseToTex,
  type FretPosition,
  type PhraseStep,
} from "../engine/theory-tex";
import { pitchClassName } from "../engine/note-utils";
import { BASS_4_STRING } from "../config/instrument";

/** Semínimas por minuto, fixo (mesma decisão da 2.3 — controle ajustável é backlog). */
const PHRASE_BPM = 90;

const SIGNATURES = [
  { id: "4/4", label: "4/4", ts: { count: 4, unit: 4 } },
  { id: "3/4", label: "3/4", ts: { count: 3, unit: 4 } },
  { id: "6/8", label: "6/8", ts: { count: 6, unit: 8 } },
] as const;

const EDITOR_FIGURES: FigureId[] = [
  "seminima",
  "colcheia",
  "minima",
  "seminima-pontuada",
  "semicolcheia",
  "colcheia-pontuada",
  "tercina",
  "minima-pontuada",
  "pausa-seminima",
  "pausa-colcheia",
  "pausa-semicolcheia",
  "pausa-tercina",
];

/** Largura do passo na grade: proporcional à duração, como numa linha do tempo. */
const REM_PER_BEAT = 5.5;
/** Abaixo disso o nome da figura não cabe. */
const MIN_STEP_REM = 7.25;

/**
 * Editor de frases próprias (2.5, última sub-etapa do Módulo 2; base do editor do
 * Módulo 4): grade de passos (duração + nota via clique no braço) → alphaTex →
 * playback com cursor, tudo no clock único do AudioContext (useScalePlayback).
 * SEM persistência — a frase vive só no estado React (adiamento intencional; o
 * schema de biblioteca é do Módulo 4).
 */
export function PhraseEditor() {
  const clef = useAppStore((s) => s.clef);
  const staveDisplay = useAppStore((s) => s.staveDisplay);
  const setStaveDisplay = useAppStore((s) => s.setStaveDisplay);
  const [steps, setSteps] = useState<PhraseStep[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [signature, setSignature] = useState<(typeof SIGNATURES)[number]["id"]>("4/4");
  const { ts } = SIGNATURES.find((s) => s.id === signature)!;

  // "Modo de entrada" (2.5b): última duração de NOTA usada — novos passos nascem com
  // ela, pro fluxo contínuo (escolhe colcheia uma vez, escreve nota atrás de nota).
  const lastNoteFigureRef = useRef<FigureId>("seminima");

  const staffRef = useRef<RhythmStaffHandle>(null);
  const playback = useScalePlayback({
    onFrame: (elapsedMs) => staffRef.current?.updatePosition(elapsedMs),
    onStop: () => staffRef.current?.updatePosition(0),
  });

  // Modo "score" mantém o tex pitched original; tab/ambas usam o tex fretted (2.6) —
  // a tab mostra a POSIÇÃO clicada de cada passo.
  const tex = useMemo(
    () =>
      staveDisplay === "score"
        ? phraseToTex(steps, clef, PHRASE_BPM, ts)
        : phraseToFrettedTex(steps, clef, PHRASE_BPM, BASS_4_STRING, ts),
    [steps, clef, staveDisplay, ts]
  );
  const schedule = useMemo(() => phrasePlaybackSchedule(steps, PHRASE_BPM), [steps]);

  // Editar qualquer coisa (passos, compasso, clave OU modo de exibição) durante o playback PARA
  // o playback antes — trocar o modo re-renderiza a pauta inteira e o cursor não pode
  // correr sobre um render recriado (mesma classe de bug de sincronia do Módulo 1).
  const stopRef = useRef(playback.stop);
  stopRef.current = playback.stop;
  useEffect(() => {
    stopRef.current();
  }, [steps, clef, staveDisplay, ts]);

  /** Insere um passo semínima pendente na posição exata e o seleciona (2.5b). */
  const insertStepAt = (index: number) => {
    setSteps([...steps.slice(0, index), { duration: "seminima", note: null }, ...steps.slice(index)]);
    setSelected(index);
  };

  const addStep = () => insertStepAt(steps.length);

  const removeStep = (index: number) => {
    setSteps(steps.filter((_, i) => i !== index));
    setSelected((sel) => {
      if (sel === null || sel === index) return null;
      return sel > index ? sel - 1 : sel;
    });
  };

  /**
   * Aplica a duração ao passo selecionado (2.5b, mecânica de editor de notação):
   * duração de NOTA vira o "modo de entrada" e PERMANECE no passo — o avanço acontece
   * ao escolher a nota no braço, que é o que completa o passo. PAUSA já completa o
   * passo sozinha (não há nota a escolher), então avança na hora; se era o último,
   * o novo passo pendente herda a última duração de NOTA usada.
   */
  const setDurationOfSelected = (figure: FigureId) => {
    if (selected === null) return;
    const isRest = Boolean(FIGURES[figure].rest);
    if (!isRest) lastNoteFigureRef.current = figure;

    const updated = steps.map((step, i) =>
      i !== selected ? step : isRest ? { duration: figure, note: null } : { ...step, duration: figure }
    );
    if (!isRest) {
      setSteps(updated);
      return;
    }
    const wasLast = selected === steps.length - 1;
    setSteps(
      wasLast ? [...updated, { duration: lastNoteFigureRef.current, note: null }] : updated
    );
    setSelected(selected + 1);
  };

  /** Troca o passo selecionado com o vizinho; a seleção segue o PASSO, não a posição (2.5b). */
  const moveSelected = (delta: -1 | 1) => {
    if (selected === null) return;
    const target = selected + delta;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    [next[selected], next[target]] = [next[target], next[selected]];
    setSteps(next);
    setSelected(target);
  };

  // Clique no braço define a nota do passo selecionado (braço + nome no chip como
  // confirmação — decisão de UX; o próprio clique já toca o som) e AVANÇA a seleção
  // (2.5b): a nota é o que completa o passo. Se era o último, o novo passo pendente
  // herda a MESMA duração — fluxo contínuo sem re-escolher a figura a cada nota.
  const handleFretboardNote = (note: string, position: FretPosition) => {
    if (selected === null) return;
    const step = steps[selected];
    if (!step || FIGURES[step.duration].rest) return;
    lastNoteFigureRef.current = step.duration;

    // Guarda também a POSIÇÃO clicada (2.6): a tab mostra a casa que o usuário escolheu.
    const updated = steps.map((s, i) => (i === selected ? { ...s, note, position } : s));
    const wasLast = selected === steps.length - 1;
    setSteps(wasLast ? [...updated, { duration: step.duration, note: null }] : updated);
    setSelected(selected + 1);
  };

  // Braço: durante o playback destaca SÓ a nota soando; parado, a nota do passo selecionado.
  const activeName =
    playback.playing && playback.activeIndex !== null
      ? schedule.notes[playback.activeIndex]?.name
      : null;
  const selectedNote = selected !== null ? steps[selected]?.note : null;
  const highlight = playback.playing
    ? activeName
      ? [activeName]
      : []
    : selectedNote
      ? [pitchClassName(selectedNote)]
      : [];

  const selectedStep = selected !== null ? steps[selected] : undefined;

  // Ligar repete a nota do passo anterior sem novo ataque; no passo ainda vazio, traz a nota dele.
  const before = selected !== null ? steps[selected - 1] : undefined;
  const tied = selected !== null && isTied(steps, selected);
  const canTie =
    !!before?.note && !!selectedStep && !FIGURES[selectedStep.duration].rest &&
    (selectedStep.note === null || selectedStep.note === before.note);
  const toggleTie = () => {
    if (selected === null || !before) return;
    const updated = steps.map((s, i): PhraseStep => {
      if (i !== selected) return s;
      const { tie, ...rest } = s;
      return tie && tied ? rest : { ...rest, note: before.note, position: before.position, tie: true };
    });
    const fresh = selectedStep?.note === null;
    if (fresh && selected === steps.length - 1) updated.push({ duration: selectedStep!.duration, note: null });
    setSteps(updated);
    if (fresh) setSelected(selected + 1);
  };

  return (
    <>
      <p className="text-fg-soft">
        Escolha a duração do passo e clique no braço para dar a nota. O passo seguinte abre
        sozinho. Nota que passa da barra sai ligada na pauta. A frase vale só para esta sessão:
        ainda não dá para salvar.
      </p>

      <div className="flex items-center gap-2 text-sm text-fg-soft">
        Compasso
        <Segmented label="Compasso" options={SIGNATURES} value={signature} onChange={setSignature} />
      </div>

      {/* Grade de passos */}
      <div className="flex flex-wrap items-stretch gap-y-2">
        {steps.map((step, i) => {
          const isRest = Boolean(FIGURES[step.duration].rest);
          const noteLabel = isRest ? "pausa" : `${isTied(steps, i) ? "‿" : ""}${step.note ?? "?"}`;
          return (
            <Fragment key={i}>
              {/* Inserção entre passos (2.5b): empurra os seguintes, nada é sobrescrito */}
              <button
                type="button"
                aria-label={`Inserir passo na posição ${i + 1}`}
                className="grid w-6 place-items-center rounded-control text-fg-soft hover:bg-well hover:text-fg"
                onClick={() => insertStepAt(i)}
              >
                <Icon name="plus" size={16} />
              </button>
              <div
                className="relative"
                style={{ width: `${Math.max(MIN_STEP_REM, FIGURES[step.duration].beats * REM_PER_BEAT)}rem` }}
              >
                <button
                  type="button"
                  aria-label={`Passo ${i + 1}`}
                  aria-pressed={selected === i}
                  className="step-main"
                  onClick={() => setSelected(i)}
                >
                  <span className={isRest ? "text-base font-bold" : "text-xl font-semibold"}>
                    {noteLabel}
                  </span>
                  <span className="text-xs">
                    {/* o chip já diz "pausa": aqui basta a figura */}
                    {FIGURE_LABELS[step.duration].replace(/^(pausa|colcheia) de /, "")}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Remover passo ${i + 1}`}
                  className="step-remove"
                  onClick={() => removeStep(i)}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            </Fragment>
          );
        })}

        <Button className={`min-h-16 ${steps.length > 0 ? "ml-2" : ""}`} onClick={addStep}>
          + Passo
        </Button>
      </div>

      {/* Duração do passo selecionado */}
      {selected !== null && selectedStep && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-bold">Duração do passo {selected + 1}:</span>
          <div className="seg" role="group" aria-label="Duração">
            {EDITOR_FIGURES.map((figure) => (
              <button
                key={figure}
                type="button"
                aria-pressed={selectedStep.duration === figure}
                onClick={() => setDurationOfSelected(figure)}
              >
                {FIGURE_LABELS[figure]}
              </button>
            ))}
          </div>

          <Button size="small" aria-pressed={tied} disabled={!canTie} onClick={toggleTie}>
            Ligar à anterior
          </Button>

          {/* Mover o passo selecionado (2.5b) */}
          <div className="flex gap-1">
            <Button
              size="icon"
              className="min-h-control min-w-control"
              aria-label="Mover passo pra trás"
              disabled={selected === 0}
              onClick={() => moveSelected(-1)}
            >
              <Icon name="left" />
            </Button>
            <Button
              size="icon"
              className="min-h-control min-w-control"
              aria-label="Mover passo pra frente"
              disabled={selected === steps.length - 1}
              onClick={() => moveSelected(1)}
            >
              <Icon name="right" />
            </Button>
          </div>
        </div>
      )}

      <Fretboard
        tuning={BASS_4_STRING}
        highlightedNotes={highlight}
        focusNote={activeName}
        onNotePlayed={handleFretboardNote}
      />

      {/* Preview na pauta (clave global, mesma convenção de escrita do resto do app) */}
      <div className="pb-6">
        {steps.length === 0 ? (
          <p className="panel px-5 py-5 text-lg">
            A frase está vazia. Adicione um passo e a partitura aparece aqui.
          </p>
        ) : (
          <RhythmStaff
            ref={staffRef}
            tex={tex}
            displayMode={staveDisplay}
            live={playback.playing}
          />
        )}
      </div>

      {/* Tocar/Parar — frase vazia ou só-pausas é válida (silêncio), nunca trava */}
      <Deck label="Controles da frase">
        <Button
          look={playback.playing ? "line" : "primary"}
          size="play"
          onClick={() => {
            if (playback.playing) {
              playback.stop();
            } else {
              playback.start(schedule);
            }
          }}
        >
          <Icon name={playback.playing ? "stop" : "play"} size={28} />
          {playback.playing ? "Parar" : "Tocar"}
        </Button>
        <StaveDisplayToggle value={staveDisplay} onChange={setStaveDisplay} />
        <p className="ml-auto text-right leading-tight">
          <span className="block text-sm text-fg-soft">
            {playback.playing ? "Soando" : "Andamento"}
          </span>
          <span className="text-3xl font-bold">
            {playback.playing ? (activeName ?? "—") : `${PHRASE_BPM / pulseBeats(ts)} BPM`}
          </span>
        </p>
      </Deck>
    </>
  );
}
