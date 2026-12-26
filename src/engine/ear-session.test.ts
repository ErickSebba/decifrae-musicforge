import { describe, expect, it } from "vitest";
import {
  addMiss, answer, ask, easeItem, missesIn, rightCount, shouldEase, startSession, topPairs,
  type Confusion, type EarSession,
} from "./ear-session";

const ITEMS = ["1", "2", "3", "4", "5"];
/** Sorteio repetível (LCG). */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function confusions(...pairs: [string, string, number][]): Confusion[] {
  return pairs.map(([expected, answered, score]) => ({ mode: "degrees", expected, answered, misses: score, score }));
}

/** Joga a sessão inteira; `reply` decide a resposta. */
function playAll(list: Confusion[], reply: (item: string, session: EarSession) => string, seed = 7) {
  const rng = seeded(seed);
  let session = startSession("degrees", ITEMS, list, 20, rng);
  for (;;) {
    const item = session.asked[session.asked.length - 1];
    const given = reply(item, session);
    session = answer(session, given);
    if (given !== item) list = addMiss(list, "degrees", item, given);
    else if (shouldEase(session, item)) list = easeItem(list, "degrees", item);
    if (session.answers.length === session.total) return { session, list };
    session = ask(session, list, rng);
  }
}

describe("confusões", () => {
  it("soma os dois sentidos do par e ordena da maior para a menor", () => {
    const list = confusions(["3", "4", 1], ["4", "3", 2], ["1", "5", 2], ["2", "1", 1]);
    expect(topPairs(list, "degrees", ITEMS).map((p) => [...p.items].sort().join())).toEqual(["3,4", "1,5"]);
    expect(topPairs(list, "degrees", ITEMS)[0].misses).toBe(3);
  });

  it("ignora outro modo, item fora do conjunto e confusão resolvida", () => {
    const list = confusions(["3", "4", 1]);
    expect(topPairs(list, "intervals", ITEMS)).toEqual([]);
    expect(topPairs(list, "degrees", ["1", "3"])).toEqual([]);
    let eased = list;
    for (let i = 0; i < 3; i++) eased = easeItem(eased, "degrees", "3");
    expect(topPairs(eased, "degrees", ITEMS)).toEqual([]);
  });
});

describe("sessão", () => {
  it("começa pelos itens das duas maiores confusões", () => {
    const list = confusions(["3", "4", 5], ["1", "5", 3], ["2", "1", 1]);
    let session = startSession("degrees", ITEMS, list, 20, seeded(3));
    for (let i = 0; i < 3; i++) session = ask(answer(session, session.asked[i]), list, seeded(3));
    expect(session.asked.slice(0, 2).sort()).toEqual(["3", "4"]);
    expect(session.asked.slice(2, 4).sort()).toEqual(["1", "5"]);
  });

  it("o item errado volta depois de três outras perguntas, não na hora", () => {
    let session = startSession("degrees", ITEMS, [], 20, () => 0); // sorteia sempre o primeiro permitido
    expect(session.asked).toEqual(["1"]);
    session = answer(session, "5");
    const rng = () => 0; // sozinho, o sorteio repetiria o item 1
    for (let i = 0; i < 4; i++) {
      session = ask(session, [], rng);
      session = answer(session, session.asked[session.asked.length - 1]);
    }
    expect(session.asked.slice(1, 4)).not.toContain("1");
    expect(session.asked[4]).toBe("1");
  });

  it("nunca pergunta o mesmo item três vezes seguidas, nem com muito peso nele", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { session } = playAll(confusions(["3", "4", 50]), (item) => (item === "3" ? "4" : item), seed);
      expect(session.asked).toHaveLength(20);
      session.asked.forEach((item, i) => {
        expect(item === session.asked[i - 1] && item === session.asked[i - 2]).toBe(false);
      });
    }
  });

  it("pergunta mais o que se confunde", () => {
    const count = (list: Confusion[]) => {
      let hits = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const { session } = playAll(list, (item) => item, seed * 31);
        hits += session.asked.slice(4).filter((i) => i === "3" || i === "4").length;
      }
      return hits;
    };
    expect(count(confusions(["3", "4", 20]))).toBeGreaterThan(count([]) * 1.1);
  });

  it("a confusão de hoje abre a próxima sessão, mesmo acertada depois", () => {
    for (let seed = 1; seed <= 40; seed++) {
      let missed = false;
      const { session, list } = playAll([], (item) => {
        if (item !== "3" || missed) return item;
        missed = true;
        return "4";
      }, seed);
      if (!missed) continue;
      const [worst] = topPairs(list, "degrees", ITEMS);
      expect([...worst.items].sort()).toEqual(["3", "4"]);
      expect(missesIn(session, worst)).toBe(1);
      expect(rightCount(session)).toBe(19);
      expect(["3", "4"]).toContain(startSession("degrees", ITEMS, list, 20, seeded(seed)).asked[0]);
    }
  });

  it("responder duas vezes à mesma pergunta conta só a primeira", () => {
    const once = answer(startSession("degrees", ITEMS, [], 20, () => 0), "5");
    expect(answer(once, "1")).toBe(once);
  });
});
