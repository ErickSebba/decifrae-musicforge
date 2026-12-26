import { describe, expect, it } from "vitest";
import { localDayString } from "../db/exercise-progress";
import { formatMinutes, nextLevelIndex, summarizeWeek } from "./home-summary";

const record = (levelId: string, passed: boolean) => ({
  levelId,
  passed,
  bestRatio: passed ? 0.9 : 0.4,
  attemptsCount: 1,
});

describe("próximo nível", () => {
  const order = ["a", "b", "c"];
  it("começa no primeiro e segue o desbloqueio", () => {
    expect(nextLevelIndex(order, [])).toBe(0);
    expect(nextLevelIndex(order, [record("a", false)] as never)).toBe(0);
    expect(nextLevelIndex(order, [record("a", true)] as never)).toBe(1);
  });
  it("tudo passado: não há próximo", () => {
    expect(nextLevelIndex(order, order.map((id) => record(id, true)) as never)).toBeNull();
  });
});

describe("semana", () => {
  const today = new Date(2026, 2, 3, 0, 30); // atravessa a virada do mês
  it("sete dias até hoje, contando só o que está neles", () => {
    const counts = new Map([["2026-02-24", 9], ["2026-02-25", 2], ["2026-03-03", 1]]);
    const week = summarizeWeek(
      counts,
      [
        { practicedOn: "2026-02-24", durationMin: 100 },
        { practicedOn: "2026-02-25", durationMin: 30 },
        { practicedOn: "2026-03-03", durationMin: null },
        { practicedOn: "2026-03-03", durationMin: 15 },
      ],
      today,
      localDayString
    );
    expect(week.days.map((d) => d.count)).toEqual([2, 0, 0, 0, 0, 0, 1]);
    expect(week).toMatchObject({ activeDays: 2, minutes: 45 });
  });
});

it("minutos por extenso", () => {
  expect([0, 45, 60, 84].map(formatMinutes)).toEqual(["0min", "45min", "1h", "1h 24min"]);
});
