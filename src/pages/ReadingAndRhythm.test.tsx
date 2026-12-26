import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { initDb } from "../db/database";
import { _resetLevelProgressFallback, getLevelProgress, saveLevelResult } from "../db/level-progress";
import { getExerciseProgress } from "../db/exercise-progress";
import { CURATED_LEVELS } from "../engine/levels";
import { useAppStore } from "../store/useAppStore";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { ReadingAndRhythm } from "./ReadingAndRhythm";

/**
 * Módulo 1 na página: Tap jogado de verdade (relógio de áudio controlado, toques por
 * ESPAÇO), com persistência real no fallback em memória.
 */
const staff = vi.hoisted(() => ({ updatePosition: vi.fn(), play: vi.fn(), pause: vi.fn() }));

vi.mock("../db/database", () => ({ initDb: vi.fn() }));
vi.mock("../components/Notation", () => ({
  Notation: ({ tex }: { tex: string }) => <div data-testid="notation">{tex}</div>,
}));
vi.mock("../components/RhythmStaff", async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import("react");
  return {
    RhythmStaff: forwardRef<unknown, { tex: string; onReady?: () => void }>(
      function RhythmStaffStub({ tex, onReady }, ref) {
        useImperativeHandle(ref, () => staff);
        useEffect(() => onReady?.(), [onReady]);
        return <div data-testid="notation">{tex}</div>;
      }
    ),
  };
});

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
  vi.clearAllMocks();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetLevelProgressFallback();
  useAppStore.setState({ clef: "F", readingTarget: null });
});
afterEach(() => {
  uninstallFakeAudio();
  vi.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const tex = () => screen.getByTestId("notation").textContent!;
const tapHeading = (level: string) =>
  screen.getByRole("heading", { name: new RegExp(`Modo Tap · ${level}`) });

/** Monta a página e espera o progresso carregar; por padrão, já no Tap. */
async function openPage(mode: string | null = "Tap") {
  render(<ReadingAndRhythm />);
  if (mode) press(mode);
  await act(async () => {});
}

const L1_TARGETS = 16; // só semínimas: 2 compassos de 4/4, 2×
const L1_BEAT_SEC = 60 / 80;

/** Joga o nível 1 inteiro acertando as `hits` primeiras notas. */
async function playLevel1(hits: number, startName = "Iniciar") {
  audio.sounds.length = 0;
  press(startName);
  const t0 = audio.clicks()[0].startsAt + 4 * L1_BEAT_SEC;
  for (let i = 0; i < hits; i++) {
    act(() => audio.advanceTo(t0 + i * L1_BEAT_SEC + 0.02));
    fireEvent.keyDown(window, { code: "Space" });
  }
  await act(async () => audio.advanceTo(t0 + L1_TARGETS * L1_BEAT_SEC + 1));
}

describe("Tap — desbloqueio de níveis", () => {
  it("sem progresso só o nível 1 está aberto", async () => {
    await openPage();
    expect(screen.getByRole("button", { name: "Semínimas" })).toBeEnabled();
    for (const level of CURATED_LEVELS.slice(1)) {
      expect(screen.getByRole("button", { name: `${level.name} (bloqueado)` })).toBeDisabled();
    }
  });

  it("13 de 16 (81%) aprova, guarda e libera o nível 2", async () => {
    await openPage();
    await playLevel1(13);

    expect(screen.getByText(/Passou!.*81%/)).toBeInTheDocument();
    expect(await getLevelProgress()).toMatchObject([
      { levelId: "l1-seminimas", bestRatio: 13 / 16, passed: true, attemptsCount: 1 },
    ]);
    expect(screen.getByRole("button", { name: "Semínimas e mínimas" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Com semibreves (bloqueado)" })).toBeDisabled();

    press("Próximo nível");
    expect(tapHeading("Semínimas e mínimas")).toBeInTheDocument();
  });

  it("12 de 16 (75%) reprova: conta a tentativa e o nível 2 segue travado", async () => {
    await openPage();
    await playLevel1(12);

    expect(screen.getByText(/Não passou.*75%/)).toBeInTheDocument();
    expect(await getLevelProgress()).toMatchObject([{ passed: false, attemptsCount: 1 }]);
    expect(screen.getByRole("button", { name: /Semínimas e mínimas/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Próximo nível" })).not.toBeInTheDocument();
  });

  it("ir mal depois de aprovado não tranca de novo nem piora o melhor", async () => {
    await openPage();
    await playLevel1(16);
    await playLevel1(0, "Repetir");

    expect(screen.getByText(/Não passou.*0%/)).toBeInTheDocument();
    expect(await getLevelProgress()).toMatchObject([
      { bestRatio: 1, passed: true, attemptsCount: 2 },
    ]);
    expect(screen.getByRole("button", { name: "Semínimas e mínimas" })).toBeEnabled();
  });

  it("Parar no meio não conta como tentativa", async () => {
    await openPage();
    press("Iniciar");
    act(() => audio.advanceTo(5));
    press("Parar");
    await act(async () => audio.advanceTo(30));
    expect(await getLevelProgress()).toEqual([]);
  });

  it("com progresso salvo, abre no primeiro nível ainda não aprovado", async () => {
    await saveLevelResult("l1-seminimas", 1, true);
    await saveLevelResult("l2-minimas", 0.9, true);
    await openPage();
    expect(tapHeading("Com semibreves")).toBeInTheDocument();
  });
});

describe("Tap — som e cursor", () => {
  it("sem metrônomo só a contagem soa; com ele, mais um pulso por batida", async () => {
    await openPage();
    press("Iniciar");
    expect(audio.clicks()).toHaveLength(4 + 16);
    press("Parar");

    audio.sounds.length = 0;
    fireEvent.click(screen.getByRole("checkbox", { name: /Metrônomo/ }));
    press("Iniciar");
    expect(audio.clicks()).toHaveLength(4);
  });

  it("em 3/4 a contagem tem 3 cliques", async () => {
    await saveLevelResult("l5-colcheias", 1, true);
    useAppStore.setState({ readingTarget: { mode: "tap", levelId: "l6-compasso-3-4" } });
    await openPage(null);
    fireEvent.click(screen.getByRole("checkbox", { name: /Metrônomo/ }));
    press("Iniciar");
    expect(audio.clicks()).toHaveLength(3);
  });

  it("cursor parado na contagem, depois junto do relógio, sem acionar o play do AlphaTab", async () => {
    await openPage();
    press("Iniciar");
    const t0 = audio.clicks()[0].startsAt + 4 * L1_BEAT_SEC;
    act(() => audio.advanceTo(t0 - 0.1));
    expect(staff.updatePosition).toHaveBeenCalled();
    expect(staff.updatePosition.mock.calls.every(([ms]) => ms === 0)).toBe(true);

    act(() => audio.advanceTo(t0 + 2));
    expect(staff.updatePosition.mock.lastCall![0]).toBeCloseTo(2000, 6);
    expect(staff.play).not.toHaveBeenCalled();
  });

  it("trocar o BPM muda juntos o tempo da pauta e o do metrônomo", async () => {
    await openPage();
    press("120");
    expect(tex()).toContain("\\tempo 120");
    press("Iniciar");
    const [first, second] = audio.clicks();
    expect(second.startsAt - first.startsAt).toBeCloseTo(0.5, 9);
    expect(screen.getByRole("button", { name: "60" })).toBeDisabled(); // travado enquanto toca
  });

  it("dá para digitar 90 no campo de BPM", async () => {
    await openPage();
    const input = screen.getByRole<HTMLInputElement>("spinbutton");
    fireEvent.change(input, { target: { value: "9" } });
    fireEvent.change(input, { target: { value: `${input.value}0` } });
    fireEvent.blur(input);
    expect(input).toHaveValue(90);
  });

  it("o botão clicado perde o foco, para o ESPAÇO não acioná-lo de novo", async () => {
    await openPage();
    const start = screen.getByRole("button", { name: "Iniciar" });
    start.focus();
    expect(start).toHaveFocus();
    fireEvent.click(start);
    expect(start).not.toHaveFocus();
  });
});

describe("clave global", () => {
  it("vale para os modos e só muda a escrita: Sol sobe uma oitava, o som não", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0); // nota E2
    await openPage(null);
    expect(tex()).toMatch(/\\clef F4[\s\S]*e2/);
    press("Sol");
    expect(tex()).toMatch(/\\clef G2[\s\S]*e3/);
    press("E");
    expect(audio.tones()[0].frequency).toBeCloseTo(41.203, 3); // continua soando E1

    press("Tap");
    await act(async () => {});
    expect(tex()).toMatch(/\\clef G2[\s\S]*c4/);
  });
});

describe("modo Livre", () => {
  it("errar mostra a resposta, trava até Próxima e não toca nada", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0); // E2
    await openPage(null);
    press("C");
    expect(screen.getByText("Era E.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "E" })).toBeDisabled();
    expect(audio.tones()).toHaveLength(0);

    random.mockReturnValue(0.999); // última do pool: A3
    press("Próxima");
    expect(screen.queryByText("Era E.")).not.toBeInTheDocument();
    press("A");
    expect(screen.getByText("Certo!")).toBeInTheDocument();
    expect(audio.tones()[0].frequency).toBeCloseTo(110, 3); // A3 escrito soa A2
  });
});

describe("Ditado", () => {
  it("todos os níveis abertos mesmo sem progresso, e jogar guarda no Ditado, sem mexer no Tap", async () => {
    await openPage("Ditado");
    for (const [i, level] of CURATED_LEVELS.entries()) {
      expect(screen.getByRole("button", { name: `${i + 1}. ${level.name}` })).toBeEnabled();
    }
    press(/Compasso 3\/4/);
    expect(screen.getByRole("heading", { name: /Ditado Rítmico · Compasso 3\/4/ })).toBeInTheDocument();
    press(/vou reproduzir/);
    await act(async () => audio.advanceTo(30));
    expect(screen.getByText(/% de acerto/)).toBeInTheDocument();
    expect(await getExerciseProgress()).toMatchObject([{ kind: "dictation", exerciseId: "l6-compasso-3-4" }]);
  });
});

describe("atalho vindo da sugestão", () => {
  it("abre o Tap no nível pedido e consome a intenção", async () => {
    await saveLevelResult("l2-minimas", 1, true);
    useAppStore.setState({ readingTarget: { mode: "tap", levelId: "l3-semibreves" } });
    await openPage(null);
    expect(tapHeading("Com semibreves")).toBeInTheDocument();
    expect(useAppStore.getState().readingTarget).toBeNull();
  });

  it("nível pedido que está trancado cai no nível atual", async () => {
    useAppStore.setState({ readingTarget: { mode: "tap", levelId: "l7-pausa-colcheia" } });
    await openPage(null);
    expect(tapHeading("Semínimas")).toBeInTheDocument();
  });

  it("nível que não existe mais cai no nível atual", async () => {
    await saveLevelResult("l1-seminimas", 1, true);
    useAppStore.setState({ readingTarget: { mode: "tap", levelId: "l6-colcheias-pausas" } });
    await openPage(null);
    expect(tapHeading("Semínimas e mínimas")).toBeInTheDocument();
  });
});
