import { useEffect, useMemo, useRef, useState } from "react";
import { Notation } from "./Notation";
import { BpmStepper } from "./BpmStepper";
import { BeatDots, Button, Deck, Icon, TapFeedback } from "./ui";
import {
  audioContextTime,
  noteToFrequency,
  playClick,
  playTone,
} from "../engine/audio-engine";
import {
  clickBeats,
  dictationSchedule,
  expectedTapTimes,
  isStrongClick,
  msPerBeat,
  patternDurationMs,
  totalBeats,
} from "../engine/rhythm-engine";
import { generateLevelPass } from "../engine/rhythm-generator";
import { computeSummary, levelToPattern, levelToTex, type LevelSummary, type TapLevel } from "../engine/levels";
import { useTapRun } from "../hooks/useTapRun";
import { useAppStore } from "../store/useAppStore";

const LEAD_SEC = 0.15; // offset pra não agendar sons no passado

// NOTA do ritmo: senoide grave (~C3), com a duração escrita até um limite — contraste em timbre, altura e
// duração com o pulso (playClick: square 1500Hz, 50ms). "Nota" soa instrumento; "pulso" relógio.
const NOTE_FREQ_HZ = noteToFrequency("C", 3);
const NOTE_MAX_SEC = 1.2;

// No Ditado o padrão é propositalmente CURTO e repetido: memorizar 4 compassos corridos
// mede memória, não leitura de ouvido. Estrutura própria do modo (ignora a do Tap):
// 1 compasso gerado com o vocabulário do nível, tocado/reproduzido 2×. A ligadura passa por cima
// da barra, então precisa de 2.
const dictationBars = (level: TapLevel) => (level.ties ? 2 : 1);
const DICTATION_REPEATS = 2;

function toDictationLevel(level: TapLevel): TapLevel {
  return {
    ...level,
    structure: { type: "loop", bars: dictationBars(level), repeats: DICTATION_REPEATS },
  };
}

type Stage = "listen" | "run" | "done";

interface DictationModeProps {
  level: TapLevel;
  /** Chamado na primeira vez que cada ritmo é reproduzido até o fim: a partitura ainda não apareceu. */
  onFinished?: (summary: LevelSummary) => void;
  /** Avisa a página quando a execução começa/termina (ela recolhe o que não é para tocar). */
  onRunningChange?: (running: boolean) => void;
}

/** O Ditado é uma sequência de verdade; a trilha mostra em que passo o aluno está. */
const STAGES: { id: Stage; label: string }[] = [
  { id: "listen", label: "Ouvir" },
  { id: "run", label: "Reproduzir" },
  { id: "done", label: "Conferir" },
];

/**
 * Modo Ditado Rítmico (1.6b): ouvir o ritmo gerado (sem partitura) → reproduzir de memória
 * via ESPAÇO (mecânica do useTapRun, a mesma do Tap) → revelar a partitura + resumo.
 */
