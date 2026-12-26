import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { initDb } from "../db/database";
import { _resetSongsFallback, createSong, getSongs } from "../db/songs";
import { installFakeAudio, uninstallFakeAudio } from "../test/fake-audio";
import { useAppStore } from "../store/useAppStore";
import { Songs } from "./Songs";

vi.mock("../db/database", () => ({ initDb: vi.fn() }));

// Cifra inventada para o teste: nona sem sétima, passagem, tablatura e um símbolo ilegível.
const SHEET = [
  "Rua de Teste",
  "Banda Inventada",
  "",
  "Tom: G",
  "",
  "[Intro] G  D9",
  "",
  "[Verso]",
  "G         D9 ( D4  D )",
  "O sol che__gou aqui",
  "Em   C7x",
  "vou cantar",
  "",
  "[Solo]",
  "E|--0--2--|",
  "B|--1--3--|",
].join("\n");

beforeEach(() => {
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetSongsFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => vi.restoreAllMocks());

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

function paste(text = SHEET) {
  render(<Songs />);
  fireEvent.click(button("Colar cifra"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
  fireEvent.click(button("Ler cifra"));
}
async function save() {
  fireEvent.click(button("Salvar música"));
  await screen.findByText("Salva");
}

/** Em Estudar, o botão de salvar some quando não há o que gravar. */
async function saveInStudy() {
  fireEvent.click(button("Salvar música"));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar música" })).toBeNull());
}

describe("Músicas: colar", () => {
  it("sem músicas, explica o que fazer", async () => {
    render(<Songs />);
    expect(await screen.findByText("Nenhuma música ainda")).toBeInTheDocument();
  });

  it("texto sem acordes mostra o motivo e não perde o que foi colado", () => {
    paste("só uma frase comum");
    expect(screen.getByRole("alert")).toHaveTextContent("Não encontrei acordes");
    expect(screen.getByRole("textbox")).toHaveValue("só uma frase comum");
  });

  it("preenche os dados e mostra todos os acordes, com a letra limpa", () => {
    paste();
    expect(screen.getByLabelText("Título")).toHaveValue("Rua de Teste");
    expect(screen.getByLabelText("Artista")).toHaveValue("Banda Inventada");
    expect(screen.getByLabelText("Tom")).toHaveValue("G");
    const verse = within(screen.getByRole("region", { name: "Verso" }));
    expect(verse.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "G, 4 tempos",
      "D9, 2 tempos",
      "D4, 1 tempo, de passagem",
      "D, 1 tempo, de passagem",
      "Em, 4 tempos",
      "C7x, 4 tempos, não entendido",
    ]);
    expect(screen.getByRole("region", { name: "Verso" })).not.toHaveTextContent("_");
  });

  it("tablatura fica recolhida e fora da conta de acordes", () => {
    paste();
    const solo = screen.getByRole("region", { name: "Solo" });
    expect(solo.querySelector("details")).not.toHaveAttribute("open");
    expect(within(solo).queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Músicas: conferir", () => {
  it("leva ao acorde não entendido e corrige", () => {
    paste();
    fireEvent.click(button("1 acorde não entendido"));
    type("Acorde", "C7");
    fireEvent.click(button("Trocar"));
    expect(button("C7, 4 tempos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /não entendido/ })).not.toBeInTheDocument();
  });

  it("recusa correção ilegível sem mudar a cifra", () => {
    paste();
    fireEvent.click(button("Em, 4 tempos"));
    type("Acorde", "xyz");
    fireEvent.click(button("Trocar"));
    expect(screen.getByRole("alert")).toHaveTextContent("Acorde não reconhecido: xyz");
    expect(button("Em, 4 tempos")).toBeInTheDocument();
  });

  it("muda a duração de um acorde, avisa que a seção não fecha e volta à sugestão", () => {
    paste();
    const warning = /termina no meio de um compasso/;
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    fireEvent.click(button("Em, 4 tempos"));
    type("Duração do acorde", "2");
    expect(button("Em, 2 tempos, duração ajustada")).toBeInTheDocument();
    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(button("Salvar música")).toBeEnabled();
    fireEvent.click(button("Usar sugestão"));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  it("muda a seção inteira sem mexer nas outras", () => {
    paste();
    type("Duração de cada acorde em Intro", "8");
    const intro = within(screen.getByRole("region", { name: "Intro" }));
    expect(intro.getByText("4 compassos", { selector: "span" })).toBeInTheDocument();
    expect(intro.getAllByRole("button", { name: /8 tempos/ })).toHaveLength(2);
    expect(button("Em, 4 tempos")).toBeInTheDocument();
    type("Duração de cada acorde em Intro", "auto");
    expect(intro.getByText("2 compassos", { selector: "span" })).toBeInTheDocument();
  });

  it("6/8 recalcula as sugestões e conta em colcheias", () => {
    paste();
    fireEvent.click(button("6/8"));
    expect(button("Em, 6 colcheias")).toBeInTheDocument();
  });

  it('a opção do "9" muda as notas e só aparece quando importa', () => {
    paste();
    const intro = within(screen.getByRole("region", { name: "Intro" }));
    fireEvent.click(intro.getByRole("button", { name: /^D9/ }));
    expect(screen.getByText("Notas: D F# A E")).toBeInTheDocument();
    fireEvent.click(button("Nona e sétima"));
    expect(screen.getByText(/^Notas: D F# A C E$/)).toBeInTheDocument();
  });

  it("editar o texto mantém a duração dos acordes que ficaram", () => {
    paste();
    fireEvent.click(button("Em, 4 tempos"));
    type("Duração do acorde", "8");
    fireEvent.click(button("Editar texto"));
    type("Texto da cifra", SHEET.replace("[Intro] G  D9", "[Intro] G  A  D9"));
    fireEvent.click(button("Aplicar texto"));
    expect(button("A, 4 tempos")).toBeInTheDocument();
    expect(button("Em, 8 tempos, duração ajustada")).toBeInTheDocument();
  });
});

describe("Músicas: guardar", () => {
  it("salva, aparece na lista e reabre com os ajustes", async () => {
    paste();
    fireEvent.click(button("Em, 4 tempos"));
    type("Duração do acorde", "8");
    type("BPM", "72");
    await save();
    expect(button("Salvar música")).toBeDisabled();
    fireEvent.click(button("Voltar à lista"));
    fireEvent.click(await screen.findByRole("button", { name: /^Rua de Teste/ }));
    fireEvent.click(button("Conferir"));
    expect(screen.getByLabelText("BPM")).toHaveValue("72");
    expect(button("Em, 8 tempos, duração ajustada")).toBeInTheDocument();
  });

  it("salvar de novo atualiza a mesma música", async () => {
    paste();
    await save();
    type("Título", "Outro nome");
    await save();
    expect((await getSongs()).map((s) => s.title)).toEqual(["Outro nome"]);
  });

  it("dado inválido mostra o motivo e não grava", async () => {
    paste();
    type("BPM", "abc");
    fireEvent.click(button("Salvar música"));
    expect(await screen.findByRole("alert")).toHaveTextContent("BPM deve ficar entre");
    expect(await getSongs()).toEqual([]);
    expect(screen.getByLabelText("BPM")).toHaveValue("abc");
  });

  it("mudança feita durante a gravação continua por salvar, na mesma música", async () => {
    paste();
    fireEvent.click(button("Salvar música"));
    type("Título", "Mudou no meio");
    await waitFor(() => expect(button("Salvar música")).toBeEnabled());
    expect(screen.getByText("Não salva")).toBeInTheDocument();
    await save();
    expect((await getSongs()).map((s) => s.title)).toEqual(["Mudou no meio"]);
  });

  it("sair com mudanças pede confirmação", async () => {
    paste();
    fireEvent.click(button("Voltar à lista"));
    fireEvent.click(button("Continuar aqui"));
    expect(screen.getByLabelText("Título")).toHaveValue("Rua de Teste");
    fireEvent.click(button("Voltar à lista"));
    fireEvent.click(button("Descartar e sair"));
    expect(await screen.findByText("Nenhuma música ainda")).toBeInTheDocument();
  });

  it("trocar de módulo não perde o rascunho", () => {
    paste();
    type("Título", "Em andamento");
    document.body.innerHTML = "";
    render(<Songs />);
    expect(screen.getByLabelText("Título")).toHaveValue("Em andamento");
  });

  it("texto em edição sobrevive à troca de módulo e sair pergunta antes", async () => {
    paste();
    await save();
    fireEvent.click(button("Editar texto"));
    type("Texto da cifra", "G  Em");
    expect(screen.getByRole("status")).toHaveTextContent("Texto não aplicado");
    document.body.innerHTML = "";
    render(<Songs />);
    expect(screen.getByLabelText("Texto da cifra")).toHaveValue("G  Em");
    fireEvent.click(button("Voltar à lista"));
    expect(button("Descartar e sair")).toBeInTheDocument();
  });

  it("erro do texto some ao cancelar a edição", () => {
    paste();
    fireEvent.click(button("Editar texto"));
    type("Texto da cifra", "");
    fireEvent.click(button("Aplicar texto"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(button("Cancelar"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("cifra colada e ainda não lida sobrevive à troca de módulo", () => {
    render(<Songs />);
    fireEvent.click(button("Colar cifra"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: SHEET } });
    document.body.innerHTML = "";
    render(<Songs />);
    expect(screen.getByRole("textbox")).toHaveValue(SHEET);
  });

  it("salvar de novo antes de a primeira gravação terminar não duplica", async () => {
    paste();
    fireEvent.click(button("Salvar música"));
    document.body.innerHTML = "";
    render(<Songs />); // voltou de outro módulo: a tela nova não sabe que ainda está gravando
    fireEvent.click(button("Salvar música"));
    await screen.findByText("Salva");
    await waitFor(async () => expect(await getSongs()).toHaveLength(1));
  });

  it("excluir só depois de confirmar", async () => {
    await createSong({ text: SHEET });
    render(<Songs />);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir Rua de Teste" }));
    fireEvent.click(button("Não"));
    expect(await getSongs()).toHaveLength(1);
    fireEvent.click(button("Excluir Rua de Teste"));
    fireEvent.click(button("Sim, excluir"));
    expect(await screen.findByText("Nenhuma música ainda")).toBeInTheDocument();
    expect(await getSongs()).toEqual([]);
  });
});

describe("Músicas: estudar", () => {
  const study = () => {
    paste();
    fireEvent.click(button("Estudar"));
  };
  const at = (position: string) => document.querySelector(`[data-pos="${position}"]`)!;

  it("mostra a função das notas do acorde no braço, e o nome se pedir", () => {
    study();
    fireEvent.click(button("Em, 4 tempos"));
    expect(at("0-0")).toHaveTextContent("T"); // corda E solta
    expect(at("0-3")).toHaveTextContent("♭3"); // G
    expect(at("0-1")).toHaveTextContent(/^$/); // F não é do acorde
    fireEvent.click(button("Nota"));
    expect(at("0-3")).toHaveTextContent("G");
  });

  it("anda de acorde em acorde", () => {
    study();
    const now = () => screen.getByRole("status", { name: "Acorde atual" }).textContent;
    expect(now()).toBe("G");
    expect(button("Acorde anterior")).toBeDisabled();
    fireEvent.click(button("Próximo acorde"));
    expect(now()).toBe("D9");
  });

  it("muda o tom, guarda e volta ao escrito sem mexer na cifra", async () => {
    study();
    fireEvent.click(button("Meio tom acima"));
    fireEvent.click(button("Meio tom acima"));
    expect(screen.getByTestId("tom")).toHaveTextContent("A");
    expect(button("F#m, 4 tempos")).toBeInTheDocument();
    await saveInStudy();
    expect((await getSongs())[0]).toMatchObject({ transpose: 2, key: "G" });
    fireEvent.click(button("Conferir"));
    expect(button("Em, 4 tempos")).toBeInTheDocument();
    fireEvent.click(button("Estudar"));
    fireEvent.click(button("Voltar ao tom da cifra"));
    expect(button("Em, 4 tempos")).toBeInTheDocument();
  });

  it("acorde não entendido aponta para a correção", () => {
    study();
    fireEvent.click(button(/^C7x/));
    expect(screen.getByText(/Corrija em Conferir/)).toBeInTheDocument();
  });

  it("capotraste: já abre no tom que soa", () => {
    paste("Tom: A (forma dos acordes no tom de G)\nCapotraste na 2ª casa\n\nG  Em");
    fireEvent.click(button("Estudar"));
    expect(screen.getByTestId("tom")).toHaveTextContent("A");
    expect(button("F#m, 4 tempos")).toBeInTheDocument();
  });
});

describe("Músicas: tocar a base", () => {
  let audio: ReturnType<typeof installFakeAudio>;
  beforeEach(() => (audio = installFakeAudio()));
  afterEach(uninstallFakeAudio);
  const now = () => screen.getByRole("status", { name: "Acorde atual" }).textContent;
  const to = (sec: number) => act(() => audio.advanceTo(sec));
  const open = () => {
    paste();
    type("BPM", "120"); // 1 semínima = 0,5 s; contagem até 2,15 s
    fireEvent.click(button("Estudar"));
  };

  it("conta, acompanha os acordes e para no que estava soando", () => {
    open();
    fireEvent.click(button("Tocar base"));
    to(0.7);
    expect(button("Contagem 2")).toBeInTheDocument();
    to(4.5);
    expect(now()).toBe("D9");
    fireEvent.click(button("Parar"));
    expect(now()).toBe("D9");
    expect(audio.pendingFrames()).toBe(0);
  });

  it("repete só a seção escolhida", () => {
    open();
    type("Trecho", "0"); // Intro: G D9
    fireEvent.click(button("Tocar base"));
    to(6.5);
    expect(now()).toBe("G");
  });

  it("clicar em um acorde com a base tocando pula para ele", () => {
    open();
    fireEvent.click(button("Tocar base"));
    to(3);
    fireEvent.click(button("Em, 4 tempos"));
    to(3.5);
    expect(now()).toBe("Em");
    expect(button("Parar")).toBeInTheDocument();
  });

  it("mudar o tom ou sair da tela silencia", () => {
    open();
    fireEvent.click(button("Tocar base"));
    to(3);
    fireEvent.click(button("Meio tom acima"));
    expect(button("Tocar base")).toBeInTheDocument();
    fireEvent.click(button("Tocar base"));
    to(6);
    fireEvent.click(button("Conferir"));
    expect(audio.sounds.filter((s) => s.startsAt > 6).every((s) => s.cancelled)).toBe(true);
  });
});
