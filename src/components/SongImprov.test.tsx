import { forwardRef } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "../db/database";
import { _resetSongsFallback, createSong } from "../db/songs";
import { DbError } from "../db/failure";
import * as takesDb from "../db/takes";
import { _resetTakesFallback, getTakes } from "../db/takes";
import { draftFromSong, draftFromText } from "../engine/song-draft";
import { Songs } from "../pages/Songs";
import { useAppStore } from "../store/useAppStore";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));
vi.mock("./RhythmStaff", () => ({
  RhythmStaff: forwardRef<HTMLDivElement, { tex: string }>(function Stub({ tex }, _ref) {
    return <pre data-testid="tex">{tex}</pre>;
  }),
}));

let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetSongsFallback();
  _resetTakesFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
  uninstallFakeAudio();
  vi.restoreAllMocks();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const to = (sec: number) => act(() => audio.advanceTo(sec));
const down = (code: string) => fireEvent.keyDown(window, { code });
const up = (code: string) => fireEvent.keyUp(window, { code });
const G1 = 48.999;
const heardG = () => audio.tones().filter((t) => Math.abs(t.frequency - G1) < 0.1);

/** A 60 BPM, 1 tempo = 1 s: contagem de 0,15 a 4,15 s. */
async function open() {
  const song = await createSong({ title: "Teste", text: "Tom: G\n\n[Verso]\nG  D", bpm: 60 });
  useAppStore.setState({ songDraft: draftFromSong(song) });
  render(<Songs />);
  click("Improviso");
  await screen.findByText(/Nenhum improviso gravado/);
  click("1 volta");
  return song;
}
/** G na entrada, segurado 1 tempo, e D na entrada do segundo acorde. */
function recordTwoNotes() {
  const from = audio.now();
  click("Gravar");
  to(from + 4.18);
  down("KeyV"); // E, casa 3 = G
  to(from + 5.18);
  up("KeyV");
  to(from + 8.18);
  down("KeyG"); // A, casa 4: C#
  up("KeyG");
  to(from + 12.5);
}

