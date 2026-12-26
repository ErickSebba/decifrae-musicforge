import { describe, expect, it } from "vitest";
import { exerciseInfo, exerciseLabel } from "./exercise-catalog";

describe("catálogo de exercícios", () => {
  it("dá nomes diferentes ao mesmo nível no Tap e no Ditado", () => {
    expect(exerciseLabel("tap", "l5-colcheias")).toBe("Colcheias");
    expect(exerciseLabel("dictation", "l5-colcheias")).toBe("Ditado: Colcheias");
    expect(exerciseLabel("timed", "medio")).toBe("Cronometrado: médio, 5 s");
    expect(exerciseLabel("ear", "degrees:maior")).toBe("Ouvido, graus: Escala maior");
  });

  it("exercício que saiu do app mostra o id", () => {
    expect(exerciseInfo("tap", "l6-colcheias-pausas")).toBeNull();
    expect(exerciseLabel("tap", "l6-colcheias-pausas")).toBe("l6-colcheias-pausas");
    expect(exerciseInfo("timed", "toString")).toBeNull();
  });

  it("ordena Tap, Cronometrado do fácil ao difícil, Ditado e Ouvido", () => {
    const ids: [string, string][] = [
      ["ear", "degrees:maior"], ["dictation", "l1-seminimas"], ["timed", "dificil"], ["timed", "facil"], ["tap", "l8-pontuada"],
    ];
    const sorted = [...ids].sort((a, b) => exerciseInfo(...a)!.order - exerciseInfo(...b)!.order);
    expect(sorted.map(([, id]) => id)).toEqual(["l8-pontuada", "facil", "dificil", "l1-seminimas", "degrees:maior"]);
  });
});
