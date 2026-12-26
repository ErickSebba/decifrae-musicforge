import { useEffect, useMemo, useRef, useState } from "react";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";
import { BeatDots, Button, Deck, Dot, Icon, TapFeedback } from "./ui";
import {
  beatsPerBar,
  expectedTapTimes,
  msPerBeat,
  patternDurationMs,
} from "../engine/rhythm-engine";
import { FIGURE_LABELS, generateLevelPass } from "../engine/rhythm-generator";
import {
  computeSummary,
  levelToPattern,
  levelToTex,
  type LevelSummary,
  type TapLevel,
} from "../engine/levels";
import { useTapRun } from "../hooks/useTapRun";
import { useAppStore } from "../store/useAppStore";

const BPM_MIN = 40;
const BPM_MAX = 200;
const BPM_PRESETS = [60, 80, 100, 120];
const BPM_STEP = 5;

const clampBpm = (v: number) => Math.min(BPM_MAX, Math.max(BPM_MIN, v));

interface TapModeProps {
  level: TapLevel;
  /** Presente só quando o próximo nível existe E está desbloqueado (o pai decide). */
  onNextLevel?: () => void;
  /** Chamado a cada exercício CONCLUÍDO (fase done) — o pai persiste o resultado. */
  onFinished?: (summary: LevelSummary) => void;
  /** Avisa a página quando a execução começa/termina (ela recolhe o que não é para tocar). */
  onRunningChange?: (running: boolean) => void;
}

