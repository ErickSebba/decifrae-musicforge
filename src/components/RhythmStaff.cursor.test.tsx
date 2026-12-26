import { beforeEach, expect, it, vi } from "vitest";
import { createRef } from "react";
import { act, render } from "@testing-library/react";
import { RhythmStaff, type RhythmStaffHandle } from "./RhythmStaff";

/**
 * Mecânica validada nº 2: o cursor é levado de fora por updatePosition, com o player do
 * AlphaTab parado. play() ligaria a animação própria dele e a linha sairia do tempo.
 */
const h = vi.hoisted(() => {
  const output = { handler: null as unknown, updatePosition: vi.fn() };
  const ready: (() => void)[] = [];
  const api = {
    settings: {},
    player: { output },
    tex: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    destroy: vi.fn(),
    midiLoaded: { on: vi.fn() },
    playerReady: { on: (cb: () => void) => ready.push(cb) },
  };
  return { output, ready, api };
});

vi.mock("@coderline/alphatab", () => ({
  AlphaTabApi: class {
    constructor() {
      return h.api;
    }
  },
  LogLevel: {},
  LayoutMode: {},
  StaveProfile: {},
  PlayerMode: {},
  ScrollMode: {},
}));

beforeEach(() => {
  vi.clearAllMocks();
  h.ready.length = 0;
  h.output.handler = null;
});

it("avisa quando está pronta e já aceita posição, sem nunca chamar play()", () => {
  const ref = createRef<RhythmStaffHandle>();
  const onReady = vi.fn();
  render(<RhythmStaff ref={ref} tex="x" onReady={onReady} />);
  expect(onReady).not.toHaveBeenCalled();

  act(() => h.ready.forEach((cb) => cb()));
  expect(onReady).toHaveBeenCalledTimes(1);
  expect(h.output.handler).not.toBeNull();

  ref.current!.updatePosition(1234);
  expect(h.output.updatePosition).toHaveBeenCalledWith(1234);
  expect(h.api.play).not.toHaveBeenCalled();
});

it("tex novo vai para a mesma instância, que é destruída ao sair", () => {
  const { rerender, unmount } = render(<RhythmStaff tex="a" />);
  rerender(<RhythmStaff tex="b" />);
  expect(h.api.tex.mock.calls).toEqual([["a"], ["b"]]);
  unmount();
  expect(h.api.destroy).toHaveBeenCalledTimes(1);
});
