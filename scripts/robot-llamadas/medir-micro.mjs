// EL ROBOT DEL BOTÓN DEL MICRÓFONO (28/11/2026). Sin Playwright ni dependencias:
// Chrome headless por CDP (igual que scripts/capturas-plataforma.mjs) contra el
// banco /harness.html?ver=micro, que dibuja la barra de llamada de verdad con
// una sala falsa que tarda lo que tarda LiveKit.
//
// Uso (con el servidor de desarrollo prendido: `npm run dev`):
//   node scripts/robot-llamadas/medir-micro.mjs [baseUrl]   (por defecto http://localhost:8080)
//
// Revisa tres cosas y sale con código 1 si alguna falla:
//   1. Un toque: el botón cambia en pantalla en menos de 0,5 s, aunque la sala tarde 600 ms.
//   2. Tres toques seguidos: queda como dice el ÚLTIMO (prendido) y la sala no recibe tres órdenes.
//   3. La sala falla: el botón vuelve a lo real (apagado).
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.argv[2] ?? "http://localhost:8080";
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PUERTO = 9334;
const META_PINTADO_MS = 500;
const perfil = mkdtempSync(join(tmpdir(), "cdp-micro-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${perfil}`, "--no-first-run", "about:blank"], { stdio: "ignore" });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
for (let i = 0; i < 40 && !ws; i++) {
  try {
    const lista = await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json();
    const pag = lista.find((t) => t.type === "page");
    if (pag) ws = new WebSocket(pag.webSocketDebuggerUrl);
  } catch { /* aún no */ }
  if (!ws) await espera(250);
}
if (!ws) { console.error("No arrancó Chrome en", CHROME); chrome.kill(); process.exit(2); }
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pendientes = new Map();
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pendientes.has(m.id)) { const p = pendientes.get(m.id); pendientes.delete(m.id); m.error ? p.no(new Error(m.error.message)) : p.si(m.result); }
});
const cdp = (method, params = {}) => new Promise((si, no) => { const i = ++id; pendientes.set(i, { si, no }); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluar = async (expr) => (await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;

await cdp("Page.enable");
await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

async function abrir(query) {
  await cdp("Page.navigate", { url: `${BASE}/harness.html?ver=micro&${query}` });
  for (let i = 0; i < 80; i++) {
    await espera(150);
    const listo = await evaluar(`!!document.querySelector("[data-barra-telefono] button, .dock-estudio button")`).catch(() => false);
    if (listo) return;
  }
  throw new Error("El banco no cargó: ¿está prendido `npm run dev`?");
}
async function tocarMicro() {
  const r = await evaluar(`(() => { const b = document.querySelector("[data-barra-telefono] button, .dock-estudio button").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 });
}
const medida = () => evaluar(`JSON.parse(JSON.stringify(window.__micro ?? null))`);

const resultados = [];
const revisar = (nombre, ok, detalle) => { resultados.push({ nombre, ok, detalle }); console.log(`${ok ? "OK " : "MAL"}  ${nombre}  ${JSON.stringify(detalle)}`); };

try {
  // 1. Un toque.
  await abrir("demora=600");
  await tocarMicro();
  await espera(1200);
  let m = await medida();
  revisar("un toque: el botón cambia al instante", m.pintado_ms[0] < META_PINTADO_MS && m.visto && m.real, { pintado_ms: m.pintado_ms[0], prendido_ms: m.prendido_ms[0] });

  // 2. Tres toques seguidos (prender, apagar, prender).
  await abrir("demora=600");
  for (let i = 0; i < 3; i++) { await tocarMicro(); await espera(60); }
  await espera(2500);
  m = await medida();
  revisar("tres toques: queda el último y no se apilan", m.visto === true && m.real === true && !m.enCamino && m.aplicados <= 2, { aplicados: m.aplicados, pintado_ms: m.pintado_ms });

  // 3. La sala falla.
  await abrir("demora=300&falla=1");
  await tocarMicro();
  await espera(1000);
  m = await medida();
  revisar("si falla, el botón vuelve a apagado", m.visto === false && m.real === false && m.fallos === 1, { fallos: m.fallos });
} catch (e) {
  revisar("el robot pudo correr", false, { error: String(e?.message ?? e) });
} finally {
  ws.close();
  chrome.kill();
}
process.exit(resultados.every((r) => r.ok) ? 0 : 1);
