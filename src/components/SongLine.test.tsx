import { forwardRef } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "../db/database";
import { _resetSongsFallback, createSong, getSongs } from "../db/songs";
import { draftFromSong } from "../engine/song-draft";
import { useAppStore } from "../store/useAppStore";
import { installFakeAudio, uninstallFakeAudio, type FakeAudio } from "../test/fake-audio";
import { Songs } from "../pages/Songs";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));
vi.mock("./RhythmStaff", () => ({
  RhythmStaff: forwardRef<HTMLDivElement, { tex: string }>(function Stub({ tex }, _ref) {
    return <pre data-testid="tex">{tex}</pre>;
  }),
}));

const TEXT = "Tom: G\n\n[Verso]\nG  D\n\n[Refrão]\nC  G\n\n[Final]\nG  D";
let audio: FakeAudio;
beforeEach(() => {
  audio = installFakeAudio();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetSongsFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
  uninstallFakeAudio();
  vi.restoreAllMocks();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const fret = (string: string, n: number) => click(new RegExp(`^${string} traste ${n} —`));
const bar = (n: number) => within(screen.getByRole("group", { name: `Compasso ${n}` }));
const labels = (n: number) => bar(n).getAllByRole("button").map((b) => b.getAttribute("aria-label"));

async function open(extra = {}) {
  const song = await createSong({ title: "Teste", text: TEXT, ...extra });
  useAppStore.setState({ songDraft: draftFromSong(song) });
  render(<Songs />);
  click("Linha");
}

describe("editor da linha", () => {
  it("escreve pelo braço, com função e aproximação, e passa de compasso sozinho", async () => {
    await open();
    click("mínima");
    fret("E1", 3);
    click("semínima");
    fret("A1", 5);
    fret("A1", 4);
    fret("A1", 5);
    expect(labels(1)).toEqual(["G, mínima, tônica", "D, semínima, 5", "C#, semínima, aprox., prepara D"]);
    expect(labels(2)[0]).toBe("D, semínima, tônica");
    expect(screen.getByTestId("tex").textContent).toContain(":2 3.4 {txt \"G\"} :4 5.3 :4 4.3 | :4 5.3");
    expect(screen.getByLabelText("O que a linha faz")).toHaveTextContent(
      "Tônica na entrada de 2 de 2 acordes; 1 aproximação; nenhuma pausa."
    );
  });

  it("trocar, apagar, mover e desfazer", async () => {
    await open();
    fret("E1", 3);
    fret("A1", 2);
    click("G, semínima, tônica");
    click("Mover nota para frente");
    expect(labels(1).slice(0, 2)).toEqual(["B, semínima, 3", "G, semínima, tônica"]);
    click("Apagar nota");
    expect(labels(1)).toEqual(["B, semínima, 3", "Escrever no compasso 1"]);
    click("Desfazer");
    click("Desfazer");
    expect(labels(1).slice(0, 2)).toEqual(["G, semínima, tônica", "B, semínima, 3"]);
    click("pausa de semínima");
    expect(labels(1)[0]).toBe("pausa");
  });

  it("desfazer volta à seção em que a mudança foi feita", async () => {
    await open();
    fret("E1", 3);
    fireEvent.change(screen.getByLabelText("Trecho"), { target: { value: "1" } });
    click("Desfazer");
    expect((screen.getByLabelText("Trecho") as HTMLSelectElement).value).toBe("0");
    expect(labels(1)).toEqual(["Escrever no compasso 1"]);
  });

  it("desfazer até esvaziar a seção solta a trava", async () => {
    await open();
    fret("E1", 3);
    click("Travar ritmo");
    click("Desfazer");
    expect(button("Livre")).toHaveAttribute("aria-pressed", "true");
    fret("E1", 3);
    fret("A1", 5);
    expect(labels(1).slice(0, 2)).toEqual(["G, semínima, tônica", "D, semínima, 5"]);
  });

  it("mudar para 3/4 encurta os compassos na tela; voltar a 4/4 traz a linha inteira", async () => {
    await open();
    click("mínima");
    fret("E1", 3);
    click("semínima");
    fret("A1", 5);
    fret("A1", 4);
    const setTime = (count: number) =>
      act(() => {
        const { songDraft, setSongDraft } = useAppStore.getState();
        setSongDraft({ ...songDraft!, timeSignature: { count, unit: 4 } });
      });
    setTime(3);
    expect(labels(1)).toHaveLength(2);
    expect(screen.getByText(/escrita em outro compasso/)).toBeInTheDocument();
    setTime(4);
    expect(labels(1)).toHaveLength(3);
    expect(screen.queryByText(/escrita em outro compasso/)).toBeNull();
  });

  it("tocando, quem rola a tela não é puxado de volta à grade", async () => {
    const page = document.createElement("main");
    document.body.append(page);
    const song = await createSong({ title: "Teste", text: TEXT });
    useAppStore.setState({ songDraft: draftFromSong(song) });
    render(<Songs />, { container: page });
    click("Linha");
    for (let i = 0; i < 4; i++) fret("E1", 3);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    click("Tocar");
    act(() => audio.advanceTo(4)); // passou a contagem: segue as notas
    expect(scroll).toHaveBeenCalled();
    scroll.mockClear();
    page.scrollTop = 300;
    fireEvent.scroll(page);
    act(() => audio.advanceTo(5.5));
    expect(scroll).not.toHaveBeenCalled();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    page.remove();
  });

  it("sugere como chegar no próximo acorde e escreve a nota escolhida", async () => {
    await open();
    click("Preencher com a tônica");
    click("G, semibreve, tônica");
    click("mínima");
    click("Escrever no compasso 1");
    click("semínima");
    const names = within(screen.getByRole("group", { name: "Sugestões" })).getAllByRole("button").map((b) => b.textContent);
    expect(names).toEqual(["C#", "D#", "C", "E", "A"]);
    click("C#, aproximação cromática");
    expect(labels(1)[1]).toBe("C#, semínima, aprox., prepara D");
  });

  it("no último tempo, o cerco entra como duas colcheias, sem mexer no resto", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Levada"), { target: { value: "pulso" } });
    expect(screen.queryByRole("button", { name: /, cerco$/ })).toBeNull();
    fireEvent.click(bar(1).getAllByRole("button")[3]);
    click(/^E[b♭] C#, cerco|^D# C#, cerco/);
    expect(labels(1)).toHaveLength(5);
    expect(labels(1)[4]).toBe("C#, colcheia, cerco, prepara D");
    expect(labels(2)[0]).toBe("D, semínima, tônica");
    fireEvent.change(screen.getByLabelText("Nível"), { target: { value: "8" } });
    expect(screen.getByRole("status", { name: "Situação no nível" })).toHaveTextContent("1 de 1 trocas de acorde com cerco.");
  });

  it("começa com a 3ª, com a 5ª ou com marcos, e o nível 9 confere a escolhida", async () => {
    await open();
    click("Com a 5ª");
    expect(labels(1)[0]).toBe("D, semibreve, 5");
    const status = () => screen.getByRole("status", { name: "Situação no nível" });
    fireEvent.change(screen.getByLabelText("Nível"), { target: { value: "9" } });
    expect(status()).toHaveTextContent("G começa em D, e não em B");
    click("5ª");
    expect(status()).toHaveTextContent("A linha segue este nível.");
    click("Desfazer");
    click("Com marcos próximos");
    expect([labels(1)[0], labels(2)[0]]).toEqual(["G, semibreve, tônica", "F#, semibreve, 3, prepara G"]);
  });

  it("desafio confere o limite na linha escrita", async () => {
    await open();
    fret("E1", 3);
    fireEvent.change(screen.getByLabelText("Desafio"), { target: { value: "high-frets" } });
    expect(screen.getByRole("status", { name: "Situação no desafio" })).toHaveTextContent("Compasso 1: nota na casa 3.");
    fireEvent.change(screen.getByLabelText("Desafio"), { target: { value: "low-frets" } });
    expect(screen.getByRole("status", { name: "Situação no desafio" })).toHaveTextContent("Dentro do limite");
  });

  it("semicolcheias e tercina pela lista; a tercina aberta só aceita outra tercina", async () => {
    await open();
    const more = () => screen.getByRole("combobox", { name: "Mais figuras" });
    const option = (name: string) => within(more()).getByRole("option", { name });
    fireEvent.change(more(), { target: { value: "semicolcheia" } });
    for (let i = 0; i < 4; i++) fret("E1", 3);
    fireEvent.change(more(), { target: { value: "tercina" } });
    fret("E1", 3);
    expect(button("semínima")).toBeDisabled();
    expect(option("semicolcheia")).toBeDisabled();
    fret("E1", 3);
    fret("E1", 3);
    expect(button("semínima")).toBeEnabled();
    expect(screen.getByTestId("tex").textContent).toContain(":16 3.4 :16 3.4 :16 3.4 :8 3.4 {tu 3}");
  });

  it("ligar à anterior continua a nota no compasso seguinte, sem novo ataque", async () => {
    await open();
    expect(button("Ligar à anterior")).toBeDisabled();
    click("semibreve");
    fret("E1", 3);
    click("mínima");
    click("Ligar à anterior");
    expect(labels(2)[0]).toBe("ligada, mínima");
    expect(screen.getByTestId("tex").textContent).toContain("| :2 -.4");
    click("Desfazer");
    expect(labels(2)[0]).toBe("Escrever no compasso 2");
  });

  it("nível diz o que falta, sem dar nota", async () => {
    await open();
    click("Preencher com a tônica");
    const status = () => screen.getByRole("status", { name: "Situação no nível" });
    expect(status()).toHaveTextContent("A linha segue este nível.");
    fireEvent.change(screen.getByLabelText("Nível"), { target: { value: "4" } });
    expect(status()).toHaveTextContent("0 de 1 trocas");
    expect(status()).toHaveTextContent("Compasso 2: G → D sem essa aproximação.");
  });

  it("salva, reabre e copia para a seção com os mesmos acordes", async () => {
    await open();
    click("Preencher com a tônica");
    fireEvent.change(screen.getByLabelText("Trecho"), { target: { value: "2" } });
    click("Copiar de Verso");
    expect(labels(2)[0]).toBe("D, semibreve, tônica");
    fireEvent.change(screen.getByLabelText("Trecho"), { target: { value: "1" } });
    expect(screen.queryByRole("button", { name: /Copiar de/ })).toBeNull();
    click("Salvar música");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar música" })).toBeNull());
    const [song] = await getSongs();
    expect(song.lines.map((l) => [l.section, l.bars.flat().map((s) => s.midi)])).toEqual([[0, [31, 38]], [2, [31, 38]]]);
  });

  it("acompanha o tom escolhido e, editada nele, volta certa ao tom da cifra", async () => {
    await open({ transpose: 2 });
    fret("E1", 5); // A no tom de A
    expect(labels(1)[0]).toBe("A, semínima, tônica");
    click("Estudar");
    click("Voltar ao tom da cifra");
    click("Linha");
    expect(labels(1)[0]).toBe("G, semínima, tônica");
  });

  it("toca a linha no lugar do baixo da base e acende a nota que soa", async () => {
    await open({ bpm: 60 });
    click("semibreve");
    fret("D2", 5); // G2, uma oitava acima do baixo da base
    fret("D2", 0);
    const before = audio.tones().length;
    click("Tocar");
    act(() => audio.advanceTo(4.5)); // contagem de 4 s
    const heard = audio.tones().slice(before).map((t) => Math.round(t.frequency));
    expect(heard).toContain(98);
    expect(heard).not.toContain(49);
    expect(button("G, semibreve, tônica").className).toContain("line-step-on");
    fret("E1", 3); // tocando, o braço não escreve
    expect(labels(1)).toHaveLength(1);
    click("Parar");
  });

  it("em Estudar, a música toca com a linha, e dá para voltar ao baixo da base", async () => {
    await open();
    expect(screen.queryByRole("button", { name: "Minha linha" })).toBeNull();
    click("Preencher com a tônica");
    click("Estudar");
    expect(button("Minha linha")).toHaveAttribute("aria-pressed", "true");
    click("Minha linha");
    expect(button("Minha linha")).toHaveAttribute("aria-pressed", "false");
  });

  it("acorde não entendido no caminho não quebra", async () => {
    useAppStore.setState({ songDraft: null });
    const song = await createSong({ title: "T", text: "[Verso]\nG  C7x  D" });
    useAppStore.setState({ songDraft: draftFromSong(song) });
    render(<Songs />);
    click("Linha");
    click("Preencher com a tônica");
    expect(labels(2)[0]).toBe("pausa");
    expect(labels(3)[0]).toBe("D, semibreve, tônica");
  });

  it("duas versões da seção com levadas diferentes, salvas e trocáveis", async () => {
    await open();
    const levada = (id: string) => fireEvent.change(screen.getByLabelText("Levada"), { target: { value: id } });
    levada("balada");
    expect(labels(1)).toEqual(["G, semínima pontuada, tônica", "G, colcheia, tônica", "D, mínima, 5"]);
    click("Nova versão");
    levada("oitavas");
    expect(labels(1)).toHaveLength(8);
    click("Salvar música");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar música" })).toBeNull());
    expect((await getSongs())[0].lines.map((l) => [l.name, l.bars[0].length, l.active])).toEqual([
      ["Versão 1", 3, false],
      ["Versão 2", 8, true],
    ]);
    const versions = screen.getByLabelText<HTMLSelectElement>("Versão");
    fireEvent.change(versions, { target: { value: versions.options[0].value } });
    expect(labels(1)).toHaveLength(3);
  });

  it("travar ritmo muda só as notas; travar notas muda só o ritmo", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Levada"), { target: { value: "balada" } });
    click("Travar ritmo");
    fret("A1", 2);
    fret("A1", 5);
    expect(labels(1)).toEqual(["B, semínima pontuada, 3", "D, colcheia, 5", "D, mínima, 5"]);
    expect(button("colcheia")).toBeDisabled();
    click("Travar notas");
    fret("E1", 3);
    fireEvent.change(screen.getByLabelText("Levada"), { target: { value: "firme" } });
    expect(labels(1)).toEqual(["B, mínima, 3", "D, mínima, 5"]);
  });

  it("linha de seção apagada do texto pode ser trazida para outra", async () => {
    const line = { id: "x", section: null, name: "Versão 1", transpose: 0, active: true, bars: [[{ figure: "minima" as const, midi: 31, string: 0 }]] };
    await open({ lines: [line] });
    click("Trazer linha de seção apagada");
    expect(labels(1)[0]).toBe("G, mínima, tônica");
    expect(screen.queryByRole("button", { name: /Trazer linha/ })).toBeNull();
  });
});
