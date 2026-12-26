import { beforeEach, describe, expect, it, vi } from "vitest";
import Database from "@tauri-apps/plugin-sql";
import { createSqlite } from "../test/sqlite";
import { _resetDbSingleton } from "./database";
import { _resetEarConfusionsFallback, getConfusions, saveEase, saveMiss } from "./ear-confusions";

vi.mock("@tauri-apps/plugin-sql", () => ({ default: { load: vi.fn() } }));

beforeEach(() => {
  _resetDbSingleton();
  _resetEarConfusionsFallback();
});

/** As mesmas ações, no banco e na memória, têm de dar o mesmo resultado. */
async function scenario() {
  await Promise.all([saveMiss("degrees", "3", "b3"), saveMiss("degrees", "3", "b3"), saveMiss("degrees", "4", "3")]);
  await saveMiss("intervals", "3", "4");
  await saveEase("degrees", "3");
  return getConfusions();
}
const EXPECTED = [
  { mode: "degrees", expected: "3", answered: "b3", misses: 2, score: 1.5 },
  { mode: "degrees", expected: "4", answered: "3", misses: 1, score: 1 },
  { mode: "intervals", expected: "3", answered: "4", misses: 1, score: 1 },
];

describe.skipIf(!createSqlite)("no banco", () => {
  it("soma erros simultâneos, alivia só o item acertado e sobrevive a reabrir o app", async () => {
    vi.mocked(Database.load).mockResolvedValue(createSqlite!() as never);
    expect(await scenario()).toEqual(EXPECTED);
    _resetDbSingleton();
    expect(await getConfusions()).toEqual(EXPECTED);
  });
});

it("sem banco, guarda em memória com as mesmas contas", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(Database.load).mockRejectedValue(new Error("sem Tauri"));
  expect(await scenario()).toEqual(EXPECTED);
});
