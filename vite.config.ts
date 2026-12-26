import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

/**
 * Na versão compilada o AlphaTab vai para /assets, e o worker dele não vai junto: a pauta ficava
 * em branco, sem erro. O worker é o de public/alphatab, copiado por scripts/copy-alphatab.mjs.
 */
const alphaTabWorker = (): Plugin => ({
  name: "alphatab-worker",
  apply: "build",
  transform(code, id) {
    if (!/alphatab[\\/]dist[\\/]alphaTab\.mjs/.test(id)) return null;
    const fixed = code.replaceAll(
      '"./alphaTab.worker.mjs", import.meta.url',
      '"/alphatab/alphaTab.worker.mjs", location.href'
    );
    if (fixed === code) this.error("O AlphaTab mudou o modo de criar o worker: confira vite.config.ts.");
    return { code: fixed, map: null };
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), alphaTabWorker()],

  // AlphaTab cria seu próprio web worker via `new URL("./alphaTab.worker.mjs", import.meta.url)`.
  // O pré-bundler do Vite tenta reescrever isso para .vite/deps e quebra ("file does not exist").
  // Excluir da otimização faz o import.meta.url resolver para o arquivo real em node_modules.
  optimizeDeps: {
    exclude: ["@coderline/alphatab"],
  },

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? { protocol: "ws", host, port: 1421 }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },

  test: {
    dir: "src", // .claude/worktrees guarda cópias do projeto
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
