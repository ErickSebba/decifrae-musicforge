import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildBacking } from "../engine/backing";
import { parseChordSheet } from "../engine/chord-sheet";
import { buildSongChart } from "../engine/song-chart";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { useBackingPlayer } from "./useBackingPlayer";

const FOUR = { count: 4, unit: 4 };
const backing = buildBacking(buildSongChart(parseChordSheet("G  D"), FOUR), FOUR);
let audio: FakeAudio;
beforeEach(() => (audio = installFakeAudio()));
afterEach(uninstallFakeAudio);

// 1 semínima = 0,5 s: contagem de 0,15 a 2,15 s; música de 2,15 a 6,15 s.
const options = { backing, timeSignature: FOUR, secPerBeat: 0.5, loop: false };
const G1 = 48.999;
const near = (hz: number) => (s: { frequency: number }) => Math.abs(s.frequency - hz) < 0.1;

function setup(extra = {}) {
  const hook = renderHook(() => useBackingPlayer());
  act(() => hook.result.current.start({ ...options, ...extra }));
  const to = (sec: number) => act(() => audio.advanceTo(sec));
  return { ...hook, to, now: () => hook.result.current };
}

describe("tocar a base", () => {
  it("conta um compasso, toca no tempo e para no fim", () => {
    const { to, now } = setup();
    expect(audio.clicks().map((c) => +c.startsAt.toFixed(2))).toEqual([0.15, 0.65, 1.15, 1.65]);
    to(1.3);
    expect(now().position).toEqual({ count: 3, chordIndex: null });
    to(2.3);
    expect(now().position).toEqual({ count: 0, chordIndex: 0 });
    to(4.3);
    expect(now().position.chordIndex).toBe(1);
    expect(audio.tones().filter(near(G1)).map((s) => +s.startsAt.toFixed(2))).toEqual([2.15, 3.15]);
    to(6.3);
    expect(now().playing).toBe(false);
    expect(audio.pendingFrames()).toBe(0);
  });

  it("repete sem buraco nem atraso", () => {
    const { to, now } = setup({ loop: true });
    to(11);
    expect(audio.tones().filter(near(G1)).map((s) => +s.startsAt.toFixed(2))).toEqual([2.15, 3.15, 6.15, 7.15, 10.15, 11.15]);
    expect(now().position.chordIndex).toBe(0);
  });

  it("desligar a repetição no meio para no fim desta volta; ligar no fim continua", () => {
    const { to, now } = setup({ loop: true });
    to(7);
    act(() => now().setLoop(false));
    to(10.1);
    expect(now().playing).toBe(true);
    to(10.3);
    expect(now().playing).toBe(false);
    act(() => now().start(options)); // sem repetir: música de ~12,45 a ~16,45 s
    to(16);
    act(() => now().setLoop(true));
    to(17);
    expect(now()).toMatchObject({ playing: true, position: { chordIndex: 0 } });
  });

  it("parar cancela o que estava agendado", () => {
    const { to, now } = setup();
    to(2.3);
    act(() => now().stop());
    const later = audio.sounds.filter((s) => s.startsAt > 2.3);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((s) => s.cancelled)).toBe(true);
    expect(now()).toMatchObject({ playing: false, position: { count: 0, chordIndex: null } });
  });

  it("começa no acorde pedido, com ou sem contagem", () => {
    const { to, now } = setup({ fromBeat: 4, countIn: false });
    expect(audio.clicks()).toHaveLength(0);
    to(0.3);
    expect(now().position.chordIndex).toBe(1);
    expect(audio.tones().some(near(G1))).toBe(false);
  });

  it("sair da tela silencia", () => {
    const { to, unmount } = setup({ loop: true });
    to(3);
    unmount();
    expect(audio.sounds.filter((s) => s.startsAt > 3).every((s) => s.cancelled)).toBe(true);
    expect(audio.pendingFrames()).toBe(0);
  });
});
