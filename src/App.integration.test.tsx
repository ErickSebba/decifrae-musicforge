import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { initDb } from "./db/database";
import { _resetExerciseProgressFallback, saveExerciseResult } from "./db/exercise-progress";
import {
  _resetPracticeDiaryFallback,
  addSession,
  createExercise,
  getExercises,
  getSessions,
} from "./db/practice-diary";
import { useAppStore } from "./store/useAppStore";

/**
 * Fluxos que atravessam telas, com os painéis e a persistência reais (fallback em
 * memória). Só o que o jsdom não roda é substituído: AlphaTab e Recharts.
 */
vi.mock("./db/database", () => ({ initDb: vi.fn() }));
vi.mock("./components/Notation", () => ({ Notation: () => null }));
vi.mock("./components/RhythmStaff", async () => {
  const { forwardRef } = await import("react");
  return { RhythmStaff: forwardRef(function RhythmStaffStub() { return null; }) };
});
vi.mock("recharts", () => {
  const Stub = () => null;
  return {
    ResponsiveContainer: Stub, BarChart: Stub, Bar: Stub, XAxis: Stub, YAxis: Stub,
    Tooltip: Stub, Legend: Stub, CartesianGrid: Stub, ReferenceLine: Stub,
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 22, 12) });
  vi.mocked(initDb).mockRejectedValue(new Error("sem tauri"));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  _resetExerciseProgressFallback();
  _resetPracticeDiaryFallback();
  useAppStore.setState(useAppStore.getInitialState(), true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

async function openModule(name: RegExp) {
  press(name);
  await act(async () => {});
}
async function openApp(module: RegExp) {
  render(<App />);
  await openModule(module);
}
const newExercise = (name: string) => createExercise({ name, category: "", complexity: 1 });

const suggestions = () => screen.getByRole("region", { name: /Sugestões de prática/ });
/** Aciona a sugestão cujo item cita `name` (os demais itens são ignorados). */
function actOnSuggestion(name: string, action: string) {
  const item = within(suggestions())
    .getAllByRole("listitem")
    .find((li) => li.textContent!.includes(name))!;
  fireEvent.click(within(item).getByRole("button", { name: action }));
}

describe("sugestão leva à prática", () => {
  it("exercício do diário: do Progresso ao formulário de sessão já com ele escolhido", async () => {
    const ex = await newExercise("Walking bass");
    await openApp(/Progresso/);
    expect(within(suggestions()).getByText(/nunca praticado/)).toBeInTheDocument();

    actOnSuggestion("Walking bass", "Registrar sessão");
    const select = await screen.findByRole("combobox", { name: "Exercício" });
    await waitFor(() => expect(select).toHaveValue(ex.id));
  });

  it("nível do app: abre o Tap naquele nível", async () => {
    await saveExerciseResult("tap", "l1-seminimas", 1, true);
    await saveExerciseResult("tap", "l2-minimas", 0.4, false);
    await openApp(/Diário/);
    actOnSuggestion("Semínimas e mínimas", "Praticar");
    await act(async () => {});
    expect(screen.getByRole("heading", { name: /Modo Tap · Semínimas e mínimas/ })).toBeInTheDocument();
  });

  it("dispensada numa tela, some na outra também", async () => {
    await newExercise("Walking bass");
    await openApp(/Progresso/);
    press("Dispensar Walking bass");
    await openModule(/Diário/);
    expect(within(suggestions()).queryByText(/Walking bass/)).not.toBeInTheDocument();
  });

  it("dispensar 15 sugestões deixa aparecer a 16ª", async () => {
    for (let i = 1; i <= 16; i++) await newExercise(`Ex ${i}`);
    await openApp(/Progresso/);
    for (let i = 0; i < 15; i++) {
      fireEvent.click(within(suggestions()).getAllByRole("button", { name: /Dispensar/ })[0]);
    }
    expect(within(suggestions()).queryAllByRole("listitem")).toHaveLength(1);
  });
});

describe("diário de prática", () => {
  it("cadastrar, registrar com data retroativa, arquivar: o histórico continua na lista", async () => {
    await openApp(/Diário/);
    press("Novo exercício");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Slap" } });
    press("Cadastrar");
    await screen.findByText(/sem sessões registradas/);

    const [exercise] = await getExercises();
    fireEvent.change(screen.getByLabelText("Exercício"), { target: { value: exercise.id } });
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-07-10" } });
    fireEvent.change(screen.getByLabelText(/^BPM \(/), { target: { value: "95" } });
    press("Registrar");
    expect(await screen.findByRole("cell", { name: "2026-07-10" })).toBeInTheDocument();
    expect(screen.getByText(/recorde 95 BPM.*última 2026-07-10/)).toBeInTheDocument();

    press("Arquivar");
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Arquivar" })).not.toBeInTheDocument()
    );
    // Arquivado sai do cadastro, mas a sessão e o nome dele seguem na tabela.
    expect(screen.getByRole("cell", { name: "Slap" })).toBeInTheDocument();
    expect(await getSessions(exercise.id)).toHaveLength(1);
    expect(await getExercises(true)).toHaveLength(1);
  });

  it("arquivado pode ser reativado e volta a aceitar sessão", async () => {
    const ex = await newExercise("Slap");
    await openApp(/Diário/);
    press("Arquivar");
    await screen.findByText(/reative ou cadastre/);
    fireEvent.click(screen.getByRole("checkbox"));
    press("Reativar");
    await screen.findByRole("button", { name: "Arquivar" });
    await expect(addSession({ exerciseId: ex.id })).resolves.toMatchObject({ exerciseId: ex.id });
  });

  it("filtra as sessões por exercício", async () => {
    const slap = await newExercise("Slap");
    const groove = await newExercise("Groove");
    await addSession({ exerciseId: slap.id });
    await addSession({ exerciseId: groove.id });
    await openApp(/Diário/);
    expect(screen.getAllByRole("cell", { name: /Slap|Groove/ })).toHaveLength(2);

    fireEvent.change(screen.getByLabelText("Filtrar"), { target: { value: groove.id } });
    expect(screen.queryByRole("cell", { name: "Slap" })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Groove" })).toBeInTheDocument();
  });

  it("editar altera o exercício sem criar outro; responder Não mantém a sessão", async () => {
    const ex = await createExercise({ name: "Slap", category: "", complexity: 1, targetBpm: 100 });
    await addSession({ exerciseId: ex.id });
    await openApp(/Diário/);
    press("Editar");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Slap e pop" } });
    press("Salvar");
    expect(await screen.findByRole("cell", { name: "Slap e pop" })).toBeInTheDocument();
    expect(await getExercises(true)).toMatchObject([
      { id: ex.id, name: "Slap e pop", targetBpm: 100 },
    ]);

    press("Excluir");
    press("Não");
    await act(async () => {});
    expect(await getSessions()).toHaveLength(1);
  });

  it("uma sessão é contada como '1 sessão'", async () => {
    const ex = await newExercise("Slap");
    await addSession({ exerciseId: ex.id });
    await openApp(/Diário/);
    expect(screen.getByText(/1 sessão/)).toBeInTheDocument();
  });
});
