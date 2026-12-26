import { isTake, type Take } from "../engine/improv";
import { initDb } from "./database";
import { failIfDesktop, type DbOperation } from "./failure";

/** Improvisos gravados (etapa 7c), por música. */

let memory: Take[] = [];
let dbUnavailable = false;
let warnedOnce = false;

function warnFallback(error: unknown, operation: DbOperation) {
  failIfDesktop(error, operation); // app instalado: lança, não cai pra memória
  dbUnavailable = true;
  if (!warnedOnce) {
    warnedOnce = true;
    console.warn(
      "[takes] SQLite indisponível (modo web sem Tauri?) — improvisos só em memória nesta sessão.",
      error
    );
  }
}

/** Improviso que não dá para ler fica de fora, sem impedir os outros de abrir. */
function parsed(data: string): Take[] {
  try {
    const take: unknown = JSON.parse(data);
    return isTake(take) ? [take] : [];
  } catch {
    return [];
  }
}

/** Improvisos da música, do mais novo para o mais antigo. */
export async function getTakes(songId: string): Promise<Take[]> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      const rows = await db.select<{ data: string }[]>(
        "SELECT data FROM song_takes WHERE song_id = $1 ORDER BY created_at DESC",
        [songId]
      );
      return rows.flatMap((r) => parsed(r.data));
    } catch (error) {
      warnFallback(error, "read");
    }
  }
  return memory.filter((t) => t.songId === songId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveTake(take: Take): Promise<void> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      await db.execute(
        "INSERT OR REPLACE INTO song_takes (id, song_id, created_at, data) VALUES ($1, $2, $3, $4)",
        [take.id, take.songId, take.createdAt, JSON.stringify(take)]
      );
      return;
    } catch (error) {
      warnFallback(error, "write");
    }
  }
  memory = [...memory.filter((t) => t.id !== take.id), take];
}

async function remove(column: "id" | "song_id", value: string, keep: (t: Take) => boolean): Promise<void> {
  if (!dbUnavailable) {
    try {
      const db = await initDb();
      await db.execute(`DELETE FROM song_takes WHERE ${column} = $1`, [value]);
      return;
    } catch (error) {
      warnFallback(error, "write");
    }
  }
  memory = memory.filter(keep);
}

export const deleteTake = (id: string) => remove("id", id, (t) => t.id !== id);
export const deleteSongTakes = (songId: string) => remove("song_id", songId, (t) => t.songId !== songId);

/** Só para testes: reseta o estado do fallback em memória. */
export function _resetTakesFallback() {
  memory = [];
  dbUnavailable = false;
  warnedOnce = false;
}
