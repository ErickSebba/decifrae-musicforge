import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { initDb } from "../db/database";
import { _resetExerciseProgressFallback, saveExerciseResult } from "../db/exercise-progress";
import { _resetPracticeDiaryFallback, addSession, createExercise } from "../db/practice-diary";
import { CURATED_LEVELS } from "../engine/levels";
import { useAppStore } from "../store/useAppStore";
import { Home } from "./Home";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));

beforeEach(() => {
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetExerciseProgressFallback();
  _resetPracticeDiaryFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => vi.restoreAllMocks());

const nextStep = () => screen.findByRole("region", { name: "Próximo passo" });

describe("Início", () => {
  it("é a primeira tela do app", () => {
    expect(useAppStore.getState().activeModule).toBe("home");
  });

  it("sem histórico: começa no nível 1 e não inventa números", async () => {
    render(<Home />);
    const step = within(await nextStep());
    expect(step.getByRole("heading")).toHaveTextContent(`Nível 1: ${CURATED_LEVELS[0].name}`);
    expect(step.getByText("0 de 16 níveis")).toBeInTheDocument();
    expect(screen.getByText("0min")).toBeInTheDocument();
    expect(screen.getAllByText("sem prática")).toHaveLength(7);

    fireEvent.click(step.getByRole("button", { name: "Começar" }));
    expect(useAppStore.getState()).toMatchObject({
      activeModule: "reading",
      readingTarget: { mode: "tap", levelId: CURATED_LEVELS[0].id },
    });
  });

  it("continua no nível em aberto, com o melhor resultado, sem repeti-lo na sugestão", async () => {
    await saveExerciseResult("tap", CURATED_LEVELS[0].id, 0.9, true);
    await saveExerciseResult("tap", CURATED_LEVELS[1].id, 0.45, false);
    const ex = await createExercise({ name: "Walking bass", category: "", complexity: 1 });
    await addSession({ exerciseId: ex.id, durationMin: 84, rating: 1 });
    render(<Home />);
    const step = within(await nextStep());
    expect(step.getByText(/melhor até agora: 45%/)).toBeInTheDocument();
    expect(step.getByText("1 de 16 níveis")).toBeInTheDocument();
    expect(step.getByRole("button", { name: "Continuar" })).toBeInTheDocument();

    const suggestions = await screen.findByRole("region", { name: "Sugestões de prática" });
    expect(within(suggestions).getByText("Walking bass")).toBeInTheDocument();
    expect(within(suggestions).queryByText(CURATED_LEVELS[1].name)).not.toBeInTheDocument();
    expect(screen.getByText("1h 24min")).toBeInTheDocument();
    expect(screen.getAllByText("praticou")).toHaveLength(1);
  });

  it("todos os níveis passados: leva ao Ditado", async () => {
    for (const level of CURATED_LEVELS) await saveExerciseResult("tap", level.id, 1, true);
    render(<Home />);
    const step = within(await nextStep());
    fireEvent.click(step.getByRole("button"));
    expect(useAppStore.getState().readingTarget).toMatchObject({ mode: "dictation" });
  });

  it("atalho abre o modo escolhido", async () => {
    render(<Home />);
    fireEvent.click(await screen.findByRole("button", { name: /Ler notas/ }));
    expect(useAppStore.getState()).toMatchObject({
      activeModule: "reading",
      readingTarget: { mode: "free" },
    });
  });

  it("sessão guiada: começa pelo primeiro bloco e o convite some", async () => {
    const view = render(<Home />);
    fireEvent.click(await screen.findByRole("button", { name: "Começar sessão" }));
    await vi.waitFor(() => expect(useAppStore.getState().guided?.blocks).toHaveLength(4));
    expect(useAppStore.getState()).toMatchObject({ activeModule: "theory", theoryTarget: { drill: "notas-braco" } });
    view.unmount();
    render(<Home />);
    await screen.findByText(/Vamos tocar/);
    expect(screen.queryByRole("button", { name: "Começar sessão" })).toBeNull();
  });
});