describe("improviso", () => {
  it("grava pelo teclado, para sozinho, descreve e guarda", async () => {
    const song = await open();
    recordTwoNotes();
    expect(screen.getByRole("button", { name: "Gravar" })).toBeInTheDocument();
    const facts = screen.getByLabelText("O que você tocou");
    expect(facts).toHaveTextContent("2 notas em 2 compassos, de G1 a C#2, entre as casas 3 e 4.");
    expect(facts).toHaveTextContent("1 na tônica, 1 em nota de fora.");
    expect(facts).toHaveTextContent("Em média, 30 ms depois do tempo; 2 de 2 notas a até 50 ms.");
    expect(within(facts).getAllByRole("row", { hidden: true })[1]).toHaveTextContent("11GT em G30 ms depois");
    const [saved] = await getTakes(song.id);
    expect(saved).toMatchObject({ section: "Verso", bpm: 60, lapBeats: 8 });
    expect(saved.notes[0].beats).toBeCloseTo(1, 1);
  });

  it("a base da gravação não tem baixo; ouvir traz o que foi tocado", async () => {
    await open();
    recordTwoNotes();
    expect(heardG()).toHaveLength(1); // só a tocada ao vivo
    const from = audio.now();
    click("Ouvir");
    to(from + 1);
    expect(heardG()).toHaveLength(2);
    expect(heardG()[1].startsAt - from).toBeCloseTo(0.18, 1);
    expect(screen.getByRole("button", { name: "Gravar" })).toBeDisabled();
    click("Parar");
    expect(screen.queryByText(/Nada foi guardado/)).toBeNull();
  });

  it("no braço, a nota começa ao apertar e dura até soltar", async () => {
    const song = await open();
    click("Gravar");
    to(4.15);
    fireEvent.pointerDown(screen.getByRole("button", { name: /^E1 traste 3 —/ }));
    to(6.15);
    fireEvent.pointerUp(window);
    to(7);
    click("Parar");
    const [take] = await getTakes(song.id);
    expect(take.notes).toHaveLength(1);
    expect(take.notes[0].beats).toBeCloseTo(2, 1);
    expect(take.chords).toHaveLength(1); // parou antes do D
  });

  it("sem nota nenhuma, nada é guardado; nota da contagem não conta", async () => {
    const song = await open();
    click("Gravar");
    to(2);
    down("KeyV");
    up("KeyV");
    to(5);
    click("Parar");
    expect(screen.getByText("Nenhuma nota tocada. Nada foi guardado.")).toBeInTheDocument();
    expect(await getTakes(song.id)).toEqual([]);
  });

  it("nota nova corta a anterior, mesmo com a tecla presa", async () => {
    const song = await open();
    click("Gravar");
    to(4.15);
    down("KeyV");
    to(5.15);
    down("KeyG");
    to(6.15);
    up("KeyV");
    up("KeyG");
    click("Parar");
    const [take] = await getTakes(song.id);
    expect(take.notes.map((n) => Math.round(n.beats))).toEqual([1, 1]);
  });

  it("uma volta vira versão da linha da seção", async () => {
    await open();
    recordTwoNotes();
    click("Guardar como linha");
    expect(screen.getByText(/na seção Verso, como Versão 1/)).toBeInTheDocument();
    click("Linha");
    expect(within(screen.getByRole("group", { name: "Compasso 1" })).getAllByRole("button")[0]).toHaveAttribute(
      "aria-label",
      "G, semínima, tônica"
    );
  });

  it("volta sem nota não vira linha", async () => {
    await open();
    click("2 voltas");
    recordTwoNotes();
    to(audio.now() + 9);
    expect(screen.getByRole("button", { name: "Guardar volta 1 como linha" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar volta 2 como linha" })).toBeNull();
  });

  it("ouvindo, o anel apaga na pausa", async () => {
    await open();
    recordTwoNotes();
    const from = audio.now();
    const ring = () => document.querySelector(".fret-pos-current");
    click("Ouvir");
    to(from + 0.9);
    expect(ring()).not.toBeNull();
    to(from + 2);
    expect(ring()).toBeNull();
    click("Parar");
  });

  it("ouvindo, a tela segue o cursor até o usuário rolar, de qualquer jeito", async () => {
    const page = document.createElement("main");
    document.body.append(page);
    const song = await createSong({ title: "Teste", text: "[Verso]\nG  D  G  D", bpm: 60 });
    useAppStore.setState({ songDraft: draftFromSong(song) });
    render(<Songs />, { container: page });
    click("Improviso");
    click("1 volta");
    recordTwoNotes();
    to(audio.now() + 9);
    const cursor = document.createElement("div");
    cursor.className = "at-cursor-bar";
    document.getElementById("improv-staff")!.append(cursor);
    const scroll = vi.fn();
    cursor.scrollIntoView = scroll;
    let top = 0;
    cursor.getBoundingClientRect = () => ({ top: top - page.scrollTop }) as DOMRect;
    const from = audio.now();
    click("Ouvir");
    to(from + 4.5);
    expect(scroll).not.toHaveBeenCalled(); // o destaque ainda não mudou de linha
    top = 200;
    to(from + 5);
    expect(scroll).toHaveBeenCalledTimes(1);
    page.scrollTop = 300;
    fireEvent.scroll(page);
    top = 400;
    to(from + 9);
    expect(scroll).toHaveBeenCalledTimes(1);
    page.remove();
  });

  it("o banco falhou: avisa e deixa tentar de novo", async () => {
    await open();
    const save = vi.spyOn(takesDb, "saveTake").mockRejectedValueOnce(new DbError("write"));
    recordTwoNotes();
    expect(await screen.findByText(/Não foi gravado/)).toBeInTheDocument();
    click("Tentar gravar de novo");
    await waitFor(() => expect(screen.queryByText(/Não foi gravado/)).toBeNull());
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("mudou o tom: toca, mas não vira linha", async () => {
    await open();
    recordTwoNotes();
    click("Estudar");
    click("Meio tom acima");
    click("Improviso");
    expect(await screen.findByText(/não vira linha/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /como linha/ })).toBeNull();
  });

  it("mostra o desafio escolhido antes de tocar", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Desafio"), { target: { value: "high-frets" } });
    recordTwoNotes();
    expect(screen.getByRole("status", { name: "Situação no desafio" })).toHaveTextContent("Compasso 1: nota na casa 3.");
  });

  it("apagar pede confirmação", async () => {
    const song = await open();
    recordTwoNotes();
    click("Apagar");
    click("Sim, apagar");
    await screen.findByText(/Nenhum improviso gravado/);
    expect(await getTakes(song.id)).toEqual([]);
  });

  it("digitar em um campo não toca nada", async () => {
    await open();
    const before = audio.tones().length;
    fireEvent.keyDown(screen.getByLabelText("Desafio"), { code: "KeyZ" });
    expect(audio.tones()).toHaveLength(before);
  });

  it("excluir a música leva os improvisos dela", async () => {
    const song = await open();
    recordTwoNotes();
    click("Voltar à lista");
    fireEvent.click(await screen.findByRole("button", { name: "Excluir Teste" }));
    click("Sim, excluir");
    await waitFor(async () => expect(await getTakes(song.id)).toEqual([]));
  });

  it("música ainda não salva pede para salvar antes", () => {
    useAppStore.setState({ songDraft: draftFromText("[Verso]\nG  D", "x") });
    render(<Songs />);
    click("Improviso");
    expect(screen.getByText(/Salve a música para gravar/)).toBeInTheDocument();
  });
});
