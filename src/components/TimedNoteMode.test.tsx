import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { useAppStore } from "../store/useAppStore";
import { saveExerciseResult } from "../db/exercise-progress";
import { TimedNoteMode } from "./TimedNoteMode";

vi.mock("./Notation", () => ({ Notation: () => null }));
vi.mock("../db/exercise-progress", () => ({ saveExerciseResult: vi.fn(async () => {}) }));

let audio: FakeAudio;
beforeEach(() => {
  vi.mocked(saveExerciseResult).mockClear();
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
  audio = installFakeAudio();
  vi.spyOn(Math, "random").mockReturnValue(0); // sorteia sempre a 1ª nota do pool: E2
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
  uninstallFakeAudio();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** Responde e espera o auto-avanço (1,2 s). */
const answer = (letter: string) => {
  press(letter);
  wait(1200);
};

describe("tempo por nota", () => {
  it.each([
    ["Fácil", 8000],
    ["Médio", 5000],
    ["Difícil", 3000],
  ])("%s estoura em %i ms, não antes", (difficulty, limit) => {
    render(<TimedNoteMode />);
    press(new RegExp(difficulty));
    press("Iniciar");
    wait(limit - 200);
    expect(screen.queryByText(/Tempo esgotado/)).not.toBeInTheDocument();
    wait(300);
    expect(screen.getByText(/Tempo esgotado.*era E/)).toBeInTheDocument();
  });
});

describe("rodada de 10 notas", () => {
  it("avança sozinha após 1,2 s, sem botão de próxima", () => {
    render(<TimedNoteMode />);
    press("Iniciar");
    expect(screen.getByText("Nota 1 de 10")).toBeInTheDocument();
    press("E");
    wait(1100);
    expect(screen.getByText("Certo!")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Próxima/ })).not.toBeInTheDocument();
    wait(100);
    expect(screen.queryByText("Certo!")).not.toBeInTheDocument();
    expect(screen.getByText("Nota 2 de 10")).toBeInTheDocument();
  });

  it("o resumo separa erro de leitura de estouro de tempo", () => {
    render(<TimedNoteMode />);
    press("Iniciar");
    for (let i = 0; i < 7; i++) answer("E");
    answer("F");
    answer("G");
    wait(8100); // deixa a última estourar
    wait(1200);

    expect(screen.getByText("70% de acerto")).toBeInTheDocument();
    expect(screen.getByText(/7 certas · 2 erradas · 1 por tempo/)).toBeInTheDocument();
    expect(vi.mocked(saveExerciseResult).mock.calls).toEqual([["timed", "facil", 0.7, false]]);
  });

  it("só o acerto toca a nota, uma oitava abaixo da escrita (E2 soa E1)", () => {
    render(<TimedNoteMode />);
    press("Iniciar");
    answer("F");
    expect(audio.tones()).toHaveLength(0);
    answer("E");
    expect(audio.tones()).toHaveLength(1);
    expect(audio.tones()[0].frequency).toBeCloseTo(41.203, 3);
  });

  it("em uma corda só, a rodada não vai para o Progresso", () => {
    render(<TimedNoteMode />);
    fireEvent.change(screen.getByRole("combobox", { name: "Corda" }), { target: { value: "0" } });
    expect(screen.getByText(/não entra no Progresso/)).toBeInTheDocument();
    press("Iniciar");
    for (let i = 0; i < 10; i++) answer("E");
    expect(screen.getByText(/100% de acerto/)).toBeInTheDocument();
    expect(saveExerciseResult).not.toHaveBeenCalled();
  });

  it("no braço, a casa certa vale e só ela soa", () => {
    render(<TimedNoteMode />);
    fireEvent.change(screen.getByRole("combobox", { name: "Responder" }), { target: { value: "fret" } });
    press("Iniciar");
    press("E1 traste 0");
    expect(screen.getByText("Certo!")).toBeInTheDocument();
    expect(audio.tones()).toHaveLength(1);
  });

  it("depois de respondida, a nota não aceita outra resposta", () => {
    render(<TimedNoteMode />);
    press("Iniciar");
    press("F");
    expect(screen.getByText("Era E.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "E" })).toBeDisabled();
  });
});

describe("contínuo", () => {
  function startContinuous() {
    render(<TimedNoteMode />);
    press(/Contínuo/);
    press("Iniciar");
  }

  it("termina no primeiro erro e o recorde da sessão sobrevive a outra rodada", () => {
    startContinuous();
    for (const letter of ["E", "E", "E", "F"]) answer(letter);
    expect(screen.getByText("Streak final: 3")).toBeInTheDocument();
    expect(saveExerciseResult).not.toHaveBeenCalled(); // sequência não é porcentagem de acerto

    press("Jogar de novo");
    answer("E");
    answer("F");
    expect(screen.getByText("Streak final: 1")).toBeInTheDocument();
    expect(screen.getByText(/Recorde da sessão: 3/)).toBeInTheDocument();
  });

  it("estouro de tempo também encerra", () => {
    startContinuous();
    answer("E");
    wait(8100);
    wait(1200);
    expect(screen.getByText("Streak final: 1")).toBeInTheDocument();
  });

  it("Parar encerra na hora e nada volta a correr depois", () => {
    startContinuous();
    answer("E");
    press("Parar");
    wait(20_000);
    expect(screen.getByText("Streak final: 1")).toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });
});
