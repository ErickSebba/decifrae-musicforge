import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StudyTrackPanel } from "./StudyTrackPanel";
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

// Usa o fallback em memória de verdade: o que importa é o que sobra guardado.

beforeEach(() => {
  _resetStudyTrackFallback();
});

async function seed() {
  const book = await createBook("Método A");
  // O fallback nasce com livros semeados; tira todos pra lista ter só os do teste.
  for (const b of await getStudyBooks()) if (b.id !== book.id) await deleteBook(b.id);
  const full = await addChapter(book.id, "Fundamentos");
  const empty = await addChapter(book.id, "Vazio");
  await addExercise(full.id, "Postura");
  await addExercise(full.id, "Afinação");
  return { book, full, empty };
}

async function renderPanel() {
  render(<StudyTrackPanel />);
  await screen.findByText("Método A");
}

it("se salvar falhar, o texto digitado continua no campo", async () => {
  await seed();
  await renderPanel();
  const field = screen.getByPlaceholderText("Título do livro");
  fireEvent.change(field, { target: { value: "Método C" } });

  const uuid = vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
    throw new Error("falhou");
  });
  fireEvent.click(screen.getByRole("button", { name: "Novo livro" }));
  expect(await screen.findByText("falhou")).toBeInTheDocument();
  uuid.mockRestore();
  expect(field).toHaveValue("Método C");
});

describe("StudyTrackPanel — confirmação ao remover", () => {
  it("remover livro mostra o que vai junto e não apaga antes do Sim", async () => {
    const { book } = await seed();
    await renderPanel();

    fireEvent.click(screen.getByTitle("Remover livro"));

    expect(
      screen.getByText('Remover "Método A", 2 capítulos e 2 exercícios?')
    ).toBeInTheDocument();
    expect(await getStudyBooks()).toHaveLength(1);
    expect(await getChapters(book.id)).toHaveLength(2);
  });

  it("Não cancela e mantém livro, capítulos e exercícios", async () => {
    const { book, full } = await seed();
    await renderPanel();

    fireEvent.click(screen.getByTitle("Remover livro"));
    fireEvent.click(screen.getByRole("button", { name: "Não" }));

    expect(screen.queryByRole("button", { name: "Sim" })).not.toBeInTheDocument();
    expect(screen.getByTitle("Remover livro")).toBeInTheDocument();
    expect(await getChapters(book.id)).toHaveLength(2);
    expect(await getExercises(full.id)).toHaveLength(2);
  });

  it("Sim remove só o livro escolhido, com capítulos e exercícios", async () => {
    const { book, full } = await seed();
    await createBook("Método B");
    await renderPanel();

    fireEvent.click(screen.getAllByTitle("Remover livro")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Sim" }));

    await waitFor(() => expect(screen.queryByText("Método A")).not.toBeInTheDocument());
    expect(screen.getByText("Método B")).toBeInTheDocument();
    expect((await getStudyBooks()).map((b) => b.title)).toEqual(["Método B"]);
    expect(await getChapters(book.id)).toHaveLength(0);
    expect(await getExercises(full.id)).toHaveLength(0);
  });

  it("capítulo com exercícios pede confirmação; capítulo vazio sai direto", async () => {
    const { book } = await seed();
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Expandir" }));

    fireEvent.click(screen.getAllByTitle("Remover capítulo")[0]);
    expect(screen.getByText('Remover "Fundamentos" e 2 exercícios?')).toBeInTheDocument();
    expect(await getChapters(book.id)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Não" }));

    fireEvent.click(screen.getAllByTitle("Remover capítulo")[1]);
    await waitFor(() => expect(screen.queryByText("Vazio")).not.toBeInTheDocument());
    expect((await getChapters(book.id)).map((c) => c.title)).toEqual(["Fundamentos"]);
  });
});
