import { beforeEach, describe, expect, it, vi } from "vitest";
import Database from "@tauri-apps/plugin-sql";
import { createSqlite, type SqliteDouble } from "../test/sqlite";
import { _resetDbSingleton, initDb } from "./database";
import {
  _resetContentEntriesFallback,
  getContentEntries,
  updateContentEntryReview,
} from "./content-entries";
import {
  _resetExerciseProgressFallback,
  averageRatio,
  getExerciseProgress,
  getPracticeDays,
  saveExerciseResult,
} from "./exercise-progress";
import {
  _resetPracticeDiaryFallback,
  addSession,
  archiveExercise,
  createExercise,
  deleteSession,
  getExercises,
  getSessions,
  updateExercise,
} from "./practice-diary";
import {
  _resetStudyTrackFallback,
  addChapter,
  addExercise,
  createBook,
  deleteBook,
  getChapters,
  getExercises as getStudyExercises,
  getStudyBooks,
  importSyllabus,
  moveBook,
  moveChapter,
  moveExercise,
  removeExercise,
  renameChapter,
  renameExercise,
  setChapterOwnStatus,
  setExerciseStatus,
  updateBook,
} from "./study-track";
import {
  _resetTheoryMapFallback,
  getTheoryMapProgress,
  setTheoryNodeStatus,
} from "./theory-map-progress";

/**
 * Persistência contra um SQLite de verdade: o mesmo banco sobrevive a "reinícios" do app.
 * Os testes vizinhos mockam o SQL; aqui o SQL roda, então erro de coluna, migração que
 * perde dado ou linha órfã aparecem.
 */
vi.mock("@tauri-apps/plugin-sql", () => ({ default: { load: vi.fn() } }));

let db: SqliteDouble;

/** Fecha e reabre o app sobre o mesmo arquivo de banco. */
function restartApp() {
  _resetDbSingleton();
  _resetContentEntriesFallback();
  _resetExerciseProgressFallback();
  _resetPracticeDiaryFallback();
  _resetStudyTrackFallback();
  _resetTheoryMapFallback();
}

const count = async (table: string) =>
  (await db.select<{ n: number }[]>(`SELECT COUNT(*) AS n FROM ${table}`))[0].n;

