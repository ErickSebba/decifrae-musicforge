/**
 * Controla o app aberto por `npm run app:teste`: mouse e teclado de verdade, leitura da tela,
 * capturas e erros do console. Uso em um roteiro próprio, fora do repositório:
 *
 *   import { connect, sleep } from "file:///C:/.../scripts/teste-app/controle.mjs";
 *   const app = await connect("C:/pasta/das/capturas");
 *   await app.click("Músicas");
 *   console.log(await app.text());
 *   await app.shot("musicas");
 *   console.log(app.errors);
 *   app.disconnect();      // deixa o app aberto
 *   // ou: app.quit();     fecha a janela, como o usuário faria
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const KEYS = {
  Space: { key: " ", windowsVirtualKeyCode: 32 },
  Enter: { key: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Tab: { key: "Tab", windowsVirtualKeyCode: 9 },
  Escape: { key: "Escape", windowsVirtualKeyCode: 27 },
};

/** Espera o app abrir (a primeira compilação demora minutos) e devolve os comandos. */
export async function connect(shotsDir, timeoutMs = 600_000) {
  mkdirSync(shotsDir, { recursive: true });
  const deadline = Date.now() + timeoutMs;
  let target;
  while (!target) {
    if (Date.now() > deadline) throw new Error("O app não abriu. Rode antes: npm run app:teste");
    try {
      const pages = await (await fetch("http://127.0.0.1:9444/json")).json();
      target = pages.find((p) => p.type === "page" && p.url.includes("localhost:1420"));
    } catch {
      // ainda abrindo
    }
    if (!target) await sleep(500);
  }

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error("Falha ao conectar no app"));
  });
  let lastId = 0;
  const pending = new Map();
  const errors = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method === "Runtime.exceptionThrown") {
      const { exception, text } = message.params.exceptionDetails;
      errors.push(`exceção: ${exception?.description ?? text}`);
    } else if (message.method === "Runtime.consoleAPICalled") {
      const { type, args } = message.params;
      if (type === "error" || type === "warning") {
        errors.push(`${type}: ${args.map((a) => a.value ?? a.description).join(" ")}`);
      }
    }
  };
  socket.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error("O app foi fechado"));
    pending.clear();
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });

  await send("Runtime.enable"); // sem isto, `errors` ficaria sempre vazio

  /** Roda JavaScript na página; o corpo pode usar await e return. */
  const run = async (body) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(async () => { ${body} })()`,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  /** Clique de mouse no centro do elemento; falha se outra coisa estiver por cima. */
  const clickOn = async (expression) => {
    const point = await run(`
      const el = ${expression};
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      await new Promise((r) => setTimeout(r, 150));
      const box = el.getBoundingClientRect();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, free: el.contains(top) || !!top?.contains(el), disabled: !!el.disabled };`);
    if (!point) throw new Error(`Não achei: ${expression}`);
    if (point.disabled) throw new Error(`Desabilitado: ${expression}`);
    if (!point.free) throw new Error(`Coberto por outro elemento: ${expression}`);
    const { x, y } = point;
    for (const type of ["mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    }
    await sleep(150);
  };

  const field = (label) => `(() => {
    const name = ${JSON.stringify(label)};
    const own = [...document.querySelectorAll("input, textarea, select")];
    return own.find((e) => e.getAttribute("aria-label") === name)
      ?? own.find((e) => (e.closest("label")?.innerText ?? "").trim().startsWith(name));
  })()`;

  return {
    send,
    run,
    clickOn,
    errors,
    /** Botão pelo nome: igual primeiro, depois o que começa assim. */
    click: (name) =>
      clickOn(`(() => {
        const name = ${JSON.stringify(name)};
        const label = (b) => (b.getAttribute("aria-label") ?? b.innerText).replace(/\\s+/g, " ").trim();
        const all = [...document.querySelectorAll("button, summary")].filter((b) => b.offsetParent);
        return all.find((b) => label(b) === name) ?? all.find((b) => label(b).startsWith(name));
      })()`),
    /** Substitui o conteúdo de um campo de texto, pelo rótulo. */
    fill: async (label, text) => {
      await clickOn(field(label));
      await run(`${field(label)}.select()`);
      if (text === "") {
        for (const type of ["keyDown", "keyUp"]) {
          await send("Input.dispatchKeyEvent", { type, key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 });
        }
      } else await send("Input.insertText", { text });
    },
    /** Escolhe a opção de uma lista, pelo texto da opção. */
    choose: (label, option) =>
      run(`
        const list = ${field(label)};
        if (!list) throw new Error("Não achei a lista: " + ${JSON.stringify(label)});
        const item = [...list.options].find((o) => o.text.trim() === ${JSON.stringify(option)});
        if (!item) throw new Error("Opções: " + [...list.options].map((o) => o.text).join(" / "));
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(list, item.value);
        list.dispatchEvent(new Event("change", { bubbles: true }));`),
    /** Tecla de verdade: "Space", "Enter", "Tab" ou "Escape". */
    press: async (code) => {
      await send("Input.dispatchKeyEvent", { type: "keyDown", code, ...KEYS[code] });
      await send("Input.dispatchKeyEvent", { type: "keyUp", code, ...KEYS[code] });
    },
    /** Texto visível da página, sem a navegação lateral. */
    text: () => run(`return document.querySelector("main").innerText`),
    /** Captura em <pasta>/<nome>.png. */
    shot: async (name) => {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      const file = join(shotsDir, `${name}.png`);
      writeFileSync(file, Buffer.from(data, "base64"));
      return file;
    },
    /** true se a página rola para o lado, o que nunca deve acontecer. */
    overflows: () =>
      run(`const m = document.querySelector("main"); return m.scrollWidth > m.clientWidth + 1`),
    disconnect: () => socket.close(),
    /** Fecha a janela de teste (só ela, pelo título) e espera o app encerrar. */
    quit: () => {
      socket.close();
      const script = `
        $p = Get-Process decifrae-musicforge -ErrorAction Ignore |
          Where-Object MainWindowTitle -eq 'MusicForge TESTE'
        if ($p) { [void]$p.CloseMainWindow(); if (-not $p.WaitForExit(15000)) { exit 1 } }
        for ($i = 0; $i -lt 30; $i++) {
          if (-not (Get-NetTCPConnection -LocalPort 1420 -State Listen -ErrorAction Ignore)) { exit 0 }
          Start-Sleep -Milliseconds 500
        }
        exit 1`;
      execFileSync("powershell", ["-NoProfile", "-Command", script], { stdio: "inherit" });
    },
  };
}
