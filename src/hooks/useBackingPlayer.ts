import { useEffect, useRef, useState } from "react";
import { audioContext } from "../engine/audio-engine";
import { createBand, type Band, type BandPart } from "../engine/band";
import { countInBeats, type Backing } from "../engine/backing";
import type { TimeSignature } from "../engine/rhythm-engine";

/**
 * Toca a base (etapa 2b) com contagem e repetição. Mesma regra do resto do app: o relógio é o
 * AudioContext e o quadro de animação só desenha. Os sons são agendados aos poucos, porque a
 * música pode ser longa e repetir sem fim. O timer mantém o agendamento com a janela
 * minimizada, quando os quadros param.
 */

const LEAD_SEC = 0.15;
const LOOKAHEAD_SEC = 1.5; // timers de janela oculta chegam a disparar só 1 vez por segundo
const TICK_MS = 100;

export interface StartOptions {
  backing: Backing;
  timeSignature: TimeSignature;
  secPerBeat: number;
  loop: boolean;
  /** Onde começar, em semínimas. */
  fromBeat?: number;
  countIn?: boolean;
}

interface Run extends StartOptions {
  /** Instante em que a posição 0 da primeira volta soaria. */
  origin: number;
  /** Próximo evento a agendar: volta e posição na lista. */
  lap: number;
  next: number;
  countStart: number;
  firstBeat: number;
  /** Onde parar quando não repete: o fim da volta atual. */
  endBeat: number;
}

export interface PlayerPosition {
  /** Tempo da contagem (1, 2, 3…); 0 = a música já começou. */
  count: number;
  /** Posição do acorde na música inteira; null na contagem. */
  chordIndex: number | null;
}

const IDLE: PlayerPosition = { count: 0, chordIndex: null };

/** `onFrame` recebe a cada quadro o tempo dentro do trecho, em semínimas; null = contagem ou parado. */
export function useBackingPlayer(onFrame?: (beat: number | null) => void) {
  const frameCallback = useRef(onFrame);
  useEffect(() => {
    frameCallback.current = onFrame;
  });
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(IDLE);
  const run = useRef<Run | null>(null);
  const band = useRef<Band | null>(null);
  const muted = useRef<Record<BandPart, boolean>>({ chord: false, bass: false, drums: false });
  const sources = useRef(new Set<AudioScheduledSourceNode>());
  const frame = useRef(0);
  const timer = useRef(0);

  const silence = () => {
    cancelAnimationFrame(frame.current);
    window.clearInterval(timer.current);
    for (const source of sources.current) {
      source.onended = null;
      source.stop();
    }
    sources.current.clear();
    band.current?.dispose();
    band.current = null;
    run.current = null;
  };

  const stop = () => {
    silence();
    setPlaying(false);
    setPosition(IDLE);
    frameCallback.current?.(null);
  };

  const keep = (nodes: AudioScheduledSourceNode[]) => {
    for (const node of nodes) {
      sources.current.add(node);
      node.onended = () => sources.current.delete(node);
    }
  };

  const schedule = (r: Run, now: number) => {
    const { events, totalBeats } = r.backing;
    for (;;) {
      if (r.next === events.length) {
        if (!r.loop) return;
        r.next = 0;
        r.lap++;
      }
      const event = events[r.next];
      const at = r.origin + (r.lap * totalBeats + event.beat) * r.secPerBeat;
      if (at > now + LOOKAHEAD_SEC) return;
      // Voltou de uma suspensão: o que já passou não toca atrasado, tudo de uma vez.
      if (at >= now - 0.05) keep(band.current!.play(event, Math.max(at, now), r.secPerBeat));
      r.next++;
    }
  };

  const tick = () => {
    const r = run.current;
    if (!r) return;
    const now = audioContext().currentTime;
    schedule(r, now);
    const beat = (now - r.origin) / r.secPerBeat;
    if (!r.loop && beat >= r.endBeat) {
      stop();
      return;
    }
    let next: PlayerPosition;
    if (beat < r.firstBeat) {
      const elapsed = (now - r.countStart) / r.secPerBeat;
      const count = countInBeats(r.timeSignature).filter((b) => b <= elapsed).length;
      // Sem contagem (pulo de acorde), só falta o instante até o som sair.
      next = { count: r.countIn === false ? 0 : Math.max(1, count), chordIndex: null };
      frameCallback.current?.(null);
    } else {
      const inLap = beat % r.backing.totalBeats;
      const chord = r.backing.chords.find((c) => inLap >= c.start && inLap < c.end);
      next = { count: 0, chordIndex: chord?.index ?? null };
      frameCallback.current?.(inLap);
    }
    setPosition((p) => (p.count === next.count && p.chordIndex === next.chordIndex ? p : next));
  };

  const start = (options: StartOptions) => {
    silence();
    if (options.backing.totalBeats === 0) return;
    const { backing, timeSignature, secPerBeat, fromBeat = 0, countIn = true } = options;
    const ctx = audioContext();
    band.current = createBand(ctx);
    for (const part of ["chord", "bass", "drums"] as const) {
      if (muted.current[part]) band.current.setMuted(part, true);
    }
    const countStart = ctx.currentTime + LEAD_SEC;
    const clicks = countIn ? countInBeats(timeSignature) : [];
    clicks.forEach((b, i) => keep(band.current!.click(countStart + b * secPerBeat, i === 0)));
    const lead = countIn ? (timeSignature.count * 4) / timeSignature.unit : 0;
    const first = backing.events.findIndex((e) => e.beat >= fromBeat);
    run.current = {
      ...options,
      origin: countStart + (lead - fromBeat) * secPerBeat,
      lap: 0,
      next: first === -1 ? backing.events.length : first,
      countStart,
      firstBeat: fromBeat,
      endBeat: backing.totalBeats,
    };
    setPlaying(true);
    tick();
    const loop = () => {
      tick();
      if (run.current) frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    timer.current = window.setInterval(tick, TICK_MS);
  };

  /** Ligar ou desligar a repetição vale na hora; desligada, para no fim desta volta. */
  const setLoop = (loop: boolean) => {
    const r = run.current;
    if (!r) return;
    const beat = Math.max(0, (audioContext().currentTime - r.origin) / r.secPerBeat);
    r.loop = loop;
    r.endBeat = (Math.floor(beat / r.backing.totalBeats) + 1) * r.backing.totalBeats;
  };

  const setMuted = (part: BandPart, value: boolean) => {
    muted.current[part] = value;
    band.current?.setMuted(part, value);
  };

  /** Toca uma nota do baixo agora, com o som da base, até ser solta. Vale também parado. */
  const press = (midi: number): (() => void) => {
    band.current ??= createBand(audioContext());
    const { source, release } = band.current.hold(midi);
    keep([source]);
    return release;
  };

  /**
   * Tempo que o usuário está OUVINDO agora, em semínimas; negativo na contagem, null parado. O som
   * sai da caixa um pouco depois do relógio do áudio, e quem toca segue o que ouve.
   */
  const heardBeat = (): number | null => {
    const r = run.current;
    if (!r) return null;
    const ctx = audioContext();
    return (ctx.currentTime - (ctx.outputLatency || 0) - r.origin) / r.secPerBeat;
  };

  useEffect(() => silence, []);

  return { playing, position, start, stop, setLoop, setMuted, press, heardBeat };
}
