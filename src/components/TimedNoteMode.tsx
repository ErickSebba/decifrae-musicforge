import { useEffect, useMemo, useRef, useState } from "react";
import { Notation } from "./Notation";
import { NoteAnswer } from "./NoteAnswer";
import { NoteSettings } from "./NoteSettings";
import { Button, Deck, Icon, Segmented } from "./ui";
import { BASS_4_STRING } from "../config/instrument";
import { useAppStore } from "../store/useAppStore";
import { saveExerciseResult } from "../db/exercise-progress";
import { ignoreDbError } from "../db/failure";
import { playNoteByName } from "../engine/audio-engine";
import { pitchClassName } from "../engine/note-utils";
import {
  applyOutcome,
  createTimedRound,
  describeMiss,
  DIFFICULTY_LABELS,
  isRightReply,
  notePool,
  noteToBassTex,
  pickRandomNote,
  roundAccuracy,
  soundingOctave,
  TIMED_PASS,
  timeLimitForDifficulty,
  type AnswerOutcome,
  type Difficulty,
  type NoteReply,
  type RoundFormat,
  type TimedRoundState,
} from "../engine/reading-engine";

const FIXED_ROUND_SIZE = 10;
const FEEDBACK_MS = 1200; // pausa de feedback antes do auto-avanço
const TIMER_TICK_MS = 100;

const DIFFICULTIES = (Object.keys(DIFFICULTY_LABELS) as Difficulty[]).map((id) => ({
  id,
  label: DIFFICULTY_LABELS[id],
}));

type UiPhase = "config" | "playing" | "done";
type NoteStatus = "waiting" | "correct" | "wrong" | "timeout";

/**
 * Modo Cronometrado (1.6a): identificação de notas do modo Livre + tempo limite por nota.
 * TODA resposta (certa, errada ou timeout) auto-avança após FEEDBACK_MS — sem botão
 * "Próxima": a cadência uniforme é a alma do modo. Timeout conta separado de erro no
 * resumo (velocidade vs leitura). Só a rodada de 10 notas vai para o Progresso, e só com todas as
 * cordas: em uma corda são poucas notas, e o resultado não se compara com os outros.
 */
