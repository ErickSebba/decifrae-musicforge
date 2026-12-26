import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "../store/useAppStore";
import { Progress } from "./Progress";

// As abas montam componentes testados à parte; stubs mantêm o foco na estrutura.
vi.mock("../components/ContentReviewCenter", () => ({
  ContentReviewCenter: () => <div data-testid="central">Central stub</div>,
}));
vi.mock("../components/ExerciseProgressPanel", () => ({
  ExerciseProgressPanel: () => <div data-testid="exercises">Exercícios stub</div>,
}));
vi.mock("../components/StudyTrackPanel", () => ({
  StudyTrackPanel: () => <div data-testid="studyTrack">Trilha stub</div>,
}));

vi.mock("../components/TheoryMapPanel", () => ({
  TheoryMapPanel: () => <div data-testid="map">Mapa stub</div>,
}));

beforeEach(() => {
  useAppStore.setState({ mapTarget: null });
  vi.clearAllMocks();
});

describe("Progress — estrutura de abas do Módulo 3", () => {
  it("as quatro abas abrem", () => {
    render(<Progress />);

    expect(screen.getByRole("button", { name: "Exercícios" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Trilha de estudo" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Central de Conteúdo" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Mapa de teoria" }));
    expect(screen.getByTestId("map")).toBeInTheDocument();
  });

  it("com um tópico pedido, abre direto no mapa", () => {
    useAppStore.setState({ mapTarget: "triades" });
    render(<Progress />);
    expect(screen.getByTestId("map")).toBeInTheDocument();
  });

  it("default é a aba Exercícios (re-decisão da 3.1)", () => {
    render(<Progress />);
    expect(screen.getByTestId("exercises")).toBeInTheDocument();
    expect(screen.queryByTestId("studyTrack")).not.toBeInTheDocument();
  });

  it("trocar pra Trilha de estudo desmonta Exercícios e monta a trilha", () => {
    render(<Progress />);
    fireEvent.click(screen.getByRole("button", { name: "Trilha de estudo" }));

    expect(screen.getByTestId("studyTrack")).toBeInTheDocument();
    expect(screen.queryByTestId("exercises")).not.toBeInTheDocument();
  });
});