export function DictationMode({ level, onFinished, onRunningChange }: DictationModeProps) {
  const [bpm, setBpm] = useState(level.suggestedBpm);
  const countInBeats = level.timeSignature.count;

  // Perfil do nível com a estrutura curta do Ditado (1 compasso × 2).
  const dictLevel = useMemo(() => toDictationLevel(level), [level]);

  const [stage, setStage] = useState<Stage>("listen");
  const [passEvents, setPassEvents] = useState(() => generateLevelPass(toDictationLevel(level)));
  const [metronome, setMetronome] = useState(true);
  const [listening, setListening] = useState(false);
  const [beat, setBeat] = useState(0);
  /** O ritmo atual já foi revelado: repetir é treino, não ditado. */
  const [seen, setSeen] = useState(false);

  const clef = useAppStore((s) => s.clef);
  const pattern = useMemo(
    () => levelToPattern(dictLevel, passEvents, bpm),
    [dictLevel, passEvents, bpm]
  );
  const tex = useMemo(
    () => levelToTex(dictLevel, passEvents, bpm, clef),
    [dictLevel, passEvents, bpm, clef]
  );
  const targets = useMemo(() => expectedTapTimes(pattern), [pattern]);
  const durationMs = useMemo(() => patternDurationMs(pattern), [pattern]);
  const click = clickBeats(level.timeSignature);
  const beatsTotal = Math.round(totalBeats(pattern) / click);
  const clickMs = msPerBeat(pattern.tempo) * click;
  const bars = dictationBars(level);

  // Playback da fase Ouvir: osciladores agendados + timer do indicador "tocando…".
  const listenOscsRef = useRef<OscillatorNode[]>([]);
  const listenTimerRef = useRef<number | null>(null);
  const lastBeatRef = useRef(0);

  const cancelListen = () => {
    for (const osc of listenOscsRef.current) {
      try {
        osc.stop();
      } catch {
        /* já parado */
      }
    }
    listenOscsRef.current = [];
    if (listenTimerRef.current !== null) window.clearTimeout(listenTimerRef.current);
    listenTimerRef.current = null;
    setListening(false);
  };

  useEffect(() => cancelListen, []);

  /** Toca o MESMO padrão gerado: 1 compasso de pulso puro + pulso de fundo + tom por nota. */
  const playListen = () => {
    cancelListen();
    const schedule = dictationSchedule(pattern, countInBeats);
    const t0 = audioContextTime() + LEAD_SEC;
    listenOscsRef.current = [
      ...schedule.pulseTimesMs.map((ms, i) => playClick(t0 + ms / 1000, isStrongClick(i, level.timeSignature))),
      ...schedule.noteTimesMs.map((ms, i) =>
        playTone(NOTE_FREQ_HZ, Math.min(NOTE_MAX_SEC, schedule.noteDurationsMs[i] / 1000), t0 + ms / 1000)
      ),
    ];
    setListening(true);
    listenTimerRef.current = window.setTimeout(
      () => setListening(false),
      LEAD_SEC * 1000 + schedule.totalMs
    );
  };

  const run = useTapRun({
    onFrame: (elapsed) => {
      // Indicador neutro de batida (sem notação): atualiza o estado só quando muda.
      const b = elapsed >= 0 ? Math.min(Math.floor(elapsed / clickMs) + 1, beatsTotal) : 0;
      if (b !== lastBeatRef.current) {
        lastBeatRef.current = b;
        setBeat(b);
      }
    },
  });

  // Fim da reprodução → revela partitura + resumo.
  useEffect(() => {
    if (run.phase !== "done") return;
    setStage("done");
    if (!seen) onFinished?.(computeSummary(run.counts, targets.length, level.passThreshold));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.phase]);

  const startReproduce = () => {
    cancelListen();
    lastBeatRef.current = 0;
    setBeat(0);
    setStage("run");
    run.start({ pattern, targets, durationMs, countInBeats, metronome });
  };

  const backToListen = (newPattern: boolean) => {
    run.stop("idle");
    cancelListen();
    if (newPattern) {
      setPassEvents(generateLevelPass(dictLevel));
      setSeen(false);
    } else if (stage === "done") setSeen(true);
    setStage("listen");
  };

  const running = run.phase === "countin" || run.phase === "playing";

  useEffect(() => {
    onRunningChange?.(running);
    return () => onRunningChange?.(false);
  }, [running, onRunningChange]);

  const summary =
    stage === "done" ? computeSummary(run.counts, targets.length, level.passThreshold) : null;
  const missedTargets = targets.length - (run.counts.perfect + run.counts.good);
  const stageIndex = STAGES.findIndex((s) => s.id === stage);

  return (
    <>
      <div className="flex flex-col gap-4 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h3 className="text-lg font-bold">
            Ditado Rítmico · {level.name}
            <span className="block text-sm font-normal text-fg-soft">
              {bpm} BPM, {bars === 1 ? "1 compasso tocado" : `${bars} compassos tocados`} {DICTATION_REPEATS} vezes
            </span>
          </h3>
          <ol className="flex gap-4 text-sm font-bold">
            {STAGES.map((s, i) => (
              <li
                key={s.id}
                aria-current={s.id === stage ? "step" : undefined}
                className={
                  s.id === stage
                    ? "border-b-4 border-fg pb-1"
                    : "border-b-4 border-transparent pb-1 text-fg-soft"
                }
              >
                {i + 1}. {s.label}
                {i < stageIndex && <span className="sr-only"> (feito)</span>}
              </li>
            ))}
          </ol>
        </div>

        {stage === "listen" && (
          <div className="panel grid gap-x-8 gap-y-4 px-6 py-6 sm:grid-cols-2">
            <p className="text-lg font-semibold sm:col-span-2">
              {seen
                ? "Você já viu este ritmo escrito: repetir é treino e não entra no Progresso."
                : "Ouça quantas vezes quiser. A partitura só aparece depois que você reproduzir."}
            </p>
            <p>
              <strong className="block text-xl font-semibold">Clique agudo</strong>
              <span className="text-fg-soft">É o pulso do tempo.</span>
            </p>
            <p>
              <strong className="block text-xl font-semibold">Tom grave</strong>
              <span className="text-fg-soft">É cada nota do ritmo: é isto que você repete.</span>
            </p>
          </div>
        )}

        {stage === "run" && (
          <div className="flex min-h-56 flex-col items-center justify-center gap-5 text-center">
            <BeatDots count={beatsTotal} active={run.phase === "playing" ? beat : 0} />
            {run.phase === "countin" ? (
              <span className="text-3xl font-semibold">Contagem…</span>
            ) : (
              <>
                <span className="text-lg font-semibold">
                  Reproduza o que você ouviu (ESPAÇO)
                  <span className="block text-sm font-normal text-fg-soft">
                    Batida {beat} de {beatsTotal}
                  </span>
                </span>
                <div className="min-h-10">
                  {run.phase === "playing" && run.feedback && (
                    <TapFeedback feedback={run.feedback} />
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {summary && (
          <>
            <div
              className="panel flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4"
              role="status"
            >
              <p className={`text-4xl font-bold ${summary.passed ? "text-good" : "text-bad"}`}>
                {Math.round(summary.ratio * 100)}% de acerto
              </p>
              <div className="min-w-60 flex-1 text-sm text-fg-soft">
                <p>Referência do nível: {Math.round(level.passThreshold * 100)}%</p>
                <p>
                  {summary.hits} de {targets.length} notas ({run.counts.perfect} perfeitas,{" "}
                  {run.counts.good} boas), {missedTargets} não tocadas e {run.counts.miss} taps fora
                  de hora
                </p>
              </div>
            </div>
            {/* Revelação: o padrão real que foi tocado/reproduzido. */}
            <Notation tex={tex} />
          </>
        )}
      </div>

      <Deck label="Controles do Ditado">
        {stage === "listen" && (
          <>
            <Button look="primary" size="play" releaseFocus onClick={playListen}>
              <Icon name="play" size={28} />
              {listening ? "Tocando…" : "Ouvir"}
            </Button>
            <Button look="solid" size="play" releaseFocus onClick={startReproduce}>
              Pronto, vou reproduzir
            </Button>
            <BpmStepper
              bpm={bpm}
              onChange={(next) => {
                cancelListen(); // o que está tocando ficou no andamento antigo
                setBpm(next);
              }}
            />
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={metronome}
                onChange={(e) => setMetronome(e.target.checked)}
              />
              Metrônomo na reprodução
            </label>
          </>
        )}
        {stage === "run" && running && (
          <>
            <Button size="play" releaseFocus onClick={() => backToListen(false)}>
              <Icon name="stop" size={28} />
              Parar
            </Button>
            <Button
              look="primary"
              size="play"
              releaseFocus
              disabled={run.phase !== "playing"}
              className="flex-1"
              onClick={() => run.tap()}
            >
              Tocar (Espaço)
            </Button>
          </>
        )}
        {stage === "done" && (
          <>
            <Button size="play" releaseFocus onClick={() => backToListen(false)}>
              Tentar de novo
            </Button>
            <Button look="primary" size="play" releaseFocus onClick={() => backToListen(true)}>
              Novo ritmo
            </Button>
          </>
        )}
      </Deck>
    </>
  );
}
