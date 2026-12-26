import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "./database";
import { _resetContentEntriesFallback, getContentEntries } from "./content-entries";
import { _resetExerciseProgressFallback, getExerciseProgress, saveExerciseResult } from "./exercise-progress";
import { DbError, clearDbFailure, getDbFailure } from "./failure";
import {
  _resetPracticeDiaryFallback,
  createExercise,
  getExercises,
} from "./practice-diary";
import { _resetStudyTrackFallback, createBook, getStudyBooks } from "./study-track";
import { _resetTheoryMapFallback, getTheoryMapProgress, setTheoryNodeStatus } from "./theory-map-progress";

/**
 * App instalado (com Tauri): uma falha do SQLite não pode jogar o módulo pra memória, senão
 * tudo que for registrado depois some ao fechar. Tem que avisar e voltar ao banco em seguida.
 */
vi.mock("./database", () => ({ initDb: vi.fn() }));

const db = { select: vi.fn(), execute: vi.fn() };

beforeEach(() => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  _resetContentEntriesFallback();
  _resetExerciseProgressFallback();
  _resetPracticeDiaryFallback();
  _resetStudyTrackFallback();
  _resetTheoryMapFallback();
  clearDbFailure();
  db.select.mockReset().mockResolvedValue([]);
  db.execute.mockReset().mockResolvedValue(undefined);
  vi.mocked(initDb).mockReset().mockResolvedValue(db as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const boom = new Error("database is locked");
const input = { name: "Groove", category: "", complexity: 1 };

describe("escrita falhou uma vez", () => {
  const writes: [string, () => Promise<unknown>][] = [
    ["diário", () => createExercise(input)],
    ["progresso", () => saveExerciseResult("tap", "l1-seminimas", 1, true)],
    ["trilha", () => createBook("Livro")],
    ["mapa", () => setTheoryNodeStatus("modos", "estudando", "manual")],
  ];

  it.each(writes)("%s: lança, avisa e a tentativa seguinte grava no banco", async (_name, write) => {
    db.execute.mockRejectedValueOnce(boom);
    await expect(write()).rejects.toBeInstanceOf(DbError);
    expect(getDbFailure()?.operation).toBe("write");

    db.execute.mockClear();
    await write();
    expect(db.execute).toHaveBeenCalled();
  });
});

describe("leitura falhou uma vez", () => {
  const reads: [string, () => Promise<unknown>][] = [
    ["diário", () => getExercises()],
    ["progresso", () => getExerciseProgress()],
    ["trilha", () => getStudyBooks()],
    ["mapa", () => getTheoryMapProgress()],
    ["Central de Conteúdo", () => getContentEntries()],
  ];

  it.each(reads)("%s: lança em vez de mostrar lista vazia, e depois lê do banco", async (_name, read) => {
    db.select.mockRejectedValueOnce(boom);
    await expect(read()).rejects.toBeInstanceOf(DbError);
    expect(getDbFailure()?.operation).toBe("read");

    db.select.mockClear();
    await read();
    expect(db.select).toHaveBeenCalled();
  });
});

it("falha ao semear a Central não fica guardada", async () => {
  vi.mocked(initDb).mockRejectedValueOnce(boom);
  await expect(getContentEntries()).rejects.toBeInstanceOf(DbError);
  await expect(getContentEntries()).resolves.toEqual([]);
});

it("banco que não abre também não vira memória", async () => {
  vi.mocked(initDb).mockRejectedValueOnce(boom);
  await expect(createExercise(input)).rejects.toBeInstanceOf(DbError);
  db.select.mockResolvedValue([]);
  expect(await getExercises()).toEqual([]);
  expect(db.select).toHaveBeenCalled();
});
