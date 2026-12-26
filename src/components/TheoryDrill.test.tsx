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
  for (const step of question.steps) {
    const place = stepPlaces(step, BASS_4_STRING, played)[0];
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
    const right = stepPlaces(round[0].steps[0], BASS_4_STRING, []);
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

  it("achar a nota: sem nomes no braço, nem no texto lido em voz alta", () => {
    begin("notas-braco");
    expect(screen.getByRole("button", { name: "E1 traste 5" })).toHaveTextContent("");
  });
});
