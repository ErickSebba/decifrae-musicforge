import { addMiss, EASE, easeItem, type Confusion, type EarMode } from "../engine/ear-session";
import { initDb } from "./database";
import { failIfDesktop, type DbOperation } from "./failure";

/**
 * O que o usuário confunde no treino de ouvido (etapa 5d). Uma linha por "esperado,
 * respondido". As regras de peso são do ear-session; aqui o SQL faz a mesma conta numa
 * instrução só, para duas respostas seguidas não se atropelarem.
 */

let memory: Confusion[] = [];
let dbUnavailable = false;
let warnedOnce = false;

function warnFallback(error: unknown, operation: DbOperation) {
  failIfDesktop(error, operation); // app instalado: lança, não cai pra memória
  dbUnavailable = true;
  if (!warnedOnce) {
    warnedOnce = true;
    console.warn(
      "[ear-confusions] SQLite indisponível (modo web sem Tauri?) — confusões só em memória nesta sessão.",
      error
    );
  }
}

export async function getConfusions(): Promise<Confusion[]> {
  if (dbUnavailable) return memory;
  try {
    const db = await initDb();
    return await db.select<Confusion[]>("SELECT mode, expected, answered, misses, score FROM ear_confusions");
  } catch (error) {
    warnFallback(error, "read");
    return memory;
  }
}

/** Trocou um item por outro. */
export async function saveMiss(mode: EarMode, expected: string, answered: string): Promise<void> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      await db.execute(
        `INSERT INTO ear_confusions (mode, expected, answered, misses, score, last_at)
         VALUES ($1, $2, $3, 1, 1, $4)
         ON CONFLICT (mode, expected, answered)
         DO UPDATE SET misses = misses + 1, score = score + 1, last_at = excluded.last_at`,
        [mode, expected, answered, new Date().toISOString()]
      );
      return;
    } catch (error) {
      warnFallback(error, "write");
    }
  }
  memory = addMiss(memory, mode, expected, answered);
}

/** Acertou um item: o que se confundia com ele pesa menos. */
export async function saveEase(mode: EarMode, expected: string): Promise<void> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      await db.execute("UPDATE ear_confusions SET score = score * $1 WHERE mode = $2 AND expected = $3", [
        EASE,
        mode,
        expected,
      ]);
      return;
    } catch (error) {
      warnFallback(error, "write");
    }
  }
  memory = easeItem(memory, mode, expected);
}

/** Só para testes: reseta o estado do fallback em memória. */
export function _resetEarConfusionsFallback() {
  memory = [];
  dbUnavailable = false;
  warnedOnce = false;
}