describe.skipIf(!createSqlite)("persistência em SQLite real", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restartApp();
    db = createSqlite!();
    vi.mocked(Database.load).mockReset();
    vi.mocked(Database.load).mockResolvedValue(db as never);
    // Qualquer warn aqui = SQL falhou e o módulo caiu pro fallback em memória.
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    return () => {
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    };
  });

  describe("migrações", () => {
    /** Banco como a fase 3b deixou: só a tabela antiga do Tap. */
    async function createOldTapTable() {
      await db.execute(`CREATE TABLE tap_level_progress (
        level_id TEXT PRIMARY KEY, best_ratio REAL NOT NULL, passed INTEGER NOT NULL,
        attempts_count INTEGER NOT NULL, last_attempted_at TEXT NOT NULL)`);
      await db.execute(
        "INSERT INTO tap_level_progress VALUES ('l1-seminimas', 0.9, 1, 7, '2026-07-01T00:00:00.000Z')"
      );
    }
    const oldTableExists = async () =>
      (await db.select<unknown[]>(
        "SELECT name FROM sqlite_master WHERE name = 'tap_level_progress'"
      )).length > 0;

    it("instalação nova: registra as versões e semeia os 6 livros uma vez só, mesmo reabrindo", async () => {
      await initDb();
      restartApp();
      await initDb();

      const versions = await db.select<{ version: number }[]>(
        "SELECT version FROM schema_migrations ORDER BY version"
      );
      expect(versions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5]);
      expect(await getStudyBooks()).toHaveLength(6);
    });

    it("banco antigo: o progresso do Tap é preservado e a média nasce vazia, sem inventar histórico", async () => {
      await createOldTapTable();

      const [record] = await getExerciseProgress("tap");
      expect(record).toMatchObject({
        exerciseId: "l1-seminimas",
        bestRatio: 0.9,
        passed: true,
        attemptsCount: 7,
      });
      expect(averageRatio(record)).toBeNull();
      expect(await oldTableExists()).toBe(false);

      // Só a tentativa nova entra na média; as 7 antigas continuam contadas.
      await saveExerciseResult("tap", "l1-seminimas", 0.5, false);
      const [after] = await getExerciseProgress("tap");
      expect(averageRatio(after)).toBe(0.5);
      expect(after).toMatchObject({ bestRatio: 0.9, passed: true, attemptsCount: 8 });
    });

    it("queda entre copiar e apagar: ao reabrir converge sem duplicar", async () => {
      await createOldTapTable();
      const execute = db.execute;
      db.execute = async (sql, params) => {
        if (sql.includes("DROP TABLE IF EXISTS tap_level_progress")) throw new Error("queda");
        return execute(sql, params);
      };
      await expect(initDb()).rejects.toThrow("queda");
      db.execute = execute;

      restartApp();
      const records = await getExerciseProgress("tap");
      expect(records).toHaveLength(1);
      expect(records[0].attemptsCount).toBe(7);
      expect(await oldTableExists()).toBe(false);
    });

    it("livro semeado que o usuário apagou não volta ao reabrir", async () => {
      await deleteBook("seed-simandl");
      restartApp();
      const titles = (await getStudyBooks()).map((b) => b.title);
      expect(titles).toHaveLength(5);
      expect(titles).not.toContain("Simandl");
    });

    it("chamadas simultâneas compartilham uma única abertura do banco", async () => {
      await Promise.all([initDb(), initDb(), initDb()]);
      expect(Database.load).toHaveBeenCalledTimes(1);
    });
  });

  describe("progresso do app", () => {
    it("melhor, aprovação, média e dias sobrevivem ao reinício", async () => {
      await saveExerciseResult("tap", "l1-seminimas", 0.9, true);
      await saveExerciseResult("tap", "l1-seminimas", 0.5, false);
      restartApp();

      const [record] = await getExerciseProgress("tap");
      expect(record).toMatchObject({ bestRatio: 0.9, passed: true, attemptsCount: 2 });
      expect(averageRatio(record)).toBeCloseTo(0.7, 10);
      expect((await getPracticeDays()).map((d) => d.count)).toEqual([2]);
    });
  });

  describe("diário", () => {
    it("arquivar guarda o exercício e as sessões; editar mantém o que não mudou", async () => {
      const ex = await createExercise({ name: "Walking", category: "groove", complexity: 3, targetBpm: 120 });
      await addSession({ exerciseId: ex.id, practicedOn: "2026-07-01", bpm: 90, rating: 4, note: "ok" });
      await updateExercise(ex.id, { name: "Walking bass" });
      await archiveExercise(ex.id);
      restartApp();

      expect(await getExercises()).toEqual([]);
      expect(await getExercises(true)).toEqual([
        { ...ex, name: "Walking bass", archived: true },
      ]);
      expect(await getSessions(ex.id)).toMatchObject([
        { practicedOn: "2026-07-01", bpm: 90, durationMin: null, rating: 4, note: "ok" },
      ]);
      await expect(addSession({ exerciseId: ex.id })).rejects.toThrow("arquivado");
      expect(await count("practice_sessions")).toBe(1);
    });

    it("excluir sessão apaga só ela e não mexe no heatmap dos exercícios do app", async () => {
      const ex = await createExercise({ name: "Groove", category: "", complexity: 1 });
      const first = await addSession({ exerciseId: ex.id, practicedOn: "2026-07-01" });
      const second = await addSession({ exerciseId: ex.id, practicedOn: "2026-07-02" });
      await deleteSession(first.id);
      restartApp();

      expect((await getSessions()).map((s) => s.id)).toEqual([second.id]);
      expect(await getPracticeDays()).toEqual([]);
    });
  });

  describe("trilha de estudo", () => {
    it("apagar livro leva capítulos e exercícios dele, e só dele", async () => {
      const doomed = await createBook("Vai embora");
      const kept = await createBook("Fica");
      for (const book of [doomed, kept]) {
        for (const title of ["Cap 1", "Cap 2"]) {
          const ch = await addChapter(book.id, title);
          await addExercise(ch.id, "Ex 1");
          await addExercise(ch.id, "Ex 2");
        }
      }
      await deleteBook(doomed.id);
      restartApp();

      expect((await getStudyBooks()).map((b) => b.title)).not.toContain("Vai embora");
      expect((await getChapters(kept.id)).map((c) => c.title)).toEqual(["Cap 1", "Cap 2"]);
      // Nada órfão no banco: sobram exatamente os do livro que ficou.
      expect(await count("study_chapters")).toBe(2);
      expect(await count("study_exercises")).toBe(4);
    });

    it("importação, edição, ordem e status sobrevivem ao reinício", async () => {
      const book = await createBook("Metodo", "Autor");
      await importSyllabus(book.id, [
        { title: "Um", exercises: [{ label: "a" }, { label: "b" }, { label: "c" }] },
        { title: "Dois", exercises: [] },
      ]);
      const [one, two] = await getChapters(book.id);
      const [a, b, c] = await getStudyExercises(one.id);

      await updateBook(book.id, { title: "Método" });
      await renameChapter(two.id, "Capítulo dois");
      await setChapterOwnStatus(two.id, "em_andamento");
      await moveChapter(two.id, "up");
      await renameExercise(a.id, "A");
      await setExerciseStatus(b.id, "concluido");
      await moveExercise(b.id, "up");
      await removeExercise(c.id);
      await moveBook(book.id, "up");
      restartApp();

      const books = await getStudyBooks();
      expect(books[5]).toMatchObject({ title: "Método", author: "Autor" }); // era o 7º
      expect(await getChapters(book.id)).toMatchObject([
        { title: "Capítulo dois", ownStatus: "em_andamento" },
        { title: "Um", ownStatus: null },
      ]);
      expect(await getStudyExercises(one.id)).toMatchObject([
        { label: "b", status: "concluido" },
        { label: "A", status: "nao_iniciado" },
      ]);
    });

    it("mover além da ponta não altera a ordem", async () => {
      const before = (await getStudyBooks()).map((b) => b.id);
      await moveBook(before[0], "up");
      await moveBook(before[5], "down");
      expect((await getStudyBooks()).map((b) => b.id)).toEqual(before);
    });
  });

  it("Central de Conteúdo: revisão persiste e o conteúdo não é semeado de novo", async () => {
    await getContentEntries();
    await updateContentEntryReview("theory-dorian", "contem_erro", "rever a 6ª");
    restartApp();

    const entries = await getContentEntries();
    expect(entries).toHaveLength(38);
    expect(entries.find((e) => e.id === "theory-dorian")).toMatchObject({
      reviewStatus: "contem_erro",
      note: "rever a 6ª",
    });
    expect(entries.filter((e) => e.reviewStatus === "confirmado")).toHaveLength(11);
  });

  it("mapa de teoria: exercício salvo promove o tópico, e resultado pior não rebaixa", async () => {
    await saveExerciseResult("theory", "triades", 0.5, false);
    expect(await getTheoryMapProgress()).toMatchObject([{ nodeId: "triades", status: "estudando" }]);
    await saveExerciseResult("theory", "triades", 0.85, true);
    await saveExerciseResult("theory", "triades", 0.1, false);
    restartApp();
    expect(await getTheoryMapProgress()).toMatchObject([{ nodeId: "triades", status: "praticado" }]);
  });

  it("migração v5: o mapa nasce com o que já foi praticado, uma vez só", async () => {
    await saveExerciseResult("ear", "degrees:triade", 0.9, true);
    await saveExerciseResult("ear", "degrees:maior", 0.9, true);
    await db.execute("DELETE FROM theory_map_progress"); // como num banco anterior ao mapa
    await db.execute("DELETE FROM schema_migrations WHERE version = 5");
    restartApp();
    expect(await getTheoryMapProgress()).toMatchObject([{ nodeId: "ouvido-graus", status: "praticado" }]);

    await setTheoryNodeStatus("ouvido-graus", "nao_iniciado", "manual");
    restartApp();
    expect(await getTheoryMapProgress()).toEqual([]);
  });

  it("mapa de teoria: automático só promove; manual rebaixa e zera", async () => {
    await setTheoryNodeStatus("modos", "praticado", "auto");
    await setTheoryNodeStatus("modos", "estudando", "auto");
    restartApp();
    expect(await getTheoryMapProgress()).toMatchObject([{ nodeId: "modos", status: "praticado" }]);

    await setTheoryNodeStatus("modos", "estudando", "manual");
    expect(await getTheoryMapProgress()).toMatchObject([{ status: "estudando" }]);
    await setTheoryNodeStatus("modos", "nao_iniciado", "manual");
    expect(await getTheoryMapProgress()).toEqual([]);
  });
});
