import { beforeEach, expect, it, vi } from "vitest";
import { initDb } from "./database";
import { _resetStudyTrackFallback, deleteBook, getStudyBooks } from "./study-track";

vi.mock("./database", () => ({ initDb: vi.fn() }));

beforeEach(() => {
  _resetStudyTrackFallback();
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("sem SQLite: livro semeado que foi apagado não volta na leitura seguinte", async () => {
  await getStudyBooks();
  await deleteBook("seed-simandl");
  expect((await getStudyBooks()).map((b) => b.title)).not.toContain("Simandl");
});

it("sem SQLite: apagar todos os livros deixa a lista vazia", async () => {
  for (const book of await getStudyBooks()) await deleteBook(book.id);
  expect(await getStudyBooks()).toEqual([]);
});
