import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initDb } from "../db/database";
import {
  _resetExerciseProgressFallback,
  getPracticeDays,
  saveExerciseResult,
} from "../db/exercise-progress";
import {
  _resetPracticeDiaryFallback,
  addSession,
  createExercise,
  getExercises,
  getSessions,
} from "../db/practice-diary";
import { suggestPractice } from "./practice-suggestion";

/**
 * Datas do diário e do heatmap no fuso LOCAL do usuário (decisão fechada do marco 3+5) e
 * a sugestão alimentada pelo que o diário realmente devolve. Fuso e relógio são fixados.
 */
vi.mock("../db/database", () => ({ initDb: vi.fn() }));

beforeEach(() => {
  vi.stubEnv("TZ", "America/Cuiaba"); // UTC-4
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetExerciseProgressFallback();
  _resetPracticeDiaryFallback();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** 22h em Cuiabá já é o dia seguinte em UTC — é aqui que a conversão errada aparece. */
const LATE_NIGHT = "2026-07-22T22:00:00-04:00";

async function reasonsFor(name: string) {
  const suggestions = suggestPractice(
    { appProgress: [], exercises: await getExercises(true), sessions: await getSessions() },
    new Date()
  );
  return suggestions.find((s) => s.label === name)!.reasons;
}

describe("dia local", () => {
  it("prática às 22h conta no dia local, no heatmap e no diário", async () => {
    vi.setSystemTime(new Date(LATE_NIGHT));
    expect(new Date().getTimezoneOffset()).toBe(240); // o fuso do teste valeu

    await saveExerciseResult("tap", "l1-seminimas", 1, true);
    const ex = await createExercise({ name: "Groove", category: "", complexity: 1 });
    const session = await addSession({ exerciseId: ex.id });

    expect((await getPracticeDays()).map((d) => d.day)).toEqual(["2026-07-22"]);
    expect(session.practicedOn).toBe("2026-07-22");
  });

  it("sessão retroativa conta os dias parados a partir da data informada", async () => {
    vi.setSystemTime(new Date("2026-07-22T12:00:00-04:00"));
    const ex = await createExercise({ name: "Groove", category: "", complexity: 1 });
    await addSession({ exerciseId: ex.id, practicedOn: "2026-07-12" });

    expect(await reasonsFor("Groove")).toContain("sem praticar há 10 dias");
  });

  it("quem praticou hoje não é avisado de que está há 1 dia sem praticar", async () => {
    vi.setSystemTime(new Date(LATE_NIGHT));
    const ex = await createExercise({ name: "Groove", category: "", complexity: 1 });
    await addSession({ exerciseId: ex.id });

    expect((await reasonsFor("Groove")).join()).not.toContain("sem praticar");
  });
});

describe("BPM estagnado", () => {
  async function practice(sessions: [day: string, bpm: number][]) {
    const ex = await createExercise({ name: "Groove", category: "", complexity: 1 });
    for (const [day, bpm] of sessions) {
      vi.setSystemTime(Date.now() + 60_000); // cada registro num minuto diferente
      await addSession({ exerciseId: ex.id, practicedOn: day, bpm });
    }
    return (await reasonsFor("Groove")).join();
  }

  beforeEach(() => vi.setSystemTime(new Date("2026-07-22T12:00:00-04:00")));

  it("BPM subindo em dias diferentes não é estagnação; parado, é", async () => {
    expect(
      await practice([["2026-07-20", 80], ["2026-07-21", 90], ["2026-07-22", 100]])
    ).not.toContain("estagnado");

    _resetPracticeDiaryFallback();
    expect(
      await practice([["2026-07-20", 90], ["2026-07-21", 90], ["2026-07-22", 90]])
    ).toContain("estagnado");
  });

  it("BPM subindo em três sessões do mesmo dia não é estagnação", async () => {
    expect(
      await practice([["2026-07-22", 80], ["2026-07-22", 90], ["2026-07-22", 100]])
    ).not.toContain("estagnado");
  });
});
