import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "../db/database";
import { _resetExerciseProgressFallback, saveExerciseResult } from "../db/exercise-progress";
import { _resetTheoryMapFallback, getTheoryMapProgress } from "../db/theory-map-progress";
import { useAppStore } from "../store/useAppStore";
import { TheoryMapPanel } from "./TheoryMapPanel";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));

beforeEach(() => {
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetExerciseProgressFallback();
  _resetTheoryMapFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => vi.restoreAllMocks());

const open = async () => {
  render(<TheoryMapPanel />);
  await act(async () => {});
};
const topic = (name: string | RegExp) => screen.getByRole("button", { name, expanded: false });
const details = (name: string) => within(screen.getByRole("region", { name }));

describe("mapa de teoria", () => {
  it("começo: recomenda o primeiro tópico e abre os detalhes dele", async () => {
    await open();
    expect(screen.getByText("0 de 31 praticados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir tópico" }));
    const panel = details("Notas no braço");
    expect(panel.getByText(/Cada casa sobe um semitom/)).toBeInTheDocument();
    fireEvent.click(panel.getByRole("button", { name: /^Praticar/ }));
    expect(useAppStore.getState()).toMatchObject({ activeModule: "theory", theoryTarget: { drill: "notas-braco" } });
  });

  it("exercício feito muda o estado; o pré-requisito que falta aparece e abre", async () => {
    await saveExerciseResult("theory", "notas-braco", 0.8, true);
    await open();
    expect(topic(/^Notas no braço\s*Praticado/)).toBeInTheDocument();
    fireEvent.click(topic(/^Tríades/));
    expect(details("Tríades").getByText("Fica mais fácil depois de")).toBeInTheDocument();
    fireEvent.click(details("Tríades").getByRole("button", { name: "Intervalos" }));
    expect(details("Intervalos").getByText(/distância entre duas notas/)).toBeInTheDocument();
  });

  it("estado à mão grava e desfaz", async () => {
    await open();
    fireEvent.click(topic(/^Ligadura e síncope/));
    expect(details("Ligadura e síncope").getByText(/Ainda sem exercício/)).toBeInTheDocument();
    const mark = async (name: string) => {
      fireEvent.click(details("Ligadura e síncope").getByRole("button", { name }));
      await act(async () => {});
    };
    await mark("Dominado");
    expect(await getTheoryMapProgress()).toMatchObject([{ nodeId: "sincope", status: "dominado" }]);
    expect(screen.getByText("1 de 31 praticados")).toBeInTheDocument();
    await mark("Não iniciado");
    expect(await getTheoryMapProgress()).toEqual([]);
  });

  it("nível do Tap trancado avisa onde vai abrir; escala abre em Teoria", async () => {
    useAppStore.setState({ mapTarget: "pausa-e-pontuada" });
    await open();
    expect(useAppStore.getState().mapTarget).toBeNull();
    expect(details("Pausa de colcheia e pontuada").getAllByRole("button", { name: /^Abrir o Tap/ })).toHaveLength(2);
    fireEvent.click(topic(/^Escala blues/));
    fireEvent.click(details("Escala blues").getByRole("button", { name: "Escala blues" }));
    expect(useAppStore.getState().theoryTarget).toEqual({ scale: "blues" });
  });
});
