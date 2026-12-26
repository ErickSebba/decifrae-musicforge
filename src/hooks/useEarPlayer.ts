import { useCallback, useEffect, useRef } from "react";
import { audioContext } from "../engine/audio-engine";
import type { BackingEvent } from "../engine/backing";
import { createBand, type Band } from "../engine/band";

const LEAD_SEC = 0.1;

/** Toca uma sequência curta com os sons da base. Tocar outra, ou sair da tela, cala a anterior. */
export function useEarPlayer() {
  const band = useRef<Band | null>(null);
  const sources = useRef<AudioScheduledSourceNode[]>([]);

  const stop = useCallback(() => {
    for (const source of sources.current) source.stop();
    sources.current = [];
    band.current?.dispose();
    band.current = null;
  }, []);

  /** Tempo dos eventos em segundos. */
  const play = useCallback(
    (events: readonly BackingEvent[]) => {
      stop();
      const ctx = audioContext();
      const current = createBand(ctx);
      band.current = current;
      const start = ctx.currentTime + LEAD_SEC;
      sources.current = events.flatMap((event) => current.play(event, start + event.beat, 1));
    },
    [stop]
  );

  useEffect(() => stop, [stop]);
  return { play, stop };
}
