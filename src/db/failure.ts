/**
 * O que fazer quando o SQLite falha. Dois casos bem diferentes:
 * - modo web (`npm run dev`, sem Tauri): o banco NÃO EXISTE — cada módulo cai pra memória;
 * - app instalado: o banco existe e FALHOU — nunca trocar pra memória (o que fosse registrado
 *   dali em diante sumiria ao fechar o app). A operação lança DbError, a tela avisa e a
 *   próxima chamada tenta o banco de novo.
 */

export type DbOperation = "read" | "write";

export class DbError extends Error {
  readonly operation: DbOperation;
  constructor(operation: DbOperation) {
    super(
      operation === "read"
        ? "Não foi possível ler seus dados."
        : "Não foi possível salvar. Confira se a mudança aparece antes de repetir."
    );
    this.name = "DbError";
    this.operation = operation;
  }
}

const isDesktopApp = () => "__TAURI_INTERNALS__" in globalThis;

let current: DbError | null = null;
const listeners = new Set<() => void>();

function setCurrent(error: DbError | null) {
  current = error;
  listeners.forEach((notify) => notify());
}

/** No app instalado, publica e lança DbError; no modo web não faz nada (segue o fallback). */
export function failIfDesktop(error: unknown, operation: DbOperation): void {
  if (!isDesktopApp()) return;
  console.error("[db] falha no SQLite", error);
  const failure = new DbError(operation);
  setCurrent(failure);
  throw failure;
}

/** Pra `.catch` de tela: a falha do banco já está no aviso global; outro erro segue subindo. */
export function ignoreDbError(error: unknown): void {
  if (!(error instanceof DbError)) throw error;
}

// Leitura pelo aviso global (useSyncExternalStore).
export const getDbFailure = () => current;
export const clearDbFailure = () => setCurrent(null);
export function subscribeDbFailure(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
