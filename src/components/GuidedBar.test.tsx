import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "../db/database";
import { _resetPracticeDiaryFallback, archiveExercise, getExercises, getSessions } from "../db/practice-diary";
import { planBlocks, startGuided } from "../engine/guided-session";
import { useAppStore } from "../store/useAppStore";
import { GuidedBar } from "./GuidedBar";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));

const MIN = 60_000;
const start = () => useAppStore.setState({ guided: startGuided(planBlocks(new Map(), [], "degrees:triade"), Date.now()) });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const register = async () => {
  click("Registrar no Diário");
  await act(async () => {});
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetPracticeDiaryFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("sessão guiada", () => {
  it("sem sessão, não aparece", () => {
    const { container } = render(<GuidedBar onOpen={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("conta o tempo, avisa ao cumprir e só troca de bloco quando pedem", () => {
    start();
    const onOpen = vi.fn();
    render(<GuidedBar onOpen={onOpen} />);
    act(() => void vi.advanceTimersByTime(2 * MIN));
    expect(screen.getByRole("timer")).toHaveTextContent("3:00");
    act(() => void vi.advanceTimersByTime(4 * MIN));
    expect(screen.getByRole("timer")).toHaveTextContent("Tempo cumprido");
    expect(screen.getByText("Bloco 1 de 4")).toBeInTheDocument();
    click("Próximo: Ritmo");
    expect(screen.getByRole("timer")).toHaveTextContent("5:00");
    expect(useAppStore.getState()).toMatchObject({ activeModule: "reading", readingTarget: { mode: "tap" } });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("registra os minutos no Diário e reaproveita o mesmo exercício, até arquivado", async () => {
    for (let i = 0; i < 2; i++) {
      start();
      const view = render(<GuidedBar onOpen={() => {}} />);
      act(() => void vi.advanceTimersByTime(12 * MIN));
      click("Encerrar sessão");
      expect(screen.getByRole("status")).toHaveTextContent("12 min de estudo");
      await register();
      expect(useAppStore.getState()).toMatchObject({ guided: null, activeModule: "practice" });
      view.unmount();
      if (i === 0) await archiveExercise((await getExercises())[0].id);
    }
    expect((await getExercises(true)).map((e) => [e.name, e.archived])).toEqual([["Sessão guiada", false]]);
    expect((await getSessions()).map((s) => s.durationMin)).toEqual([12, 12]);
  });

  it("depois do último bloco, conclui", () => {
    start();
    render(<GuidedBar onOpen={() => {}} />);
    click(/^Próximo/);
    click(/^Próximo/);
    click(/^Próximo/);
    expect(useAppStore.getState().activeModule).toBe("library");
    click("Concluir");
    expect(screen.getByText("Sessão terminada.")).toBeInTheDocument();
    click("Fechar");
    expect(useAppStore.getState().guided).toBeNull();
  });
});
