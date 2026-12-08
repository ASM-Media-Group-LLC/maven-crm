// SE ACTUALIZA SOLA.
//
// Busca versión nueva en el balde público `descargas` de Supabase (ahí se suben
// latest.yml / latest-mac.yml con cada versión):
//   - al abrir (a los 30 s),
//   - cada 15 minutos (Alvaro, 17/11/2026: antes era cada 4 horas y la versión
//     nueva tardaba en ofrecerse; mirar es bajar un archivito de texto),
//   - al despertar el computador o desbloquear la pantalla,
//   - y a mano: «Buscar actualización» en el menú de la barra y en el de Maven.
// La baja callada y, cuando está lista, ofrece reiniciar. Si se elige «Más
// tarde», se instala sola la próxima vez que se cierre la app.
// En Mac solo funciona con la app firmada por Apple: sin firma, el chequeo
// falla y no pasa nada (la página igual se actualiza sola porque vive en la web).
const { app, BrowserWindow, dialog, ipcMain, powerMonitor, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

// EL AVISO SIEMPRE A LA VISTA (Alvaro, 18/11/2026: «que cada vez que hagamos un
// update la plataforma te lo ponga enfrente con un botón»). Antes era una
// ventanita que salía una vez por versión: si la cerrabas, no volvía. Ahora,
// cuando la versión nueva ya bajó, se le avisa a la página
// ("maven:actualizacion-lista") y ella muestra una franja fija con «Actualizar»
// que no se cierra (components/AvisoActualizacionApp.tsx). En llamada la franja
// avisa que se corta unos segundos; si no se toca, se actualiza al colgar.

const CADA = 15 * 60 * 1000;
const MINIMO_ENTRE_BUSQUEDAS = 60 * 1000;

// QUE NUNCA SE QUEDE ATRÁS CALLADA (Alvaro, 07/12/2026: «cada cosa que hagamos
// se debería instalar en automático»). Su Mac se quedó del 1 al 7 de diciembre
// en la misma versión sin avisar nada: el error se tragaba en silencio y no
// quedaba rastro. Ahora:
//   1. Cada intento queda anotado en Registros/Maven/actualizaciones.log
//      (en Mac: ~/Library/Logs/Maven), para ver la causa si vuelve a pasar.
//   2. Si hay versión nueva y en 2 horas no se pudo bajar, o lleva 1 día sin
//      poder ni buscar, sale un aviso con «Bajar la versión nueva», que abre
//      el instalador en el navegador. Máximo un aviso al día.
const TRABADA_CON_VERSION_MS = 2 * 60 * 60 * 1000;
const TRABADA_SIN_BUSCAR_MS = 24 * 60 * 60 * 1000;
const AVISO_TRABADA_CADA_MS = 24 * 60 * 60 * 1000;
const BALDE = "https://lsagslbkliprespbyhts.supabase.co/storage/v1/object/public/descargas";
const TOPE_REGISTRO = 512 * 1024;

// SIN BUCLE DE «ACTUALIZANDO» (Alvaro, 07/12/2026: «se queda updating, se cierra
// y otra vez updating»). El registro de ShipIt (el instalador de la Mac) mostró
// dos fallas:
//   1. Con la versión ya bajada se seguía buscando (cada 15 min y al volver a la
//      ventana). Cada búsqueda vuelve a preparar la instalación en una carpeta
//      nueva y borra la anterior; el instalador que esperaba la vieja se rendía
//      («Update bundle … no longer exists») y abría otra vez la versión vieja.
//      Ahora, con la versión ya bajada, no se busca más: solo se instala.
//   2. «App Still Running»: algo no dejaba cerrar Maven (una página que pregunta
//      «¿seguro que quieres salir?», una ventana que se escondía en vez de
//      cerrarse) y el instalador se cancelaba. Ahora, al instalar, nada puede
//      frenar el cierre y, si a los 8 s sigue abierta, se cierra a la fuerza.
const CIERRE_FORZADO_MS = 8 * 1000;

/** ¿Toca buscar? Con una versión ya bajada no: buscar de nuevo deshace la instalación preparada. */
function debeBuscar({ lista, desdeElMenu, ahora, ultima }) {
  if (lista) return false;
  return desdeElMenu || ahora - ultima >= MINIMO_ENTRE_BUSQUEDAS;
}

/** Un registro chico en disco (se corta a la mitad al pasar de 512 KB). */
function registro() {
  let archivo = null;
  try {
    const dir = app.getPath("logs");
    fs.mkdirSync(dir, { recursive: true });
    archivo = path.join(dir, "actualizaciones.log");
  } catch { /* sin disco: sin registro */ }
  const escribir = (nivel, partes) => {
    if (!archivo) return;
    try {
      const linea = `${new Date().toISOString()} ${nivel} v${app.getVersion()} ${partes.map((x) => (x instanceof Error ? x.stack || x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ")}\n`;
      if (fs.existsSync(archivo) && fs.statSync(archivo).size > TOPE_REGISTRO) {
        const viejo = fs.readFileSync(archivo, "utf8");
        fs.writeFileSync(archivo, viejo.slice(viejo.length / 2));
      }
      fs.appendFileSync(archivo, linea);
    } catch { /* noop */ }
  };
  return {
    info: (...a) => escribir("info", a),
    warn: (...a) => escribir("warn", a),
    error: (...a) => escribir("error", a),
    debug: () => {},
  };
}

/** ¿Está trabada? (sin efectos, para poder probarla) */
function estaTrabada({ ahora, lista, disponibleDesde, ultimaBien, arranque }) {
  if (lista) return false; // ya bajó: la franja «Actualizar» se encarga
  if (disponibleDesde != null && ahora - disponibleDesde > TRABADA_CON_VERSION_MS) return true;
  return ahora - (ultimaBien ?? arranque) > TRABADA_SIN_BUSCAR_MS;
}

/** El instalador completo de esta compu. */
function instaladorCompleto(plataforma = process.platform) {
  return `${BALDE}/${plataforma === "win32" ? "Maven-Windows.exe" : "Maven-Mac.dmg"}`;
}

function iniciarActualizaciones(ventana) {
  if (!app.isPackaged) return () => {};
  let autoUpdater;
  try {
    ({ autoUpdater } = require("electron-updater"));
  } catch {
    return () => {};
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  const log = registro();
  autoUpdater.logger = log;
  const arranque = Date.now();
  let ultimaBien = null;      // la última vez que buscar salió bien (haya o no versión nueva)
  let disponibleDesde = null; // desde cuándo se sabe de una versión nueva que no termina de bajar
  let avisadaTrabada = 0;

  const cartel = (opciones) => {
    const v = ventana();
    return v && !v.isDestroyed() ? dialog.showMessageBox(v, opciones) : dialog.showMessageBox(opciones);
  };

  let lista = null;      // versión ya bajada, esperando reinicio
  let instalando = false;
  /** Cierra Maven para que el instalador pueda reemplazarla: nada lo frena. */
  function instalar(silenciosa) {
    if (instalando) return;
    instalando = true;
    log.info("instalando", lista?.version);
    require("./estado").saliendo = true;
    // Un «¿seguro que quieres salir?» de cualquier página no frena la instalación.
    for (const w of BrowserWindow.getAllWindows()) {
      try { w.webContents.on("will-prevent-unload", (e) => e.preventDefault()); } catch { /* noop */ }
    }
    if (silenciosa) autoUpdater.quitAndInstall(true, true);
    else autoUpdater.quitAndInstall();
    const forzar = () => setTimeout(() => {
      log.warn("seguía abierta: se cierra a la fuerza para instalar");
      for (const w of BrowserWindow.getAllWindows()) { try { w.destroy(); } catch { /* noop */ } }
      app.exit(0);
    }, CIERRE_FORZADO_MS);
    // En la Mac, si el instalador aún está preparando la versión, se espera a
    // que termine: cerrar antes la dejaría sin instalar.
    if (process.platform === "darwin" && autoUpdater.squirrelDownloadedUpdate === false) {
      require("electron").autoUpdater.once("update-downloaded", forzar);
    } else forzar();
  }
  let ofreciendo = false;
  async function ofrecerReinicio() {
    if (!lista || ofreciendo) return;
    ofreciendo = true;
    try {
      const { response } = await cartel({
        type: "info",
        buttons: ["Reiniciar ahora", "Más tarde"],
        defaultId: 0,
        cancelId: 1,
        title: "Maven",
        message: `Hay una versión nueva de Maven (${lista.version}).`,
        detail: "Se instala al reiniciar la app. Si estás en una llamada, elige «Más tarde»: se instala sola la próxima vez que cierres Maven.",
      });
      if (response === 0) instalar(false);
    } finally {
      ofreciendo = false;
    }
  }

  // La página pregunta al cargar (si se recargó después de la descarga) y
  // escucha el aviso; «Actualizar» instala callada y vuelve a abrir Maven.
  ipcMain.handle("maven:actualizacion-pendiente", () => lista?.version ?? null);
  ipcMain.handle("maven:actualizar-ahora", () => {
    if (!lista) return false;
    setImmediate(() => instalar(true));
    return true;
  });
  autoUpdater.on("update-downloaded", (info) => {
    log.info("bajada", info.version);
    lista = info;
    disponibleDesde = null;
    ultimaBien = Date.now();
    const v = ventana();
    if (v && !v.isDestroyed()) v.webContents.send("maven:actualizacion-lista", info.version);
  });
  // Sin firma, sin red: se reintenta en 15 minutos, pero queda anotado.
  autoUpdater.on("error", (e) => log.error("falló", e));

  let ultima = 0;
  let aMano = false; // la búsqueda la pidió la persona desde el menú
  autoUpdater.on("update-not-available", () => {
    ultimaBien = Date.now();
    disponibleDesde = null;
    if (!aMano) return;
    aMano = false;
    cartel({ type: "info", buttons: ["Listo"], title: "Maven", message: `Ya tienes la última versión de Maven (${app.getVersion()}).` });
  });
  autoUpdater.on("update-available", (info) => {
    ultimaBien = Date.now();
    disponibleDesde = disponibleDesde ?? Date.now();
    log.info("hay versión nueva", info.version);
    if (!aMano) return;
    aMano = false;
    cartel({ type: "info", buttons: ["Listo"], title: "Maven", message: `Bajando la versión nueva (${info.version}).`, detail: "Cuando termine te ofrece reiniciar." });
  });

  async function avisarSiTrabada() {
    const ahora = Date.now();
    if (!estaTrabada({ ahora, lista, disponibleDesde, ultimaBien, arranque })) return;
    if (ahora - avisadaTrabada < AVISO_TRABADA_CADA_MS) return;
    avisadaTrabada = ahora;
    log.warn("trabada: se avisa a la persona");
    const { response } = await cartel({
      type: "warning",
      buttons: ["Bajar la versión nueva", "Más tarde"],
      defaultId: 0,
      cancelId: 1,
      title: "Maven",
      message: "Maven no se pudo actualizar sola.",
      detail: "Toca «Bajar la versión nueva»: se abre el instalador. Ábrelo y arrastra Maven a Aplicaciones (en Windows, ábrelo y listo).",
    });
    if (response === 0) shell.openExternal(instaladorCompleto()).catch(() => {});
  }

  async function buscar(desdeElMenu = false) {
    if (desdeElMenu && lista) return ofrecerReinicio();
    const ahora = Date.now();
    if (!debeBuscar({ lista, desdeElMenu, ahora, ultima })) return;
    ultima = ahora;
    aMano = desdeElMenu;
    try {
      await autoUpdater.checkForUpdates();
    } catch (e) {
      log.error("no se pudo buscar", e);
      if (desdeElMenu) {
        aMano = false;
        cartel({ type: "warning", buttons: ["Listo"], title: "Maven", message: "No se pudo buscar la actualización.", detail: "Revisa tu internet e inténtalo de nuevo." });
      }
    }
  }

  setTimeout(() => buscar(), 30 * 1000);
  setInterval(() => { avisarSiTrabada().catch(() => {}); }, CADA);
  setInterval(() => buscar(), CADA);
  powerMonitor.on("resume", () => buscar());
  powerMonitor.on("unlock-screen", () => buscar());
  // Al volver a Maven (Alvaro, 18/11/2026: «me fui a la aplicación y no me pidió
  // que le dé update»): la versión subió entre dos vueltas de 15 min. Volver a
  // la ventana también busca (a lo sumo una vez por minuto).
  app.on("browser-window-focus", () => buscar());
  return buscar;
}

module.exports = { iniciarActualizaciones, estaTrabada, instaladorCompleto, debeBuscar };
