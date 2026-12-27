import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, renderHook } from "@testing-library/react";
import { expectedTapTimes, patternDurationMs, type RhythmPattern } from "../engine/rhythm-engine";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { useTapRun, type TapRunCallbacks } from "./useTapRun";

/** Mecânica rítmica compartilhada (Tap e Ditado), medida contra o relógio de áudio. */

// 60 BPM → 1 batida = 1 s: nota, pausa, nota, nota. Alvos em 0, 2 e 3 s.
const PATTERN: RhythmPattern = {
  tempo: 60,
  events: [{ beats: 1 }, { beats: 1, rest: true }, { beats: 1 }, { beats: 1 }],
};
const startArgs = (metronome: boolean) => ({
  pattern: PATTERN,
  targets: expectedTapTimes(PATTERN),
  durationMs: patternDurationMs(PATTERN),
  countInBeats: 4,
  metronome,
});

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
});
afterEach(uninstallFakeAudio);

function startRun(metronome = false, callbacks: TapRunCallbacks = {}) {
  const hook = renderHook(() => useTapRun(callbacks));
  let t0 = 0;
  act(() => {
    t0 = hook.result.current.start(startArgs(metronome)).t0;
  });
  const advanceTo = (ms: number) => act(() => audio.advanceTo(t0 + ms / 1000));
  const tapAt = (ms: number) => {
    advanceTo(ms);
    fireEvent.keyDown(window, { code: "Space" });
  };
  return { ...hook, t0, advanceTo, tapAt };
}

describe("agendamento", () => {
  it("count-in soa mesmo sem metrônomo, um clique por batida, terminando no início do ritmo", () => {
    const { t0 } = startRun(false);
    const starts = audio.clicks().map((c) => c.startsAt);
    expect(starts).toHaveLength(4);
    [4, 3, 2, 1].forEach((beatsBefore, i) => expect(starts[i]).toBeCloseTo(t0 - beatsBefore, 9));
  });

  it("com metrônomo, os pulsos caem nas batidas do ritmo, inclusive na pausa", () => {
    const { t0 } = startRun(true);
    const pulses = audio.clicks().slice(4).map((c) => c.startsAt - t0);
    expect(pulses).toHaveLength(4);
    [0, 1, 2, 3].forEach((beat, i) => expect(pulses[i]).toBeCloseTo(beat, 9));
  });
});

describe("avaliação dos toques", () => {
  it("até 50 ms é perfeito, até 120 ms é bom, além disso é erro", () => {
    const { result, tapAt } = startRun();
    tapAt(40);
    expect(result.current.feedback).toBe("Perfeito!");
    tapAt(1900); // 100 ms adiantado
    expect(result.current.feedback).toBe("Bom");
    tapAt(3150);
    expect(result.current.feedback).toBe("Errou");
    expect(result.current.counts).toEqual({ perfect: 1, good: 1, miss: 1, extra: 0 });
  });

  it("tocar de novo na vez da nota anula o acerto, e a tela avisa", () => {
    const { result, tapAt } = startRun();
    tapAt(10);
    expect(result.current.counts.perfect).toBe(1);
    tapAt(30);
    expect(result.current.counts).toEqual({ perfect: 0, good: 0, miss: 0, extra: 1 });
    expect(result.current.feedback).toBe("Toque a mais");
  });

  it("toque depois do fim do trecho não estraga a última nota", () => {
    const { result, tapAt } = startRun();
    tapAt(3000);
    tapAt(4100);
    expect(result.current.counts).toEqual({ perfect: 1, good: 0, miss: 0, extra: 0 });
  });

  it("tocar na pausa é erro", () => {
    const { result, tapAt } = startRun();
    tapAt(1000);
    expect(result.current.counts).toEqual({ perfect: 0, good: 0, miss: 1, extra: 0 });
  });

  it("primeira nota um pouco adiantada, ainda na contagem, vale", () => {
    const { result, tapAt } = startRun();
    tapAt(-30);
    expect(result.current.counts).toEqual({ perfect: 1, good: 0, miss: 0, extra: 0 });
    tapAt(20); // o alvo já foi usado
    expect(result.current.counts.extra).toBe(1);
  });

  it("toque durante a contagem não conta", () => {
    const { result, tapAt } = startRun();
    tapAt(-2000);
    expect(result.current.phase).toBe("countin");
    expect(result.current.counts).toEqual({ perfect: 0, good: 0, miss: 0, extra: 0 });
  });
});

