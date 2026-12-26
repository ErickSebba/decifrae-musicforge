/**
 * Abre o app Tauri para teste, sem tocar nos dados reais (só Windows).
 *
 *   npm run app:teste               cópia do banco real
 *   npm run app:teste -- --vazio    banco novo, como na primeira abertura
 *   npm run app:teste -- --manter   continua com o banco do teste anterior (reabrir)
 *   npm run app:teste -- --limpar   apaga as pastas de teste e sai
 *
 * O código é compilado ao abrir e fica CONGELADO: mudanças no projeto não chegam ao app aberto,
 * e --manter reabre a mesma versão.
 *
 * O app de teste usa outro `identifier`, logo outra pasta de dados. Ao fechar a janela, o
 * script confere se o banco real continua idêntico.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REAL_ID = "com.decifrae.musicforge";
const TEST_ID = `${REAL_ID}.teste`;
const PORT = 9444;
const DB = "musicforge.db";

const { APPDATA, LOCALAPPDATA } = process.env;
if (process.platform !== "win32" || !APPDATA || !LOCALAPPDATA) {
  console.error("Este script funciona só no Windows (usa o WebView2).");
  process.exit(1);
}
const flags = new Set(process.argv.slice(2));
const unknown = [...flags].filter((f) => !["--vazio", "--manter", "--limpar"].includes(f));
if (unknown.length > 0) {
  console.error(`Opção desconhecida: ${unknown.join(" ")}`);
  process.exit(1);
}
const realDir = join(APPDATA, REAL_ID);
const testDir = join(APPDATA, TEST_ID);
const siteDir = join(tmpdir(), "musicforge-teste-site");
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const vite = join(root, "node_modules", "vite", "bin", "vite.js");

const cleanUp = () => {
  for (const dir of [testDir, join(LOCALAPPDATA, TEST_ID), siteDir]) rmSync(dir, { recursive: true, force: true });
};
/** Banco e arquivos auxiliares (-wal, -shm) do app real. */
const realFiles = () =>
  existsSync(realDir) ? readdirSync(realDir).filter((name) => name.startsWith(DB)).sort() : [];
const fingerprint = () => {
  const hash = createHash("sha256");
  for (const name of realFiles()) hash.update(name).update(readFileSync(join(realDir, name)));
  return hash.digest("hex");
};

if (flags.has("--limpar")) {
  cleanUp();
  console.log("Pastas de teste apagadas.");
  process.exit(0);
}
if (!flags.has("--manter")) {
  cleanUp();
  mkdirSync(testDir, { recursive: true });
  if (!flags.has("--vazio")) {
    if (realFiles().length === 0) console.log("Não há banco real para copiar; o teste começa vazio.");
    for (const name of realFiles()) copyFileSync(join(realDir, name), join(testDir, name));
  }
}

if (!existsSync(join(siteDir, "index.html"))) {
  console.log("Compilando o app...");
  const build = spawnSync(process.execPath, [vite, "build", "--outDir", siteDir, "--logLevel", "error"], {
    cwd: root,
    stdio: "inherit",
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

const before = fingerprint();
const config = join(tmpdir(), "musicforge-teste.conf.json");
writeFileSync(
  config,
  JSON.stringify({
    identifier: TEST_ID,
    build: {
      beforeDevCommand: "", // a versão congelada é servida aqui embaixo, sem depender de aspas no cmd
      devUrl: "http://localhost:1420",
    },
    app: { windows: [{ title: "MusicForge TESTE", width: 800, height: 600 }] },
  })
);
console.log(`Banco de teste: ${join(testDir, DB)}\nControle: http://127.0.0.1:${PORT}`);

const site = spawn(process.execPath, [vite, "preview", "--port", "1420", "--strictPort", "--outDir", siteDir], {
  cwd: root,
  stdio: "inherit",
});
site.on("exit", (code) => {
  if (code) console.error("A porta 1420 está em uso? Feche o outro app antes de testar.");
});

const child = spawn(
  process.execPath,
  [join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"), "dev", "--no-watch", "--config", config],
  {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
  }
);
child.on("exit", (code) => {
  site.kill();
  const same = fingerprint() === before;
  console.log(same ? "Banco real intacto." : "ATENÇÃO: o banco real mudou durante o teste.");
  process.exit(same ? (code ?? 1) : 2);
});
