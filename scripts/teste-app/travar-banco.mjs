/**
 * Prende o banco de TESTE por alguns segundos, para a gravação falhar de verdade.
 *   node scripts/teste-app/travar-banco.mjs [segundos, padrão 15]
 */
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const seconds = Number(process.argv[2] ?? 15);
const db = new DatabaseSync(join(process.env.APPDATA, "com.decifrae.musicforge.teste", "musicforge.db"));
db.exec("BEGIN EXCLUSIVE");
console.log(`Banco de teste preso por ${seconds} s`);
setTimeout(() => {
  db.exec("ROLLBACK");
  db.close();
  console.log("Banco de teste solto");
}, seconds * 1000);
