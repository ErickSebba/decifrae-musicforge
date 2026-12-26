/**
 * Sons da base (etapa 2a): acorde, baixo e bateria sintetizados. Recebe qualquer
 * BaseAudioContext, então o mesmo código toca ao vivo e pode ser medido em OfflineAudioContext.
 *
 * Volume: a soma dos picos de todas as partes fica abaixo de 1 e um compressor segura o resto,
 * para não distorcer.
 */

import type { BackingEvent } from "./backing";

export type BandPart = "chord" | "bass" | "drums";

const PEAK = { chord: 0.2, bass: 0.26, kick: 0.3, snare: 0.14, hat: 0.035, click: 0.2 };
const FLOOR = 0.0001;
/** Nota segurada: some sozinha depois deste tempo, como a corda. */
const HOLD_SEC = 6;

const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export interface Band {
  /** Agenda um evento; devolve as fontes, para cancelar. */
  play: (event: BackingEvent, at: number, secPerBeat: number) => AudioScheduledSourceNode[];
  /** Nota do baixo que soa até ser solta; devolve a fonte e como soltar. */
  hold: (midi: number) => { source: AudioScheduledSourceNode; release: () => void };
  click: (at: number, accent: boolean) => AudioScheduledSourceNode[];
  setMuted: (part: BandPart, muted: boolean) => void;
  dispose: () => void;
}

export function createBand(ctx: BaseAudioContext): Band {
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -9;
  master.ratio.value = 6;
  master.connect(ctx.destination);
  const bus = () => {
    const gain = ctx.createGain();
    gain.connect(master);
    return gain;
  };
  const buses = { chord: bus(), bass: bus(), drums: bus(), click: bus() };

  // Ruído curto reaproveitado pela caixa e pelo chimbal.
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.25), ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  /** Volume que sobe em `attack`, segura e some até `end`, sem estalo nas pontas. */
  const envelope = (out: AudioNode, at: number, attack: number, peak: number, sustain: number, end: number) => {
    const gain = ctx.createGain();
    // O ganho nasce em 1: sem isto, a amostra na fração antes de `at` sai inteira e estala.
    gain.gain.value = FLOOR;
    gain.gain.setValueAtTime(FLOOR, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + attack);
    if (sustain > at + attack) gain.gain.exponentialRampToValueAtTime(peak * 0.6, sustain);
    gain.gain.exponentialRampToValueAtTime(FLOOR, end);
    gain.connect(out);
    return gain;
  };
  const filter = (type: BiquadFilterType, hz: number, out: AudioNode) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.connect(out);
    return node;
  };
  const oscillator = (type: OscillatorType, hz: number, at: number, end: number, out: AudioNode) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, at);
    osc.connect(out);
    osc.start(at);
    osc.stop(end);
    return osc;
  };
  /** Nota com sustentação, que termina um pouco antes da próxima. */
  const note = (type: OscillatorType, midi: number, at: number, seconds: number, peak: number, cutoff: number, out: AudioNode) => {
    const end = at + Math.max(0.08, seconds - 0.02);
    const release = Math.min(0.12, seconds / 3);
    const shaped = filter("lowpass", cutoff, envelope(out, at, 0.012, peak, end - release, end));
    return oscillator(type, midiToHz(midi), at, end, shaped);
  };
  const burst = (type: BiquadFilterType, hz: number, at: number, seconds: number, peak: number) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.connect(filter(type, hz, envelope(buses.drums, at, 0.002, peak, 0, at + seconds)));
    source.start(at);
    source.stop(at + seconds);
    return source;
  };

  return {
    play(event, at, secPerBeat) {
      if (event.part === "chord") {
        const peak = PEAK.chord / event.midis.length;
        return event.midis.map((m) => note("triangle", m, at, event.beats * secPerBeat, peak, 1800, buses.chord));
      }
      if (event.part === "bass") {
        return [note("sawtooth", event.midi, at, event.beats * secPerBeat, PEAK.bass, 420, buses.bass)];
      }
      if (event.hit === "kick") {
        const osc = oscillator("sine", 120, at, at + 0.2, envelope(buses.drums, at, 0.004, PEAK.kick, 0, at + 0.2));
        osc.frequency.exponentialRampToValueAtTime(45, at + 0.09);
        return [osc];
      }
      return event.hit === "snare"
        ? [burst("bandpass", 1900, at, 0.16, PEAK.snare)]
        : [burst("highpass", 7000, at, 0.045, PEAK.hat)];
    },
    hold(midi) {
      const at = ctx.currentTime;
      const longest = at + HOLD_SEC;
      const gain = envelope(buses.bass, at, 0.006, PEAK.bass, longest - 0.12, longest);
      const source = oscillator("sawtooth", midiToHz(midi), at, longest, filter("lowpass", 420, gain));
      return {
        source,
        release() {
          const now = Math.max(ctx.currentTime, at + 0.08); // toque muito curto ainda se ouve
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(FLOOR, now, 0.03);
          source.stop(now + 0.2);
        },
      };
    },
    click(at, accent) {
      const out = envelope(buses.click, at, 0.004, PEAK.click, 0, at + 0.06);
      return [oscillator("square", accent ? 1800 : 1200, at, at + 0.07, out)];
    },
    setMuted(part, muted) {
      buses[part].gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.015);
    },
    dispose() {
      master.disconnect();
    },
  };
}
