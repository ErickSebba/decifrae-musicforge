import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConfusions, saveEase, saveMiss } from "../db/ear-confusions";
import { saveExerciseResult } from "../db/exercise-progress";
import { getSongs, type Song } from "../db/songs";
import { useAppStore } from "../store/useAppStore";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { Ear } from "./Ear";

vi.mock("../db/ear-confusions", () => ({ getConfusions: vi.fn(), saveMiss: vi.fn(), saveEase: vi.fn() }));
vi.mock("../db/exercise-progress", () => ({ saveExerciseResult: vi.fn() }));
vi.mock("../db/songs", async (original) => ({ ...(await original<object>()), getSongs: vi.fn() }));

const SONG = {
  id: "s1", title: "Exemplo", artist: "", key: "G", timeSignature: { count: 4, unit: 4 }, bpm: null,
  text: "[Verso]\nG  D  Em  C", ninthMode: "added", beats: [], transpose: 0, lines: [], createdAt: "", updatedAt: "",
} satisfies Song;

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
  useAppStore.setState({ earTarget: null });
  vi.mocked(getConfusions).mockResolvedValue([]);
  vi.mocked(getSongs).mockResolvedValue([SONG]);
  vi.mocked(saveEase).mockResolvedValue();
  vi.mocked(saveMiss).mockReset().mockResolvedValue();
  vi.mocked(saveExerciseResult).mockReset().mockResolvedValue();
});
afterEach(uninstallFakeAudio);

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
async function open() {
  render(<Ear />);
  await act(async () => {});
}

const NAMES: Record<number, string> = { 4: "3ª maior", 7: "5ª justa", 12: "Oitava" };
/** Intervalo que acabou de tocar, pela frequência das duas últimas notas. */
function heard() {
  const [a, b] = audio.tones().slice(-2).map((t) => t.frequency);
  return NAMES[Math.round(12 * Math.log2(b / a))];
}

describe("Ouvido", () => {
  it("sessão completa de intervalos: guarda o resultado e a próxima começa pela confusão", async () => {
    await open();
    click("Intervalos");
    click("Começar");
    for (let i = 1; i <= 20; i++) {
      expect(screen.getByText(`Pergunta ${i} de 20`)).toBeTruthy();
      const right = heard();
      click(right === "5ª justa" ? "Oitava" : right);
      if (right === "5ª justa") expect(screen.getByRole("status").textContent).toContain("Era 5ª justa. Você respondeu oitava.");
      click(i === 20 ? "Ver resultado" : "Próxima");
    }
    const misses = vi.mocked(saveMiss).mock.calls.length;
    expect(misses).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: `${20 - misses} de 20 certas (${(20 - misses) * 5}%)` })).toBeTruthy();
    expect(screen.getByText("5ª justa e Oitava")).toBeTruthy();
    expect(vi.mocked(saveExerciseResult).mock.calls).toEqual([["ear", "intervals:basico", (20 - misses) / 20, 20 - misses >= 16]]);
    click("Outra sessão");
    expect(["5ª justa", "Oitava"]).toContain(heard());
  });

  it("graus: responde no braço; nota fora do conjunto só toca", async () => {
    await open();
    click("Começar");
    const tonic = screen.getByText(/Tônica:/).querySelector("strong")!.textContent;
    expect(tonic).toBeTruthy();
    const outside = screen.getAllByRole("button", { name: /traste \d+ — [A-G]#?\d$/ })[0];
    fireEvent.click(outside);
    expect((button("Próxima") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("button", { name: /3ª maior$/ })[0]);
    expect((button("Próxima") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("status").textContent).toMatch(/^(Certo|Era)/);
  });

  it("progressões: esconde o nome até a resposta", async () => {
    await open();
    click("Progressões");
    click("Começar");
    expect(screen.getByLabelText("acorde escondido")).toBeTruthy();
    fireEvent.click(screen.getByRole("group", { name: "Respostas" }).querySelector("button")!);
    expect(screen.queryByLabelText("acorde escondido")).toBeNull();
    expect(screen.getByText("Exemplo, Verso")).toBeTruthy();
  });

  it("sem música salva, explica o que falta e não começa", async () => {
    vi.mocked(getSongs).mockResolvedValue([]);
    await open();
    click("Progressões");
    expect(screen.getByText(/Salve em Músicas/)).toBeTruthy();
    expect((button("Começar") as HTMLButtonElement).disabled).toBe(true);
  });

  it("mostra a confusão guardada e abre no conjunto dela", async () => {
    vi.mocked(getConfusions).mockResolvedValue([{ mode: "degrees", expected: "4", answered: "3", misses: 3, score: 3 }]);
    await open();
    expect(button("Escala maior").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("4 e 3")).toBeTruthy();
  });

  it("encerrar antes do fim mostra o parcial e não entra no Progresso", async () => {
    await open();
    click("Intervalos");
    click("Começar");
    click(heard());
    click("Encerrar");
    expect(screen.getByRole("heading", { name: "1 de 1 certas (100%)" })).toBeTruthy();
    expect(saveExerciseResult).not.toHaveBeenCalled();
  });

  it("sugestão abre o exercício certo", async () => {
    useAppStore.setState({ earTarget: "intervals:todos" });
    await open();
    expect(button("Todos até a oitava").getAttribute("aria-pressed")).toBe("true");
    expect(useAppStore.getState().earTarget).toBeNull();
  });
});
