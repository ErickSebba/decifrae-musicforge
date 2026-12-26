import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CURATED_LEVELS } from "../engine/levels";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { useAppStore } from "../store/useAppStore";
import { DictationMode } from "./DictationMode";

/**
 * Ditado ponta a ponta. O teste "ouve" o ritmo pelos sons agendados e o reproduz: se o que
 * toca, o que é avaliado e o que é revelado não forem o mesmo ritmo, falha.
 */
vi.mock("./Notation", () => ({
  Notation: ({ tex }: { tex: string }) => <div data-testid="notation">{tex}</div>,
}));

const LEVEL = CURATED_LEVELS.find((l) => l.id === "l4-pausas")!; // 4/4, 80 BPM, com pausas
const BEAT_SEC = 60 / 80;
const BAR_SEC = 4 * BEAT_SEC;

let audio: FakeAudio;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  audio = installFakeAudio();
  // Congruencial simples: varia, mas igual em toda execução.
  let seed = 7;
  vi.spyOn(Math, "random").mockImplementation(() => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  useAppStore.setState({ clef: "F" });
});
afterEach(() => {
  uninstallFakeAudio();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

/** Aperta Ouvir e devolve os sons novos, em segundos a partir do início do ritmo. */
function listen() {
  audio.sounds.length = 0;
  press(/^Ouvir|^Tocando/);
  const start = audio.clicks()[0].startsAt + BAR_SEC; // após 1 compasso de pulso
  return {
    pulses: audio.clicks().map((s) => s.startsAt - start),
    notes: audio.tones().map((s) => s.startsAt - start),
  };
}

/** Reproduz tocando ESPAÇO nos instantes dados e vai até o resumo. */
function reproduce(times: number[]) {
  audio.sounds.length = 0;
  press(/vou reproduzir/);
  const start = audio.clicks()[0].startsAt + BAR_SEC;
  for (const t of times) {
    act(() => audio.advanceTo(start + t + 0.02));
    fireEvent.keyDown(window, { code: "Space" });
  }
  act(() => audio.advanceTo(start + 2 * BAR_SEC + 1));
}

function expectTimes(actual: number[], expected: number[]) {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, i) => expect(actual[i]).toBeCloseTo(value, 6));
}

describe("ouvir", () => {
  it("toca 1 compasso de pulso e depois 1 compasso de ritmo repetido 2×, sem mostrar a partitura", () => {
    render(<DictationMode level={LEVEL} />);
    const { pulses, notes } = listen();

    expectTimes(pulses, Array.from({ length: 12 }, (_, i) => (i - 4) * BEAT_SEC));
    const firstBar = notes.filter((t) => t < BAR_SEC - 1e-6);
    expect(firstBar.length).toBeGreaterThan(0);
    expectTimes(notes.slice(firstBar.length), firstBar.map((t) => t + BAR_SEC));
    expect(screen.queryByTestId("notation")).not.toBeInTheDocument();
  });

  it("ouvir de novo repete o MESMO ritmo e corta o que ainda tocava", () => {
    render(<DictationMode level={LEVEL} />);
    const first = listen();
    const firstSounds = [...audio.sounds];
    expectTimes(listen().notes, first.notes);
    expect(firstSounds.every((s) => s.cancelled)).toBe(true);
  });
});

describe("reproduzir", () => {
  it("repetir o que ouviu dá 100% e só então revela a partitura", () => {
    render(<DictationMode level={LEVEL} />);
    const { notes } = listen();
    press(/vou reproduzir/);
    expect(screen.getByText(/Contagem/)).toBeInTheDocument();
    expect(screen.queryByTestId("notation")).not.toBeInTheDocument();
    press("Parar");

    reproduce(notes);
    expect(screen.getByText(/100% de acerto/)).toBeInTheDocument();
    // A partitura revelada tem as mesmas notas que soaram.
    expect(screen.getByTestId("notation").textContent!.match(/:\d+ c3/g)).toHaveLength(notes.length);
  });

  it("não tocar nada dá 0%", () => {
    render(<DictationMode level={LEVEL} />);
    reproduce([]);
    expect(screen.getByText(/^0% de acerto/)).toBeInTheDocument();
  });

  it("Tentar de novo mantém o ritmo; Novo ritmo troca, no mesmo nível", () => {
    render(<DictationMode level={LEVEL} />);
    const original = listen().notes;
    reproduce([]);
    press("Tentar de novo");
    expectTimes(listen().notes, original);

    reproduce([]);
    press("Novo ritmo");
    const round = (times: number[]) => times.map((t) => t.toFixed(3));
    expect(round(listen().notes)).not.toEqual(round(original));
    expect(screen.getByRole("heading", { name: /Com pausas/ })).toBeInTheDocument();
  });

  it("só a primeira reprodução de cada ritmo é entregue: depois a partitura já apareceu", () => {
    const onFinished = vi.fn();
    render(<DictationMode level={LEVEL} onFinished={onFinished} />);
    reproduce(listen().notes);
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(onFinished.mock.calls[0][0]).toMatchObject({ ratio: 1, passed: true });

    press("Tentar de novo");
    expect(screen.getByText(/não entra no Progresso/)).toBeInTheDocument();
    reproduce([]);
    expect(onFinished).toHaveBeenCalledTimes(1);

    press("Novo ritmo");
    expect(screen.queryByText(/não entra no Progresso/)).not.toBeInTheDocument();
    reproduce([]);
    expect(onFinished).toHaveBeenCalledTimes(2);
  });
});

describe("andamento", () => {
  it("mudar o BPM corta o que tocava e muda o pulso", () => {
    render(<DictationMode level={LEVEL} />);
    listen();
    const before = [...audio.sounds];
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "60" } });
    expect(before.every((s) => s.cancelled)).toBe(true);
    press(/^Ouvir/);
    const clicks = audio.clicks().filter((s) => !s.cancelled);
    expect(clicks[1].startsAt - clicks[0].startsAt).toBeCloseTo(1, 6);
  });
});
