import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Database from "@tauri-apps/plugin-sql";
import { replaceChord, songChords } from "../engine/chord-sheet";
import { createSqlite, type SqliteDouble } from "../test/sqlite";
import { _resetDbSingleton } from "./database";
import { clearDbFailure, DbError } from "./failure";
import {
  _resetSongsFallback,
  createSong,
  deleteSong,
  getSongs,
  readSong,
  updateSong,
} from "./songs";

vi.mock("@tauri-apps/plugin-sql", () => ({ default: { load: vi.fn() } }));

// Letra inventada: o repositório é público.
const SHEET = [
  "Canto de Exemplo",
  "Banda Fictícia",
  "",
  "Tom: G",
  "",
  "\u200B[Verso]",
  "\u200BG        D9  ( D4  D )",
  "\u200BO sol nasceu na serra",
  "\u200B[Refrão]",
  "\u200BC   G",
].join("\r\n");

function restartApp() {
  _resetDbSingleton();
  _resetSongsFallback();
}

beforeEach(() => {
  restartApp();
  vi.mocked(Database.load).mockReset();
});

describe.skipIf(!createSqlite)("músicas em SQLite real", () => {
  let db: SqliteDouble;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    db = createSqlite!();
    vi.mocked(Database.load).mockResolvedValue(db as never);
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    expect(warn).not.toHaveBeenCalled(); // warn = SQL falhou e caiu pra memória
    warn.mockRestore();
  });

  it("reabre igual depois de fechar o app, com todos os acordes", async () => {
    const saved = await createSong({
      text: SHEET,
      timeSignature: { count: 6, unit: 8 },
      bpm: 72,
      transpose: -3,
      ninthMode: "dominant",
      beats: [null, 1.5, null, null, 6, null],
    });
    expect(saved).toMatchObject({ title: "Canto de Exemplo", artist: "Banda Fictícia", key: "G" });
    restartApp();
    const [reopened] = await getSongs();
    expect(reopened).toEqual(saved);
    const chords = songChords(readSong(reopened));
    expect(chords.map((c) => c.symbol)).toEqual(["G", "D9", "D4", "D", "C", "G"]);
    expect(chords[1].chord!.tones.map((t) => t.degree)).toContain("b7");
  });

  it("banco da versão anterior ganha a troca de tom sem perder músicas", async () => {
    await createSong({ text: SHEET, bpm: 80 });
    await db.execute("ALTER TABLE songs DROP COLUMN transpose");
    await db.execute("DELETE FROM schema_migrations WHERE version = 3");
    restartApp();
    expect(await getSongs()).toMatchObject([{ title: "Canto de Exemplo", bpm: 80, transpose: 0 }]);
    // Parou entre criar a coluna e registrar a versão: abrir de novo não quebra.
    await db.execute("DELETE FROM schema_migrations WHERE version = 3");
    restartApp();
    expect(await getSongs()).toHaveLength(1);
  });

  it("linha de baixo volta igual, acompanha a seção e recusa lixo", async () => {
    const line = {
      id: "l1", section: 1, name: "Versão 1", transpose: 0, active: true,
      bars: [[{ figure: "minima" as const, midi: 31, string: 0 }, { figure: "pausa-seminima" as const, midi: null, string: null }]],
    };
    const song = await createSong({ text: SHEET, lines: [line] });
    restartApp();
    expect((await getSongs())[0].lines).toEqual([line]);
    await updateSong(song.id, { text: `[Introdução]\nG\n\n${song.text.slice(song.text.indexOf("[Verso]"))}\n\n[Final]\nG` });
    restartApp();
    const [moved] = await getSongs();
    expect(readSong(moved).sections[moved.lines[0].section!].name).toBe(readSong(song).sections[1].name);
    await expect(updateSong(song.id, { lines: [{ ...line, section: 99 }] })).rejects.toThrow("Linha de baixo inválida");
  });

  it("banco sem a coluna das linhas é atualizado sem perder músicas", async () => {
    await createSong({ text: SHEET });
    await db.execute("ALTER TABLE songs DROP COLUMN lines");
    await db.execute("DELETE FROM schema_migrations WHERE version = 4");
    restartApp();
    expect(await getSongs()).toMatchObject([{ title: "Canto de Exemplo", lines: [] }]);
  });

  it("corrigir um acorde e inserir outro mantém as durações dos demais", async () => {
    const song = await createSong({ text: SHEET, beats: [8, null, null, null, 2, 6] });
    const [, d9] = songChords(readSong(song));
    await updateSong(song.id, { text: replaceChord(song.text, d9, "D/F#") });
    restartApp();
    let [reopened] = await getSongs();
    expect(songChords(readSong(reopened))[1].symbol).toBe("D/F#");
    expect(reopened.beats).toEqual([8, null, null, null, 2, 6]);

    await updateSong(song.id, { text: reopened.text.replace("C   G", "C  Em  G") });
    restartApp();
    [reopened] = await getSongs();
    expect(reopened.beats).toEqual([8, null, null, null, 2, null, 6]);
  });

  it("atualiza só o que veio, aceita limpar tom e BPM, e não duplica", async () => {
    const song = await createSong({ text: SHEET, bpm: 90 });
    await updateSong(song.id, { title: "Outro nome" });
    expect(await getSongs()).toMatchObject([{ title: "Outro nome", bpm: 90, key: "G" }]);
    await updateSong(song.id, { bpm: null, key: null });
    expect(await getSongs()).toMatchObject([{ title: "Outro nome", bpm: null, key: null }]);
  });

  it("lista em ordem alfabética e exclui só a escolhida", async () => {
    const b = await createSong({ text: "G D", title: "Brisa" });
    await createSong({ text: "G D", title: "Água" });
    expect((await getSongs()).map((s) => s.title)).toEqual(["Água", "Brisa"]);
    await deleteSong(b.id);
    restartApp();
    expect((await getSongs()).map((s) => s.title)).toEqual(["Água"]);
  });

  it("recusa dados inválidos sem gravar nada", async () => {
    const bad = [
      [{ text: " \n" }, "Cole a cifra"],
      [{ text: "G D" }, "título"],
      [{ text: "G D", title: "X", key: "H" }, "Tom"],
      [{ text: "G D", title: "X", timeSignature: { count: 5, unit: 4 } }, "Compasso"],
      [{ text: "G D", title: "X", bpm: 0 }, "BPM"],
      [{ text: "G D", title: "X", bpm: NaN }, "BPM"],
      [{ text: "G D", title: "X", beats: [4] }, "durações"],
      [{ text: "G D", title: "X", beats: [4, 0.3] }, "inválida"],
    ] as const;
    for (const [input, message] of bad) {
      await expect(createSong(input as never), message).rejects.toThrow(message);
    }
    await expect(updateSong("nao-existe", { title: "X" })).rejects.toThrow("não encontrada");
    expect(await getSongs()).toEqual([]);
  });
});

describe("sem banco", () => {
  beforeEach(() => {
    vi.mocked(Database.load).mockRejectedValue(new Error("sem banco"));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearDbFailure();
  });

  it("modo web: funciona em memória, com um aviso só", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const song = await createSong({ text: SHEET });
    await updateSong(song.id, { bpm: 80 });
    expect(await getSongs()).toMatchObject([{ bpm: 80 }]);
    await deleteSong(song.id);
    expect(await getSongs()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("app instalado: lança em vez de fingir que salvou", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(createSong({ text: SHEET })).rejects.toBeInstanceOf(DbError);
    await expect(getSongs()).rejects.toBeInstanceOf(DbError);
    await expect(deleteSong("x")).rejects.toBeInstanceOf(DbError);
  });
});
