import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { initDb } from "../db/database";
import {
  _resetStudyTrackFallback,
  addChapter,
  addExercise,
  createBook,
  deleteBook,
  getChapters,
  getExercises,
  getStudyBooks,
} from "../db/study-track";
import { StudyTrackPanel } from "./StudyTrackPanel";

/**
 * Trilha de estudo (3.2) ponta a ponta: a tela roda sobre o CRUD real no fallback em
 * memória, e cada ação é conferida na tela E no que ficou guardado. A exclusão pela tela
 * (com confirmação) tem arquivo próprio: StudyTrackPanel.delete.test.tsx.
 */
vi.mock("../db/database", () => ({ initDb: vi.fn() }));

beforeEach(() => {
  _resetStudyTrackFallback();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

/** Botões pelo nome acessível ou, nos de ícone, pela descrição (title). */
function buttons(name: RegExp): HTMLElement[] {
  const byName = screen.queryAllByRole("button", { name });
  return byName.length > 0 ? byName : screen.queryAllByRole("button", { description: name });
}
const click = (name: RegExp, index = 0) => fireEvent.click(buttons(name)[index]);

/** Só os livros dados, sem os 6 semeados — deixa os botões por linha sem ambiguidade. */
async function onlyBooks(...titles: string[]) {
  const seeded = await getStudyBooks();
  const books = [];
  for (const title of titles) books.push(await createBook(title));
  for (const book of seeded) await deleteBook(book.id);
  return books;
}

async function renderPanel(firstTitle: string) {
  render(<StudyTrackPanel />);
  await screen.findByText(firstTitle);
}

/** O botão de abrir capítulo hoje só tem o símbolo "▸" como nome. */
const expandChapter = () => fireEvent.click(screen.getByRole("button", { name: /^▸$|^expandir/i }));

/** Ordem de leitura dos textos na tela. */
const shownOrder = (pattern: RegExp) => screen.getAllByText(pattern).map((el) => el.textContent);

describe("livros", () => {
  it("começa com os 6 livros, todos não iniciados", async () => {
    await renderPanel("Hal Leonard Bass Method");
    for (const title of ["Jaco Pastorius Bass Method", "Simandl", "Ariane Cap", "Rufus Reid", "Gary Willis"]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
    expect(screen.getAllByText("Não iniciado")).toHaveLength(6);
  });

  it("cadastra livro com autor e limpa o formulário", async () => {
    await onlyBooks("Livro A");
    await renderPanel("Livro A");
    const title = screen.getByPlaceholderText(/Título do livro/);
    fireEvent.change(title, { target: { value: "Método novo" } });
    fireEvent.change(screen.getByPlaceholderText(/Autor/), { target: { value: "Fulana" } });
    click(/Novo livro/);

    expect(await screen.findByText(/Método novo/)).toBeInTheDocument();
    expect(screen.getByText("Fulana")).toBeInTheDocument();
    await waitFor(() => expect(title).toHaveValue(""));
  });

  it("título em branco não cria livro", async () => {
    await onlyBooks("Livro A");
    await renderPanel("Livro A");
    fireEvent.change(screen.getByPlaceholderText(/Título do livro/), { target: { value: "   " } });
    click(/Novo livro/);
    expect(await getStudyBooks()).toHaveLength(1);
  });

  it("renomeia com Enter, desiste com Escape e recusa nome vazio com mensagem", async () => {
    await onlyBooks("Livro A");
    await renderPanel("Livro A");
    const rename = (from: string, to: string, key: string) => {
      click(/Renomear livro/);
      const input = screen.getByDisplayValue(from);
      fireEvent.change(input, { target: { value: to } });
      fireEvent.keyDown(input, { key });
    };

    rename("Livro A", "Livro B", "Enter");
    expect(await screen.findByText("Livro B")).toBeInTheDocument();
    rename("Livro B", "descartado", "Escape");
    expect(await screen.findByText("Livro B")).toBeInTheDocument();
    rename("Livro B", " ", "Enter");
    expect(await screen.findByText(/precisa de título/)).toBeInTheDocument();
    expect((await getStudyBooks())[0].title).toBe("Livro B");
  });

  it("reordena livros", async () => {
    await onlyBooks("Livro A", "Livro B");
    await renderPanel("Livro A");
    click(/Mover para baixo/, 0);
    await waitFor(() => expect(shownOrder(/^Livro [AB]$/)).toEqual(["Livro B", "Livro A"]));
  });
});

describe("capítulos, exercícios e status", () => {
  it("cadastra capítulo e exercício pela tela", async () => {
    const [book] = await onlyBooks("Livro A");
    await renderPanel("Livro A");
    click(/Expandir/);
    expect(screen.getByText(/Sem capítulos/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Novo capítulo/), { target: { value: "Postura" } });
    click(/\+ Capítulo/);
    await screen.findByText("Postura");

    expandChapter();
    fireEvent.change(screen.getByPlaceholderText(/Novo exercício/), { target: { value: "Ex 1" } });
    click(/\+ Exercício/);
    await screen.findByText("Ex 1");

    const [chapter] = await getChapters(book.id);
    expect((await getExercises(chapter.id)).map((e) => e.label)).toEqual(["Ex 1"]);
  });

  it("capítulo sem exercícios alterna o próprio status e o livro acompanha", async () => {
    const [book] = await onlyBooks("Livro A");
    await addChapter(book.id, "Cap 1");
    await renderPanel("Livro A");
    click(/Expandir/);

    for (const label of ["Em andamento", "Concluído", "Não iniciado"]) {
      fireEvent.click(screen.getByRole("button", { name: /Não iniciado|Em andamento|Concluído/ }));
      // um no capítulo (clicável) e um no livro (derivado)
      await waitFor(() => expect(screen.getAllByText(label)).toHaveLength(2));
    }
  });

  it("com exercícios, capítulo e livro derivam: parcial = em andamento, tudo = concluído", async () => {
    const [book] = await onlyBooks("Livro A");
    const chapter = await addChapter(book.id, "Cap 1");
    await addExercise(chapter.id, "Ex 1");
    await addExercise(chapter.id, "Ex 2");
    await renderPanel("Livro A");
    click(/Expandir/);
    // Status do capítulo deixa de ser clicável: só os dos exercícios são botões.
    const statusButtons = () =>
      screen.queryAllByRole("button", { name: /Não iniciado|Em andamento|Concluído/ });
    expect(statusButtons()).toHaveLength(0);
    expandChapter();
    expect(statusButtons()).toHaveLength(2);

    const advance = async (index: number, label: string) => {
      fireEvent.click(statusButtons()[index]);
      await waitFor(() => expect(statusButtons()[index]).toHaveTextContent(label));
    };
    await advance(0, "Em andamento");
    await advance(0, "Concluído");
    expect(screen.getAllByText("Em andamento")).toHaveLength(2); // livro e capítulo

    await advance(1, "Em andamento");
    await advance(1, "Concluído");
    expect(screen.getAllByText("Concluído")).toHaveLength(4);
    expect((await getExercises(chapter.id)).map((e) => e.status)).toEqual(["concluido", "concluido"]);
  });
});

describe("importar sumário", () => {
  it("mostra a prévia antes de gravar e acrescenta depois do que já existe", async () => {
    const [book] = await onlyBooks("Livro A");
    await addChapter(book.id, "Já existia");
    await renderPanel("Livro A");
    click(/Expandir/);
    click(/Importar sumário/);
    fireEvent.change(screen.getByPlaceholderText(/Cole o sumário/), {
      target: { value: "Capítulo 1 — Base\n    Postura\n    Afinação\nCapítulo 2 — Ritmo" },
    });

    expect(screen.getByText(/2 capítulos, 2 exercícios/)).toBeInTheDocument();
    expect(await getChapters(book.id)).toHaveLength(1); // prévia não grava

    fireEvent.click(screen.getByRole("button", { name: "Importar" }));
    await screen.findByText("Capítulo 2 — Ritmo");

    const chapters = await getChapters(book.id);
    expect(chapters.map((c) => c.title)).toEqual([
      "Já existia",
      "Capítulo 1 — Base",
      "Capítulo 2 — Ritmo",
    ]);
    expect((await getExercises(chapters[1].id)).map((e) => e.label)).toEqual(["Postura", "Afinação"]);
  });
});