describe("tecla segurada", () => {
  it("conta um toque só e continua sem rolar a página", () => {
    const { result, tapAt, advanceTo } = startRun();
    tapAt(10);
    for (const ms of [200, 1000, 2000]) {
      advanceTo(ms);
      // fireEvent devolve false quando o padrão do navegador foi cancelado.
      expect(fireEvent.keyDown(window, { code: "Space", repeat: true })).toBe(false);
    }
    expect(result.current.counts).toEqual({ perfect: 1, good: 0, miss: 0, extra: 0 });
    tapAt(2010); // soltou e apertou de novo
    expect(result.current.counts.perfect).toBe(2);
  });
});

describe("atraso da saída de som (fone sem fio)", () => {
  it("quem toca junto do que ouve acerta, da primeira à última nota", () => {
    audio.setLatency(0.35);
    const { result, tapAt, advanceTo } = startRun();
    const targets = expectedTapTimes(startArgs(false).pattern);
    for (const ms of targets) tapAt(ms + 350);
    expect(result.current.counts).toEqual({ perfect: targets.length, good: 0, miss: 0, extra: 0 });
    advanceTo(4000 + 300 + 340);
    expect(result.current.phase).toBe("playing"); // o fim espera o som terminar
    advanceTo(4000 + 300 + 370);
    expect(result.current.phase).toBe("done");
  });

  it("o cursor e os toques descartados usam o mesmo tempo", () => {
    audio.setLatency(0.2);
    let elapsed = NaN;
    const onDiscardedTap = vi.fn();
    const { tapAt } = startRun(false, { onFrame: (ms) => (elapsed = ms), onDiscardedTap });
    tapAt(-1000);
    expect(elapsed).toBeCloseTo(-1200, 6);
    expect(onDiscardedTap.mock.calls[0][0]).toBeCloseTo(-1200, 6);
  });
});

describe("ciclo de vida", () => {
  it("contagem → tocando → concluído sozinho, só depois do fim do ritmo", () => {
    const onStop = vi.fn();
    const { result, advanceTo } = startRun(false, { onStop });
    expect(result.current.phase).toBe("countin");
    advanceTo(10);
    expect(result.current.phase).toBe("playing");
    advanceTo(4000);
    expect(result.current.phase).toBe("playing");
    advanceTo(5000);
    expect(result.current.phase).toBe("done");
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(audio.pendingFrames()).toBe(0);
  });

  it("o tempo entregue ao cursor é o do relógio de áudio, negativo na contagem", () => {
    let elapsed = NaN;
    const { advanceTo } = startRun(false, { onFrame: (ms) => (elapsed = ms) });
    advanceTo(-1000);
    expect(elapsed).toBeCloseTo(-1000, 6);
    advanceTo(2500);
    expect(elapsed).toBeCloseTo(2500, 6);
  });

  it("parar cancela tudo que estava agendado", () => {
    const { result, advanceTo } = startRun(true);
    advanceTo(500);
    act(() => result.current.stop("idle"));
    expect(audio.sounds.every((s) => s.cancelled)).toBe(true);
    expect(audio.pendingFrames()).toBe(0);
  });

  it("sair da tela cancela os sons e solta a tecla ESPAÇO", () => {
    const { unmount } = startRun(true);
    unmount();
    expect(audio.sounds.every((s) => s.cancelled)).toBe(true);
    expect(audio.pendingFrames()).toBe(0);
    // Com o ouvinte ativo o ESPAÇO é capturado (preventDefault → fireEvent devolve false).
    expect(fireEvent.keyDown(window, { code: "Space", cancelable: true })).toBe(true);
  });

  it("recomeçar zera as contagens", () => {
    const { result, tapAt } = startRun();
    tapAt(10);
    expect(result.current.counts.perfect).toBe(1);
    act(() => {
      result.current.stop("idle");
      result.current.start(startArgs(false));
    });
    expect(result.current.counts).toEqual({ perfect: 0, good: 0, miss: 0, extra: 0 });
  });
});