export function TapMode({ level, onNextLevel, onFinished, onRunningChange }: TapModeProps) {
  const staffRef = useRef<RhythmStaffHandle>(null);

  const [ready, setReady] = useState(false);
  const [metronome, setMetronome] = useState(true);
  const [bpm, setBpm] = useState(level.suggestedBpm);
  // Texto em digitação no campo de BPM: só vira BPM quando está na faixa (ou ao sair do campo).
  const [bpmDraft, setBpmDraft] = useState<string | null>(null);
  // Tempo do compasso, 1-based, só para o contador visual (0 = apagado). Deriva do mesmo
  // elapsed que move o cursor; não participa de relógio nem de classificação.
  const [beat, setBeat] = useState(0);
  const lastBeatRef = useRef(0);

  // Passada do gerador (3c-1): nasce no mount e é re-sorteada a CADA start() — Iniciar e
  // Repetir são tentativas novas, logo padrões novos.
  const [passEvents, setPassEvents] = useState(() => generateLevelPass(level));

  // Count-in de 1 compasso na fórmula do nível (4 cliques em 4/4, 3 em 3/4).
  const countInBeats = beatsPerBar(level.timeSignature);

  // Tudo derivado do MESMO nível+passada+bpm, sobre o padrão JÁ EXPANDIDO (loop×repeats) —
  // tex, alvos, duração e metrônomo cobrem todas as repetições de forma coerente.
  const clef = useAppStore((s) => s.clef);
  const pattern = useMemo(() => levelToPattern(level, passEvents, bpm), [level, passEvents, bpm]);
  const tex = useMemo(
    () => levelToTex(level, passEvents, bpm, clef),
    [level, passEvents, bpm, clef]
  );
  const targets = useMemo(() => expectedTapTimes(pattern), [pattern]);

  // Mecânica (count-in, clock, taps) no hook compartilhado com o Ditado; o que é do Tap —
  // o cursor da partitura — entra pelos callbacks. (Regressão da extração pro useTapRun
  // validada manualmente: count-in sem drift, linha/retângulo sincronizados, 1º compasso conta.)
  const run = useTapRun({
    onFrame: (elapsed) => {
      const beatIndex = Math.floor(elapsed / msPerBeat(bpm));
      const shown = beatIndex < -countInBeats ? 0 : ((beatIndex + countInBeats) % countInBeats) + 1;
      if (shown !== lastBeatRef.current) {
        lastBeatRef.current = shown;
        setBeat(shown);
      }
      if (elapsed < 0) {
        staffRef.current?.updatePosition(0); // cursor parado no início durante o count-in
        return;
      }
      staffRef.current?.updatePosition(elapsed);
    },
    onStop: () => {
      lastBeatRef.current = 0;
      setBeat(0);
      staffRef.current?.pause();
    },
  });

  const start = () => {
    // Tentativa nova = padrão novo (3c-1). Tudo desta tentativa deriva da passada gerada
    // AQUI (síncrono): o setPassEvents só re-renderiza a partitura — o clock e os alvos não
    // dependem do render (o desenho pode chegar frames depois, durante o count-in).
    const newPass = generateLevelPass(level);
    const newPattern = levelToPattern(level, newPass, bpm);
    const newTargets = expectedTapTimes(newPattern);
    const newDurationMs = patternDurationMs(newPattern);
    setPassEvents(newPass);

    run.start({
      pattern: newPattern,
      targets: newTargets,
      durationMs: newDurationMs,
      countInBeats,
      metronome,
    });
  };

  // Ao CONCLUIR um exercício (fase done — "Parar" vai pra idle e não passa aqui), entrega o
  // resumo pro pai persistir. "Repetir" + nova conclusão dispara de novo (attempts_count
  // deve contar toda tentativa concluída).
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  useEffect(() => {
    if (run.phase !== "done") return;
    onFinishedRef.current?.(computeSummary(run.counts, targets.length, level.passThreshold));
    // counts/targets/level são estáveis enquanto phase === "done" (BPM/nível travados na
    // execução) — o efeito só dispara na transição de fase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.phase]);

  const { phase, counts, feedback } = run;
  const running = phase === "countin" || phase === "playing";

  useEffect(() => {
    onRunningChange?.(running);
    return () => onRunningChange?.(false);
  }, [running, onRunningChange]);

  const changeBpm = (next: number) => {
    setBpmDraft(null);
    setBpm(clampBpm(next));
  };

  // Alvo consumido <=> tap perfect/good, então "não tocadas" deriva das contagens.
  const missedTargets = targets.length - (counts.perfect + counts.good);
  const summary =
    phase === "done" ? computeSummary(counts, targets.length, level.passThreshold) : null;

  // Ficam à vista durante a execução (mostram o andamento), mas travados.
  const presets = (
    <div className="flex gap-1" role="group" aria-label="BPM pronto">
      {BPM_PRESETS.map((preset) => (
        <Button
          key={preset}
          look={bpm === preset ? "solid" : "bare"}
          aria-pressed={bpm === preset}
          className="px-2.5"
          releaseFocus
          disabled={running}
          onClick={() => changeBpm(preset)}
        >
          {preset}
        </Button>
      ))}
    </div>
  );

  return (
    <>
      <div className="flex flex-col gap-4 pb-6">
        {/* Painel de estado: uma coisa por vez, em tamanho de placa. */}
        {summary ? (
          <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4" role="status">
            <p
              className={`flex items-center gap-2 text-4xl font-bold ${summary.passed ? "text-good" : "text-bad"}`}
            >
              <Icon name={summary.passed ? "check" : "close"} size={32} />
              {`${summary.passed ? "Passou!" : "Não passou:"} ${Math.round(summary.ratio * 100)}%`}
            </p>
            <div className="min-w-60 flex-1 text-sm text-fg-soft">
              <p>Mínimo para passar: {Math.round(level.passThreshold * 100)}%</p>
              <p>
                {summary.hits} de {targets.length} notas ({counts.perfect} perfeitas, {counts.good}{" "}
                boas), {missedTargets} não tocadas e {counts.miss} taps fora de hora
              </p>
            </div>
            <div className="flex gap-2">
              <Button look="line" releaseFocus onClick={start}>
                Repetir
              </Button>
              {onNextLevel && (
                <Button look="solid" releaseFocus onClick={onNextLevel}>
                  Próximo nível
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex min-h-14 flex-wrap items-center gap-x-6 gap-y-3">
            <BeatDots count={countInBeats} active={beat} />
            <div className="min-w-48 flex-1">
              {phase === "idle" && (
                <h3 className="text-lg font-bold">
                  Modo Tap · {level.name}
                  <span className="block text-sm font-normal text-fg-soft">
                    Figuras: {level.vocabulary.map((f) => FIGURE_LABELS[f]).join(", ")}
                    {level.structure.type === "loop" &&
                      `. O trecho repete ${level.structure.repeats} vezes`}
                  </span>
                </h3>
              )}
              {phase === "countin" && <span className="text-3xl font-semibold">Contagem…</span>}
              {phase === "playing" && feedback && <TapFeedback feedback={feedback} />}
            </div>
            <dl className="flex gap-5">
              {(
                [
                  { label: "Perfeito", value: counts.perfect, dot: "full", color: "text-good" },
                  { label: "Bom", value: counts.good, dot: "half", color: "text-fg" },
                  { label: "Errou", value: counts.miss, dot: "empty", color: "text-bad" },
                ] as const
              ).map((item) => (
                <div key={item.label}>
                  <dt className="flex items-center gap-1.5 text-xs text-fg-soft">
                    <Dot state={item.dot} className={item.color} />
                    {item.label}
                  </dt>
                  <dd className="text-xl font-semibold">{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        <RhythmStaff ref={staffRef} tex={tex} live={running} onReady={() => setReady(true)} />
      </div>

      <Deck label="Controles do Tap">
        <Button
          look={running ? "line" : "primary"}
          size="play"
          releaseFocus // sem foco → Espaço não reativa este botão (vira só tap)
          disabled={!ready}
          onClick={() => {
            if (running) run.stop("idle");
            else start();
          }}
        >
          <Icon name={running ? "stop" : "play"} size={28} />
          {running ? "Parar" : "Iniciar"}
        </Button>

        {running ? (
          <>
            <Button
              look="primary"
              size="play"
              releaseFocus // evita duplo-tap via Espaço no botão focado
              disabled={phase !== "playing"}
              className="flex-1"
              onClick={() => run.tap()}
            >
              Tocar (Espaço)
            </Button>
            {presets}
          </>
        ) : (
          /* BPM: recalcula tex/alvos/metrônomo do mesmo tempo. Só muda entre exercícios. */
          <div className="flex flex-1 flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-1.5">
              <Button
                size="icon"
                className="min-h-control min-w-control"
                aria-label={`Diminuir ${BPM_STEP} BPM`}
                releaseFocus
                onClick={() => changeBpm(bpm - BPM_STEP)}
              >
                <Icon name="minus" />
              </Button>
              <label className="flex items-baseline gap-1.5">
                <input
                  type="number"
                  min={BPM_MIN}
                  max={BPM_MAX}
                  value={bpmDraft ?? bpm}
                  onChange={(e) => {
                    setBpmDraft(e.target.value);
                    const v = Number(e.target.value);
                    if (v >= BPM_MIN && v <= BPM_MAX) setBpm(v);
                  }}
                  onBlur={() => {
                    if (bpmDraft !== null && bpmDraft.trim() !== "") changeBpm(Number(bpmDraft));
                    else setBpmDraft(null);
                  }}
                  className="field field-number w-20 text-center text-2xl font-semibold"
                />
                <span className="text-sm text-fg-soft">BPM</span>
              </label>
              <Button
                size="icon"
                className="min-h-control min-w-control"
                aria-label={`Aumentar ${BPM_STEP} BPM`}
                releaseFocus
                onClick={() => changeBpm(bpm + BPM_STEP)}
              >
                <Icon name="plus" />
              </Button>
            </div>
            {presets}
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={metronome}
                onChange={(e) => setMetronome(e.target.checked)}
              />
              Metrônomo
            </label>
          </div>
        )}
      </Deck>
    </>
  );
}
