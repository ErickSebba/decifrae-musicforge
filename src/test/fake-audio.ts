import { vi } from "vitest";
import { resetAudioContext } from "../engine/audio-engine";

/**
 * Relógio de áudio falso (auxiliar de teste). Substitui `AudioContext` e
 * `requestAnimationFrame`: o tempo só anda quando o teste manda, e todo som agendado
 * fica registrado. O audio-engine REAL roda por cima, então as asserções falam do que
 * o usuário ouviria (tipo, frequência e instante), não de chamadas internas.
 */

export interface FakeSound {
  /** Clique (onda quadrada), nota (qualquer outra onda) ou ruído (caixa e chimbal). */
  kind: "click" | "tone" | "noise";
  frequency: number;
  startsAt: number;
  /** true se foi interrompido por um stop() imediato (sem instante agendado). */
  cancelled: boolean;
}

export interface FakeAudio {
  sounds: FakeSound[];
  clicks: () => FakeSound[];
  tones: () => FakeSound[];
  now: () => number;
  /** Atraso entre o relógio do áudio e o que sai na caixa (fone sem fio). */
  setLatency: (sec: number) => void;
  /** Avança o relógio até `sec`, disparando um quadro de animação a cada 10 ms. */
  advanceTo: (sec: number) => void;
  pendingFrames: () => number;
}

const STEP_SEC = 0.01;

export function installFakeAudio(): FakeAudio {
  resetAudioContext();
  let now = 0;
  let latency = 0;
  const sounds: FakeSound[] = [];
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrameId = 1;

  class FakeOscillator {
    type = "sine";
    onended: (() => void) | null = null;
    frequency = {
      setValueAtTime: (hz: number) => (this.hz = hz),
      exponentialRampToValueAtTime() {},
    };
    private hz = 0;
    private sound: FakeSound | null = null;
    connect() {}
    start(at: number) {
      this.sound = {
        kind: this.type === "square" ? "click" : "tone",
        frequency: this.hz,
        startsAt: at,
        cancelled: false,
      };
      sounds.push(this.sound);
    }
    stop(at?: number) {
      if (at === undefined && this.sound) this.sound.cancelled = true;
    }
  }

  const param = () => ({
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    exponentialRampToValueAtTime() {},
    cancelScheduledValues() {},
  });
  class FakeNoise {
    buffer = null;
    onended: (() => void) | null = null;
    private sound: FakeSound | null = null;
    connect() {}
    start(at: number) {
      this.sound = { kind: "noise", frequency: 0, startsAt: at, cancelled: false };
      sounds.push(this.sound);
    }
    stop(at?: number) {
      if (at === undefined && this.sound) this.sound.cancelled = true;
    }
  }

  class FakeAudioContext {
    state = "running";
    sampleRate = 100;
    destination = {};
    get currentTime() {
      return now;
    }
    get outputLatency() {
      return latency;
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
    createOscillator() {
      return new FakeOscillator();
    }
    createGain() {
      return { gain: param(), connect() {} };
    }
    createBiquadFilter() {
      return { type: "", frequency: param(), connect() {} };
    }
    createDynamicsCompressor() {
      return { threshold: param(), ratio: param(), connect() {}, disconnect() {} };
    }
    createBuffer(_channels: number, length: number) {
      return { getChannelData: () => new Float32Array(length) };
    }
    createBufferSource() {
      return new FakeNoise();
    }
  }

  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(nextFrameId, cb);
    return nextFrameId++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));

  const flushFrame = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const cb of pending) cb(now * 1000);
  };

  return {
    sounds,
    clicks: () => sounds.filter((s) => s.kind === "click"),
    tones: () => sounds.filter((s) => s.kind === "tone"),
    now: () => now,
    setLatency: (sec) => (latency = sec),
    advanceTo(sec) {
      while (now < sec) {
        now = Math.min(sec, now + STEP_SEC);
        flushFrame();
      }
    },
    pendingFrames: () => frames.size,
  };
}

export function uninstallFakeAudio() {
  resetAudioContext();
  vi.unstubAllGlobals();
}
