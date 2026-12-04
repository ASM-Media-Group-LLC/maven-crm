// MARCO VERDE EN LA PANTALLA QUE SE COMPARTE, COMO ZOOM (Alvaro, 03/12/2026).
//
// Al elegir una PANTALLA en el selector, se dibuja un borde verde fino
// alrededor de esa pantalla para que quien comparte sepa qué están viendo los
// demás. Es una ventana transparente, encima de todo, que no recibe clics y que
// NO sale en la captura (setContentProtection): los demás no ven el marco.
//
// No va en Cowork (pantalla automática todo el turno: un marco fijo todo el día
// estorba) ni al compartir una ventana suelta (no se puede seguir su posición).
//
// Se cierra cuando la página avisa que dejó de compartir (maven:marco-pantalla
// false), cuando se cierra su ventana, o si en 20 s la página no confirmó que
// la pantalla salió (se canceló o falló después de elegirla).
const { BrowserWindow, screen } = require("electron");
const path = require("node:path");

const CONFIRMAR_MS = 20_000;
/** webContents.id de la ventana que comparte → { ventana, espera } */
const marcos = new Map();

function cerrarMarco(wcId) {
  const m = marcos.get(wcId);
  if (!m) return;
  marcos.delete(wcId);
  clearTimeout(m.espera);
  if (!m.ventana.isDestroyed()) m.ventana.close();
}

function mostrarMarco(wc, displayId) {
  cerrarMarco(wc.id);
  const pantalla = screen.getAllDisplays().find((d) => String(d.id) === String(displayId));
  if (!pantalla) return;
  const { x, y, width, height } = pantalla.bounds;
  const ventana = new BrowserWindow({
    x, y, width, height,
    frame: false, transparent: true, backgroundColor: "#00000000",
    hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false,
    focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false,
    enableLargerThanScreen: true, roundedCorners: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  ventana.setIgnoreMouseEvents(true);
  ventana.setAlwaysOnTop(true, "screen-saver");
  ventana.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  // Que el marco no aparezca en lo que reciben los demás.
  ventana.setContentProtection(true);
  ventana.once("ready-to-show", () => { if (!ventana.isDestroyed()) ventana.showInactive(); });
  ventana.loadFile(path.join(__dirname, "marco.html")).catch(() => cerrarMarco(wc.id));
  const espera = setTimeout(() => cerrarMarco(wc.id), CONFIRMAR_MS);
  marcos.set(wc.id, { ventana, espera });
  wc.once("destroyed", () => cerrarMarco(wc.id));
}

/** La página confirma (true) que la pantalla salió o avisa (false) que dejó de compartir. */
function avisoDeLaPagina(wc, compartiendo) {
  const m = marcos.get(wc.id);
  if (!m) return;
  if (compartiendo) clearTimeout(m.espera);
  else cerrarMarco(wc.id);
}

module.exports = { mostrarMarco, avisoDeLaPagina, cerrarMarco };
