import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  _resetContentEntriesFallback,
  getContentEntries,
  getContentEntryByTopic,
  updateContentEntryReview,
} from "./content-entries";
import { initDb } from "./database";
import { THEORY_MAP } from "../data/theory-map";
import { THEORY_CONTENT } from "../data/theory-content-seed";

// SQLite real não roda em jsdom — mocka o módulo de banco (mesmo padrão do
// level-progress.test.ts). Seed e mapeamento ficam em JS pra serem verificáveis aqui.
vi.mock("./database", () => ({
  initDb: vi.fn(),
}));

const mockDb = {
  select: vi.fn(),
  execute: vi.fn(),
};

/** Linha existente no formato do banco. */
function row(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "theory-dorian",
    topic: "dorian",
    title: "Modo Dórico",
    body: "**Fórmula intervalar:**\n1 - 2 - b3 - 4 - 5 - 6 - b7",
    review_status: "confirmado",
    note: "",
    created_at: "2026-07-09T00:00:00.000Z",
    ...overrides,
  };
}

/** O seed pergunta os ids que já existem; os demais SELECTs recebem as linhas dadas. */
function mockRows(existingIds: string[], rows: unknown[] = []) {
  mockDb.select.mockImplementation(async (sql: string) =>
    sql.includes("SELECT id") ? existingIds.map((id) => ({ id })) : rows
  );
}

const ALL_IDS = [
  ...Object.keys(THEORY_CONTENT).map((topic) => `theory-${topic}`),
  ...THEORY_MAP.filter((t) => t.lesson).map((t) => `map-${t.id}`),
];

beforeEach(() => {
  vi.clearAllMocks();
  _resetContentEntriesFallback();
  vi.mocked(initDb).mockResolvedValue(mockDb as never);
  mockDb.execute.mockResolvedValue(undefined);
});

describe("seed idempotente", () => {
  const inserts = () =>
    mockDb.execute.mock.calls
      .filter(([sql]) => String(sql).includes("INSERT OR IGNORE INTO content_entries"))
      .map(([, params]) => params as string[]);

  it("tabela vazia: 12 escalas confirmadas e 26 textos do mapa por revisar", async () => {
    mockRows([]);
    await getContentEntries();

    const params = inserts();
    expect(params).toHaveLength(38);
    const scales = params.filter(([id]) => id.startsWith("theory-"));
    expect(scales).toHaveLength(12);
    for (const [id, topic, title, body, reviewStatus] of scales) {
      expect(id).toBe(`theory-${topic}`);
      expect(title).not.toBe("");
      expect(body).toContain("**Fórmula intervalar:**");
      expect(reviewStatus).toBe("confirmado");
    }
    const lessons = params.filter(([id]) => id.startsWith("map-"));
    expect(lessons).toHaveLength(26);
    expect(lessons.every(([, , , body, status]) => body !== "" && status === "nao_revisado")).toBe(true);
  });

  it("banco de antes do mapa: entra só o que falta", async () => {
    mockRows(ALL_IDS.filter((id) => id.startsWith("theory-")));
    await getContentEntries();

    expect(inserts()).toHaveLength(26);
    expect(inserts().every(([id]) => id.startsWith("map-"))).toBe(true);
  });

  it("tabela já populada: ZERO inserts", async () => {
    mockRows(ALL_IDS, [row()]);
    await getContentEntries();

    expect(inserts()).toHaveLength(0);
  });

  it("múltiplas leituras na mesma sessão: o seed roda uma vez só", async () => {
    mockRows([]);
    await getContentEntries();
    await getContentEntryByTopic("dorian");
    await getContentEntries();

    const seeds = mockDb.select.mock.calls.filter(([sql]) =>
      String(sql).includes("SELECT id")
    );
    expect(seeds).toHaveLength(1);
  });
});

describe("getContentEntryByTopic", () => {
  it("mapeia a linha do banco pro modelo (snake_case → camelCase)", async () => {
    mockRows(ALL_IDS, [row()]);
    const entry = await getContentEntryByTopic("dorian");

    expect(entry).toMatchObject({
      id: "theory-dorian",
      topic: "dorian",
      title: "Modo Dórico",
      reviewStatus: "confirmado",
      createdAt: "2026-07-09T00:00:00.000Z",
    });
  });

  it("retorna null para topic sem entrada", async () => {
    mockRows(ALL_IDS, []);
    expect(await getContentEntryByTopic("inexistente")).toBeNull();
  });
});

describe("updateContentEntryReview (3+5.0 — CRUD da tela 3.4)", () => {
  it("atualiza review_status e note da entrada existente", async () => {
    mockRows(ALL_IDS, [row()]);
    await updateContentEntryReview("theory-dorian", "contem_erro", "conferir b7 no livro");

    const update = mockDb.execute.mock.calls.find(([sql]) =>
      String(sql).includes("UPDATE content_entries")
    )!;
    expect(update[0]).toContain("SET review_status = $2, note = $3");
    expect(update[1]).toEqual(["theory-dorian", "contem_erro", "conferir b7 no livro"]);
  });

  it("id inexistente LANÇA e não executa UPDATE", async () => {
    mockRows(ALL_IDS, []);
    await expect(
      updateContentEntryReview("theory-ghost", "confirmado", "")
    ).rejects.toThrow("não encontrada");

    const updates = mockDb.execute.mock.calls.filter(([sql]) =>
      String(sql).includes("UPDATE content_entries")
    );
    expect(updates).toHaveLength(0);
  });
});

describe("fallback em memória (SQLite indisponível)", () => {
  beforeEach(() => {
    vi.mocked(initDb).mockRejectedValue(new Error("no tauri"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("semeia em memória, resolve por topic e avisa UMA vez só", async () => {
    const entries = await getContentEntries();
    expect(entries).toHaveLength(38);

    const dorian = await getContentEntryByTopic("dorian");
    expect(dorian?.title).toBe("Modo Dórico");
    expect(dorian?.reviewStatus).toBe("confirmado");

    expect(await getContentEntryByTopic("inexistente")).toBeNull();
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("update funciona sobre o seed em memória; id inexistente lança igual", async () => {
    await updateContentEntryReview("theory-dorian", "contem_erro", "checar depois");

    const dorian = await getContentEntryByTopic("dorian");
    expect(dorian?.reviewStatus).toBe("contem_erro");
    expect(dorian?.note).toBe("checar depois");

    await expect(updateContentEntryReview("theory-ghost", "confirmado", "")).rejects.toThrow(
      "não encontrada"
    );
  });
});
