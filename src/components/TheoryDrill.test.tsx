import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BASS_4_STRING } from "../config/instrument";
import { saveExerciseResult } from "../db/exercise-progress";
import { drillRound, stepPlaces, type DrillQuestion } from "../engine/theory-drill";
import type { FretPosition } from "../engine/theory-tex";
import { useAppStore } from "../store/useAppStore";
import { TheoryDrill } from "./TheoryDrill";

const sound = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn() }));
vi.mock("../hooks/useEarPlayer", () => ({ useEarPlayer: () => sound }));
vi.mock("../engine/audio-engine", () => ({ playNoteByName: vi.fn() }));
vi.mock("../db/exercise-progress", () => ({ saveExerciseResult: vi.fn(async () => {}) }));
vi.mock("../engine/theory-drill", async (original) => {
  const real = await original<typeof import("../engine/theory-drill")>();
  return { ...real, drillRound: vi.fn(real.drillRound) };
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const press = ({ stringIndex, fret }: FretPosition) =>
  click(new RegExp(`^${BASS_4_STRING[stringIndex]} traste ${fret}(\\D|$)`));

/** Responde a pergunta inteira pelo primeiro lugar que serve. */
function solve(question: DrillQuestion) {
  const played: FretPosition[] = [];
  while (played.length < question.steps.length) {
    const place = stepPlaces(question.steps, BASS_4_STRING, played)[0];
    press(place);
    played.push(place);
  }
}
function begin(drill: string) {
  render(<TheoryDrill initialDrill={drill} />);
  click("Começar");
  const calls = vi.mocked(drillRound).mock.results;
  return calls[calls.length - 1].value as DrillQuestion[];
}

beforeEach(() => {
  vi.clearAllMocks();
  useAppStore.setState(useAppStore.getInitialState(), true);
});

describe("exercícios no braço", () => {
  it("rodada sem erro: salva 100% uma vez e leva ao tópico do mapa", () => {
    const round = begin("triades");
    for (const [i, question] of round.entries()) {
      expect(screen.getByRole("heading", { name: question.prompt })).toBeInTheDocument();
      solve(question);
      expect(screen.getByRole("status")).toHaveTextContent("Certo.");
      click(i === round.length - 1 ? "Ver resultado" : "Próxima");
    }
    expect(vi.mocked(saveExerciseResult).mock.calls).toEqual([["theory", "triades", 1, true]]);
    expect(screen.getByRole("heading", { name: `8 de 8 certas (100%)` })).toBeInTheDocument();
    click("Ver no mapa");
    expect(useAppStore.getState()).toMatchObject({ mapTarget: "triades", activeModule: "progress" });
  });

  it("nota errada marca a pergunta, que depois aparece para rever", () => {
    const round = begin("triades");
    const right = stepPlaces(round[0].steps, BASS_4_STRING, []);
    const wrong = { stringIndex: 0, fret: right.some((p) => p.stringIndex === 0 && p.fret === 0) ? 1 : 0 };
    press(wrong);
    expect(screen.getByRole("status")).toHaveTextContent(/^Essa é .+\. Tente de novo\.$/);
    solve(round[0]);
    expect(screen.getByRole("status")).toHaveTextContent("esta não conta");
    click("Próxima");
    for (const question of round.slice(1)) {
      solve(question);
      click(/Próxima|Ver resultado/);
    }
    expect(saveExerciseResult).toHaveBeenCalledWith("theory", "triades", 7 / 8, true);
    expect(within(screen.getByRole("region", { name: "Para rever" })).getByRole("listitem")).toHaveTextContent(round[0].prompt);
  });

  it("Mostrar marca os lugares e conta como ajuda; Encerrar não salva", () => {
    const round = begin("intervalos");
    click("Mostrar");
    expect(screen.getByRole("status")).toHaveTextContent("lugares possíveis");
    solve(round[0]);
    expect(screen.getByRole("status")).toHaveTextContent("esta não conta");
    click("Encerrar");
    expect(saveExerciseResult).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Começar" })).toBeInTheDocument();
  });

  it("direção errada não vale; lugar de onde a resposta não cabe avisa sem contar erro", () => {
    vi.mocked(drillRound).mockReturnValueOnce([
      { prompt: "Toque A e depois a 5ª justa de A", steps: [{ label: "T", note: "A" }, { label: "5", note: "E", rise: 7 }] },
    ]);
    begin("intervalos");
    press({ stringIndex: 1, fret: 12 }); // A2: o E fica na corda G, casa 9
    press({ stringIndex: 0, fret: 0 }); // E1, abaixo
    expect(screen.getByRole("status")).toHaveTextContent("É E, mas em outra oitava. Suba");
    press({ stringIndex: 3, fret: 9 });
    expect(screen.getByRole("status")).toHaveTextContent("esta não conta");
    click("Encerrar");

    vi.mocked(drillRound).mockReturnValueOnce([
      { prompt: "Toque F e depois a 7ª maior de F", steps: [{ label: "T", note: "F" }, { label: "7", note: "E", rise: 11 }] },
    ]);
    click("Começar");
    press({ stringIndex: 3, fret: 10 }); // F3: o E acima não existe em 12 casas
    expect(screen.getByRole("status")).toHaveTextContent("não cabe no braço");
    press({ stringIndex: 0, fret: 1 });
    press({ stringIndex: 2, fret: 2 });
    expect(screen.getByRole("status")).toHaveTextContent("Certo.");
  });

  it("Mostrar marca o lugar certo mesmo quando ele já está aceso", () => {
    vi.mocked(drillRound).mockReturnValueOnce([
      {
        prompt: "De Db para Ab",
        steps: [{ label: "5", note: "Ab" }, { label: "−1", note: "G" }, { label: "alvo", note: "Ab", rise: 1 }],
      },
    ]);
    begin("linha-triade");
    press({ stringIndex: 0, fret: 4 });
    press({ stringIndex: 0, fret: 3 });
    click("Mostrar");
    const target = screen.getByRole("button", { name: /^E1 traste 4\D/ });
    expect(target).toHaveClass("fret-pos-optional");
    expect(target).toHaveTextContent("Ab");
    fireEvent.click(target);
    expect(screen.getByRole("status")).toHaveTextContent("esta não conta");
  });

  it("achar a nota: sem nomes no braço, nem no texto lido em voz alta", () => {
    begin("notas-braco");
    expect(screen.getByRole("button", { name: "E1 traste 5" })).toHaveTextContent("");
  });
});
