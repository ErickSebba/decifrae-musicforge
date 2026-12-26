import { beforeEach, describe, expect, it, vi } from "vitest";
import Database from "@tauri-apps/plugin-sql";
import { parseChordSheet } from "../engine/chord-sheet";
import type { Take } from "../engine/improv";
import { buildSongChart } from "../engine/song-chart";
import { createSqlite } from "../test/sqlite";
import { _resetDbSingleton, initDb } from "./database";
import { _resetTakesFallback, deleteSongTakes, deleteTake, getTakes, saveTake } from "./takes";

vi.mock("@tauri-apps/plugin-sql", () => ({ default: { load: vi.fn() } }));

const FOUR = { count: 4, unit: 4 };
const take = (id: string, songId: string, minute: number): Take => ({
  id, songId, createdAt: `2026-12-26T10:0${minute}:00.000Z`, section: "Verso",
  chords: buildSongChart(parseChordSheet("[Verso]\nG  D"), FOUR)[0].chords,
  lapBeats: 8, timeSignature: FOUR, key: "G", transpose: 0, bpm: 80, challenge: "none",
  notes: [{ beat: 0.02, beats: 1, midi: 31, stringIndex: 0, fret: 3 }],
});

beforeEach(() => {
  _resetDbSingleton();
  _resetTakesFallback();
});

/** As mesmas ações no banco e na memória. */
async function scenario() {
  for (const t of [take("a", "s1", 1), take("b", "s1", 2), take("c", "s2", 3), take("d", "s2", 4)]) await saveTake(t);
  await deleteTake("c");
}
const ids = async (song: string) => (await getTakes(song)).map((t) => t.id);

describe.skipIf(!createSqlite)("no banco", () => {
  it("guarda por música, do mais novo ao mais antigo, e sobrevive a reabrir", async () => {
    vi.mocked(Database.load).mockResolvedValue(createSqlite!() as never);
    await scenario();
    _resetDbSingleton();
    expect(await ids("s1")).toEqual(["b", "a"]);
    expect((await getTakes("s1"))[1]).toEqual(take("a", "s1", 1));
    await deleteSongTakes("s1");
    expect([await ids("s1"), await ids("s2")]).toEqual([[], ["d"]]);
  });
  it("registro ilegível fica de fora", async () => {
    vi.mocked(Database.load).mockResolvedValue(createSqlite!() as never);
    await saveTake(take("a", "s1", 1));
    const db = await initDb();
    await db.execute("INSERT INTO song_takes (id, song_id, created_at, data) VALUES ('x', 's1', 'z', '{')");
    expect(await ids("s1")).toEqual(["a"]);
  });
});

it("sem banco, guarda em memória", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(Database.load).mockRejectedValue(new Error("sem Tauri"));
  await scenario();
  expect([await ids("s1"), await ids("s2")]).toEqual([["b", "a"], ["d"]]);
});
