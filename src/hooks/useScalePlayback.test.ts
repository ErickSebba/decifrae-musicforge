import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { scalePlaybackSchedule } from "../engine/theory-tex";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { useScalePlayback } from "./useScalePlayback";

/** Playback de escala: som, cursor e nota destacada andam pelo mesmo relógio. */

// Dó maior a 60 BPM (1 nota por segundo), escrita a partir de c3 → soa a partir de C2.
const SCHEDULE = scalePlaybackSchedule(["C", "D", "E", "F", "G", "A", "B"], 60, { startOctave: 3 });
const C2_TO_B2_MIDI = [36, 38, 40, 41, 43, 45, 47];

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
});
afterEach(uninstallFakeAudio);

function play(onFrame?: (ms: number) => void, onStop?: () => void) {
  const hook = renderHook(() => useScalePlayback({ onFrame, onStop }));
  act(() => hook.result.current.start(SCHEDULE));
  const t0 = audio.tones()[0].startsAt;
  return { ...hook, t0, advanceTo: (ms: number) => act(() => audio.advanceTo(t0 + ms / 1000)) };
}

describe("useScalePlayback", () => {
  it("agenda cada nota no tempo certo e uma oitava abaixo do escrito", () => {
    const { t0 } = play();
    const tones = audio.tones();
    expect(tones).toHaveLength(7);
    tones.forEach((tone, i) => {
      expect(tone.startsAt - t0).toBeCloseTo(i, 9);
      expect(tone.frequency).toBeCloseTo(440 * 2 ** ((C2_TO_B2_MIDI[i] - 69) / 12), 6);
    });
  });

  it("a nota destacada é a que está soando, e o cursor recebe o mesmo tempo", () => {
    let cursor = -1;
    const { result, advanceTo } = play((ms) => (cursor = ms));
    for (let i = 0; i < 7; i++) {
      advanceTo(i * 1000 + 500);
      expect(result.current.activeIndex).toBe(i);
      expect(cursor).toBeCloseTo(i * 1000 + 500, 6);
    }
  });

  it("antes da primeira nota o cursor espera em zero", () => {
    const frames: number[] = [];
    const { t0 } = play((ms) => frames.push(ms));
    act(() => audio.advanceTo(t0 / 2));
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.every((ms) => ms === 0)).toBe(true);
  });

  it("para sozinho depois da última nota", () => {
    const onStop = vi.fn();
    const { result, advanceTo } = play(undefined, onStop);
    advanceTo(6990);
    expect(result.current.playing).toBe(true);
    advanceTo(8000);
    expect(result.current).toMatchObject({ playing: false, activeIndex: null });
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("parar no meio silencia as notas que faltavam", () => {
    const { result, advanceTo } = play();
    advanceTo(1500);
    act(() => result.current.stop());
    expect(audio.tones().every((t) => t.cancelled)).toBe(true);
    expect(audio.pendingFrames()).toBe(0);
    expect(result.current).toMatchObject({ playing: false, activeIndex: null });
  });

  it("tocar de novo cancela o anterior: nunca dois sobrepostos", () => {
    const { result, advanceTo } = play();
    advanceTo(1500);
    act(() => result.current.start(SCHEDULE));
    const tones = audio.tones();
    expect(tones.slice(0, 7).every((t) => t.cancelled)).toBe(true);
    expect(tones.slice(7).some((t) => t.cancelled)).toBe(false);
    expect(audio.pendingFrames()).toBe(1);
  });

  it("sair da tela silencia tudo", () => {
    const { unmount } = play();
    unmount();
    expect(audio.tones().every((t) => t.cancelled)).toBe(true);
    expect(audio.pendingFrames()).toBe(0);
  });
});