export function TimedNoteMode({ initialDifficulty }: { initialDifficulty?: string }) {
  const clef = useAppStore((s) => s.clef);
  const range = useAppStore((s) => s.noteRange);
  const answerOn = useAppStore((s) => s.noteAnswer);
  const pool = useMemo(() => notePool(range, BASS_4_STRING), [range]);
  const [reply, setReply] = useState<NoteReply | null>(null);
  const [phase, setPhase] = useState<UiPhase>("config");
  const [difficulty, setDifficulty] = useState<Difficulty>(
    DIFFICULTIES.find((d) => d.id === initialDifficulty)?.id ?? "facil"
  );
  const [formatKind, setFormatKind] = useState<RoundFormat["kind"]>("fixed");
  const [round, setRound] = useState<TimedRoundState | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<NoteStatus>("waiting");
  const [remainingMs, setRemainingMs] = useState(0);
  // Recorde do CONTÍNUO na sessão: sobrevive a várias rodadas enquanto o modo está montado.
  const [sessionRecord, setSessionRecord] = useState(0);

  const timerRef = useRef<number | null>(null); // setInterval do countdown
  const advanceRef = useRef<number | null>(null); // setTimeout do auto-avanço
  const deadlineRef = useRef(0);
  const statusRef = useRef<NoteStatus>("waiting");
  // Espelho síncrono da rodada: resolveNote roda em callbacks de timer/click e precisa do
  // estado ATUAL sem updater com efeito colateral (StrictMode roda updaters 2×).
  const roundRef = useRef<TimedRoundState | null>(null);

  const timeLimitMs = timeLimitForDifficulty(difficulty) * 1000;
  const correctLetter = note ? pitchClassName(note) : "";

  const clearTimers = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (advanceRef.current !== null) window.clearTimeout(advanceRef.current);
    timerRef.current = null;
    advanceRef.current = null;
  };

  useEffect(() => clearTimers, []);

  const setNoteStatus = (s: NoteStatus) => {
    statusRef.current = s;
    setStatus(s);
  };

  /** Arma o countdown da nota atual; ao estourar, resolve como timeout. */
  const armTimer = () => {
    deadlineRef.current = performance.now() + timeLimitMs;
    setRemainingMs(timeLimitMs);
    timerRef.current = window.setInterval(() => {
      const left = deadlineRef.current - performance.now();
      if (left <= 0) {
        resolveNote("timeout");
      } else {
        setRemainingMs(left);
      }
    }, TIMER_TICK_MS);
  };

  const nextNote = (current: TimedRoundState) => {
    if (current.finished) {
      setPhase("done");
      return;
    }
    setNote(pickRandomNote(pool, Math.random, note));
    setReply(null);
    setNoteStatus("waiting");
    armTimer();
  };

  /** Fecha a nota atual com um resultado e agenda o auto-avanço. */
  const resolveNote = (outcome: AnswerOutcome) => {
    if (statusRef.current !== "waiting") return; // nota já resolvida (guarda de corrida)
    const prev = roundRef.current;
    if (!prev) return;
    clearTimers();
    setNoteStatus(outcome === "correct" ? "correct" : outcome === "wrong" ? "wrong" : "timeout");
    setRemainingMs(0);

    const next = applyOutcome(prev, outcome);
    roundRef.current = next;
    setRound(next);
    if (next.format.kind === "continuous") {
      setSessionRecord((rec) => Math.max(rec, next.bestStreak));
    } else if (next.finished && range.string === null) {
      const ratio = roundAccuracy(next);
      saveExerciseResult("timed", difficulty, ratio, ratio >= TIMED_PASS).catch(ignoreDbError);
    }
    advanceRef.current = window.setTimeout(() => nextNote(next), FEEDBACK_MS);
  };

  const startRound = () => {
    clearTimers();
    const format: RoundFormat =
      formatKind === "fixed" ? { kind: "fixed", total: FIXED_ROUND_SIZE } : { kind: "continuous" };
    const fresh = createTimedRound(format);
    roundRef.current = fresh;
    setRound(fresh);
    setPhase("playing");
    setNote(pickRandomNote(pool));
    setReply(null);
    setNoteStatus("waiting");
    armTimer();
  };

  /** Parada manual (contínuo): encerra com o estado atual como resumo. */
  const stopRound = () => {
    clearTimers();
    setPhase("done");
  };

  const answer = (given: NoteReply) => {
    if (statusRef.current !== "waiting") return;
    setReply(given);
    if (isRightReply(note, given)) {
      // O baixo soa uma 8ª abaixo do escrito. No braço, a casa tocada já soou.
      if ("name" in given) playNoteByName(correctLetter, soundingOctave(note));
      resolveNote("correct");
    } else {
      resolveNote("wrong");
    }
  };

  // ---- fase CONFIG ----------------------------------------------------------------
  if (phase === "config") {
    return (
      <>
        <div className="flex flex-col gap-6 pb-6">
          <h3 className="text-lg font-bold">
            Leia a nota e responda antes do tempo acabar
            <span className="block text-sm font-normal text-fg-soft">
              A próxima nota entra sozinha depois de cada resposta.
            </span>
          </h3>

          <div className="flex flex-col items-start gap-2">
            <span className="text-sm text-fg-soft">Notas</span>
            <NoteSettings />
            {range.string !== null && (
              <span className="text-sm text-fg-soft">Com uma corda só, a rodada não entra no Progresso.</span>
            )}
          </div>

          <div className="flex flex-wrap gap-x-10 gap-y-6">
            <div className="flex flex-col items-start gap-2">
              <span className="text-sm text-fg-soft">Dificuldade</span>
              <Segmented
                label="Dificuldade"
                options={DIFFICULTIES.map((d) => ({
                  id: d.id,
                  label: `${d.label}, ${timeLimitForDifficulty(d.id)} s`,
                }))}
                value={difficulty}
                onChange={setDifficulty}
              />
            </div>
            <div className="flex flex-col items-start gap-2">
              <span className="text-sm text-fg-soft">Formato</span>
              <Segmented
                label="Formato"
                options={[
                  { id: "fixed", label: `${FIXED_ROUND_SIZE} notas` },
                  { id: "continuous", label: "Contínuo (streak)" },
                ]}
                value={formatKind}
                onChange={setFormatKind}
              />
              {formatKind === "continuous" && (
                <span className="text-sm text-fg-soft">Este formato não entra no Progresso.</span>
              )}
            </div>
          </div>
        </div>
        <Deck label="Controles do Cronometrado">
          <Button look="primary" size="play" onClick={startRound}>
            <Icon name="play" size={28} />
            Iniciar
          </Button>
        </Deck>
      </>
    );
  }

  // ---- fases PLAYING / DONE ---------------------------------------------------------
  const isContinuous = round?.format.kind === "continuous";
  const difficultyLabel = DIFFICULTIES.find((d) => d.id === difficulty)?.label;

  if (phase === "done" && round) {
    return (
      <>
        <div className="pb-6">
          <div className="panel flex flex-col gap-2 px-6 py-6" role="status">
            {isContinuous ? (
              <>
                <span className="text-4xl font-bold">Streak final: {round.bestStreak}</span>
                <span className="text-fg-soft">
                  Recorde da sessão: {sessionRecord}. {round.correct} acerto(s) em {round.answered}{" "}
                  nota(s).
                </span>
              </>
            ) : (
              <>
                <span className="text-4xl font-bold">
                  {Math.round(roundAccuracy(round) * 100)}% de acerto
                </span>
                <span className="text-fg-soft">
                  {round.correct} certas · {round.wrong} erradas · {round.timeouts} por tempo
                </span>
              </>
            )}
          </div>
        </div>
        <Deck label="Controles do Cronometrado">
          <Button look="primary" size="play" onClick={startRound}>
            <Icon name="play" size={28} />
            Jogar de novo
          </Button>
          <Button size="play" onClick={() => setPhase("config")}>
            Configurar
          </Button>
        </Deck>
      </>
    );
  }

  if (!round) return null;

  const timeLeft = remainingMs / timeLimitMs;

  return (
    <>
      <div className="flex flex-col gap-3 pb-6">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-6 gap-y-1">
          <h3 className="text-2xl font-semibold" role="status">
            {status === "waiting" && <span className="text-fg">Que nota é esta?</span>}
            {status === "correct" && <span className="text-good">Certo!</span>}
            {status === "wrong" && <span className="text-bad">{describeMiss(note, reply)}</span>}
            {status === "timeout" && (
              <span className="text-bad">Tempo esgotado: era {correctLetter}.</span>
            )}
          </h3>
          <div className="flex items-baseline gap-5 text-fg-soft">
            {isContinuous ? (
              <>
                <span>
                  Streak: <strong className="text-xl font-semibold text-fg">{round.streak}</strong>
                </span>
                <span>
                  Recorde da sessão:{" "}
                  <strong className="text-xl font-semibold text-fg">{sessionRecord}</strong>
                </span>
              </>
            ) : (
              <>
                <span>{difficultyLabel}</span>
                <strong className="text-xl font-semibold text-fg">
                  Nota {round.answered + (status === "waiting" ? 1 : 0)} de {FIXED_ROUND_SIZE}
                </strong>
              </>
            )}
          </div>
        </div>

        {/* Barra de tempo restante da nota atual. */}
        <div className="h-4 w-full overflow-hidden rounded-control bg-well" aria-hidden>
          <div
            className={`h-full ${timeLeft > 0.35 ? "bg-vivid" : "bg-bad"}`}
            style={{ width: `${timeLeft * 100}%` }}
          />
        </div>

        <Notation tex={noteToBassTex(note, clef)} singleNote />
      </div>

      <Deck label="Resposta">
        <NoteAnswer
          note={note}
          on={answerOn}
          accidentals={range.accidentals}
          reply={reply}
          answered={status !== "waiting"}
          onReply={answer}
        />
        {isContinuous && (
          <Button size="play" onClick={stopRound}>
            <Icon name="stop" size={28} />
            Parar
          </Button>
        )}
      </Deck>
    </>
  );
}
