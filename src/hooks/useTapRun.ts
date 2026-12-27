import { useEffect, useRef, useState } from "react";
import { audioContextTime, heardTime, playClick } from "../engine/audio-engine";
import {
  DEFAULT_WINDOWS,
  clickBeats,
  countTaps,
  isStrongClick,
  judgeTap,
  metronomeClickTimes,
  msPerBeat,
  type RhythmPattern,
  type TapCounts,
  type TapResult,
} from "../engine/rhythm-engine";

/**
 * Mecânica compartilhada de execução rítmica (Tap e Ditado), extraída 1:1 do TapMode:
 * count-in de cliques sempre audível, t0 no clock do AudioContext (fonte de verdade),
 * metrônomo opcional, loop de RAF, um único toque por nota (judgeTap),
 * auto-stop em durationMs + 300. Sons são agendados no relógio do áudio; cursor, toques e fim da
 * rodada seguem o que já se ouve (heardTime), para o atraso de um fone não virar erro. O chamador pluga o que é dele via callbacks: cursor da
 * partitura e logs de diagnóstico (Tap) entram por onFrame/onDiscardedTap/onTapResult.
 *
 * IMPORTANTE (sincronia do cursor): o hook NÃO chama api.play() em lugar nenhum — o player
 * do AlphaTab fica Paused e a linha segue exclusivamente o updatePosition disparado pelo
 * onFrame do chamador (fix validado dos bugs de drift do count-in / linha adiantada).
 */

export type TapRunPhase = "idle" | "countin" | "playing" | "done";

const FEEDBACK: Record<TapResult, string> = {
  perfect: "Perfeito!",
  good: "Bom",
  miss: "Errou",
  extra: "Toque a mais",
};
const LEAD_SEC = 0.15; // pequeno offset para não agendar cliques no passado

export interface TapRunStartArgs {
  pattern: RhythmPattern;
  /** Alvos (ms) já expandidos — expectedTapTimes do padrão. */
  targets: number[];
  durationMs: number;
  /** Cliques de count-in (1 compasso, na unidade da fórmula). */
  countInBeats: number;
  metronome: boolean;
}

export interface TapRunCallbacks {
  /** A cada frame com clock armado; elapsedMs é NEGATIVO durante o count-in. */
  onFrame?: (elapsedMs: number) => void;
  /** Tap engolido fora da fase playing (diagnóstico do Tap). */
  onDiscardedTap?: (wouldBeTapMs: number) => void;
  /** Resultado de cada tap classificado (log do Tap). */
  onTapResult?: (tapMs: number, result: TapResult, index: number) => void;
  /** Chamado em todo término (auto-stop ou manual) — ex.: pausar o staff. */
  onStop?: (finalPhase: TapRunPhase) => void;
}

export function useTapRun(callbacks: TapRunCallbacks = {}) {
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const [phase, setPhaseState] = useState<TapRunPhase>("idle");
  const [counts, setCounts] = useState<TapCounts>(() => countTaps(new Map()));
  const [feedback, setFeedback] = useState("");

  const phaseRef = useRef<TapRunPhase>("idle");
  const rafRef = useRef<number | null>(null);
  const t0Ref = useRef(0); // tempo (s) do contexto onde o padrão começa (após count-in)
  const judgedRef = useRef<Map<number, TapResult>>(new Map());
  const scheduledRef = useRef<OscillatorNode[]>([]);
  const targetsRef = useRef<number[]>([]);
  const durationMsRef = useRef(0);

  const setPhase = (p: TapRunPhase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };

  const stop = (finalPhase: TapRunPhase) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    for (const osc of scheduledRef.current) {
      try {
        osc.stop();
      } catch {
        /* já parado */
      }
    }
    scheduledRef.current = [];
    setPhase(finalPhase);
    cbRef.current.onStop?.(finalPhase);
  };

  /** Arma count-in + clock + loop. Retorna countInStart/t0 (s) pro log do chamador. */
  const start = (args: TapRunStartArgs): { countInStart: number; t0: number } => {
    judgedRef.current = new Map();
    setCounts(countTaps(judgedRef.current));
    setFeedback("");
    targetsRef.current = args.targets;
    durationMsRef.current = args.durationMs;

    const { timeSignature: ts } = args.pattern;
    const clickMs = msPerBeat(args.pattern.tempo) * clickBeats(ts);
    const countInStart = audioContextTime() + LEAD_SEC;
    const t0 = countInStart + (args.countInBeats * clickMs) / 1000;
    t0Ref.current = t0;

    // Count-in: sempre audível (independe do toggle do metrônomo).
    scheduledRef.current = [];
    for (let i = 0; i < args.countInBeats; i++) {
      scheduledRef.current.push(playClick(countInStart + (i * clickMs) / 1000, isStrongClick(i, ts)));
    }
    // Pulso do exercício: só se o metrônomo estiver ligado.
    if (args.metronome) {
      metronomeClickTimes(args.pattern).forEach((ct, i) => {
        scheduledRef.current.push(playClick(t0 + ct / 1000, isStrongClick(i, ts)));
      });
    }

    setPhase("countin");

    const loop = () => {
      const elapsed = (heardTime() - t0Ref.current) * 1000;
      cbRef.current.onFrame?.(elapsed);
      if (elapsed >= 0) {
        if (phaseRef.current !== "playing") setPhase("playing");
        if (elapsed >= durationMsRef.current + 300) {
          stop("done");
          return;
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return { countInStart, t0 };
  };

  const tap = () => {
    // A margem do acerto vale também para quem adianta a primeira nota, ainda na contagem.
    const tapMs = (heardTime() - t0Ref.current) * 1000;
    const firstNote = phaseRef.current === "countin" && tapMs >= -DEFAULT_WINDOWS.goodMs && targetsRef.current[0] === 0;
    // Depois do fim ainda se espera a última nota atrasada; o que passa disso já não é do trecho.
    const targets = targetsRef.current;
    const lastMs = Math.max(durationMsRef.current, targets[targets.length - 1] + DEFAULT_WINDOWS.goodMs);
    if ((phaseRef.current !== "playing" && !firstNote) || tapMs > lastMs) {
      cbRef.current.onDiscardedTap?.(tapMs);
      return;
    }
    const { result, index } = judgeTap(tapMs, targets, judgedRef.current);
    cbRef.current.onTapResult?.(tapMs, result, index);
    judgedRef.current.set(index, result);
    setCounts(countTaps(judgedRef.current));
    setFeedback(FEEDBACK[result]);
  };

  const tapRef = useRef(tap);
  tapRef.current = tap;

  // Tap por ESPAÇO (listener ligado uma vez; estado vem via refs).
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) tapRef.current(); // tecla segurada é um toque só
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Limpa RAF/cliques ao desmontar.
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      for (const osc of scheduledRef.current) {
        try {
          osc.stop();
        } catch {
          /* noop */
        }
      }
    };
  }, []);

  return { phase, counts, feedback, start, stop, tap };
}