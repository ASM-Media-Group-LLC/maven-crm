// LA VENTANA DE LA LLAMADA, COMO ZOOM (Alvaro, 02/12/2026: «la ventana se
// queda, no se puede cerrar, los botones se agrandan raro y nadie sabe hacer
// nada — no sigue los parámetros de Zoom»).
//
// Reemplaza a los tres tamaños fijos del 01/12/2026 (PR #365):
//   · normal   — se estira libre desde las esquinas (mínimo 640×400), tiene
//                el botón verde de pantalla completa y RECUERDA dónde y de qué
//                tamaño la dejaste (ajustes.json de la app, `lugarLlamada`).
//   · mini     — 320×180, encima de todo y en todos los escritorios, pegada a
//                la esquina más cercana al soltarla. Sale SOLA solo mientras
//                compartes tu pantalla (como los controles flotantes de Zoom)
//                o con el botón «Mini» de arriba. Tocarla vuelve a la normal.
//   · completa — la pantalla completa del sistema. Esc la deja.
// IRSE A OTRA APP LA ACHICA SOLA (Alvaro, 07/12/2026, preguntas y respuestas:
// «sale sola, pequeña»): si ninguna ventana de Maven queda al frente, la normal
// pasa a mini en su esquina. Vuelve a la normal solo si la tocas o con «Volver».
// (Del 02/12 al 07/12 cambiar de app NO la achicaba.)
// La mini tiene dos botones más (07/12/2026):
//   · «–» → píldora (300×52): nombre, tiempo, micrófono y colgar. Tocarla = mini.
//   · «x» → se esconde SIN colgar. Vuelve con «Volver a la llamada» de la barra
//     verde de Maven (mostrarVentana).
// Colgar o cerrar la ventana SIEMPRE la cierra, también en pantalla completa.
//
// Las medidas son las mismas de frontend/src/lib/modoDeLlamada.ts
// (test/escritorio/llamadaComoZoom.test.ts lo exige).
//
// Compatibilidad: una página vieja sigue hablando con «estado», «expandir»,
// «anclaje» (no hace nada), «adelante» y «atras», y lee { miniatura, anclada, modo }.
const electron = require("electron");
const { screen } = electron;
const controlesPorVentana = new WeakMap();
const dialogosPorVentana = new WeakMap();

const TAMANO_MINI = { width: 320, height: 180 };
const TAMANO_PILDORA = { width: 300, height: 52 };
const ESPERA_FOCO_MS = 300; // el foco salta entre ventanas de Maven: se mira un momento después
const TAMANO_NORMAL = { width: 1100, height: 700 };
const TAMANO_MINIMO = { width: 640, height: 400 };
const TOPE_NORMAL = 0.92;
const MARGEN_MINI = 16;
const QUIETA_TRAS_CAMBIO_MS = 1500;
const GUARDAR_LUGAR_MS = 400;
const ACCIONES = ["estado", "expandir", "anclaje", "adelante", "atras", "mini", "pildora", "ocultar", "normal", "completa", "cerrar", "sin-llamada"];
const chica = (modo) => modo === "mini" || modo === "pildora";

/** ¿Esta dirección es una llamada (Messenger) o un Meet de Maven? */
function esLlamada(url) {
  try {
    const { pathname } = new URL(url);
    return /^\/(call|meet|entrar|unirse)\/[^/]+/.test(pathname);
  } catch {
    return false;
  }
}

/** La normal de la primera vez: 1100×700 centrada, achicada (sin deformarse) si no cabe. */
function lugarNormal(area) {
  const escala = Math.min(1, (area.width * TOPE_NORMAL) / TAMANO_NORMAL.width, (area.height * TOPE_NORMAL) / TAMANO_NORMAL.height);
  const width = Math.round(TAMANO_NORMAL.width * escala);
  const height = Math.round(TAMANO_NORMAL.height * escala);
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height };
}

/** Que la caja quede entera dentro del área. */
function adentro(caja, area) {
  return {
    ...caja,
    x: Math.max(area.x, Math.min(caja.x, area.x + area.width - caja.width)),
    y: Math.max(area.y, Math.min(caja.y, area.y + area.height - caja.height)),
  };
}

/** Dónde la dejó la persona la última vez, entera dentro de la pantalla y
 *  nunca menor que el mínimo; sin dato (o roto), la normal de la primera vez. */
function lugarRecordado(guardado, area) {
  const ok = guardado && ["x", "y", "width", "height"].every((k) => Number.isFinite(guardado[k]));
  if (!ok) return lugarNormal(area);
  const width = Math.round(Math.max(Math.min(TAMANO_MINIMO.width, area.width), Math.min(guardado.width, area.width)));
  const height = Math.round(Math.max(Math.min(TAMANO_MINIMO.height, area.height), Math.min(guardado.height, area.height)));
  return adentro({ x: Math.round(guardado.x), y: Math.round(guardado.y), width, height }, area);
}

/** La esquina más cercana a donde quedó la mini. */
function esquinaMasCercana(caja, area, margen = MARGEN_MINI) {
  const centroX = caja.x + caja.width / 2;
  const centroY = caja.y + caja.height / 2;
  return {
    x: Math.max(area.x, centroX < area.x + area.width / 2 ? area.x + margen : area.x + area.width - caja.width - margen),
    y: Math.max(area.y, centroY < area.y + area.height / 2 ? area.y + margen : area.y + area.height - caja.height - margen),
  };
}

/**
 * Prepara una ventana de llamada.
 * @param hija  la BrowserWindow
 * @param lugar { leer(): caja|null, guardar(caja) } — dónde se recuerda la normal (main.js → ajustes.json)
 */
function prepararVentanaDeLlamada(hija, lugar = {}) {
  if (controlesPorVentana.has(hija)) return;
  let modo = "normal";
  let quietaHasta = 0;
  let pendiente = null;      // el modo que va después de salir de pantalla completa
  let controlesListos = false;
  let ultimaMini = null;     // dónde se dejó la mini (se recuerda la esquina)
  let arrastre = null;
  let cerrando = false;
  let normalDeAhora = null;  // la normal de esta llamada, para volver de la mini
  let guardarEspera = null;

  const vivo = () => !hija.isDestroyed();
  const estado = () => ({ miniatura: chica(modo), anclada: chica(modo), modo });
  const avisar = () => {
    if (vivo() && !hija.webContents.isDestroyed()) hija.webContents.send("maven:miniatura-llamada", estado());
  };
  const enPantallaCompleta = () => (typeof hija.isFullScreen === "function" ? hija.isFullScreen() : false);
  const marco = () => {
    const b = hija.getBounds();
    const c = typeof hija.getContentBounds === "function" ? hija.getContentBounds() : b;
    return { width: Math.max(0, b.width - c.width), height: Math.max(0, b.height - c.height) };
  };
  const llamar = (fn, ...args) => { if (typeof hija[fn] === "function") hija[fn](...args); };
  const encima = (si) => {
    if (si) hija.setAlwaysOnTop(true, "floating");
    else hija.setAlwaysOnTop(false);
    hija.setVisibleOnAllWorkspaces(si, { visibleOnFullScreen: true });
  };
  const leerGuardado = () => { try { return lugar.leer?.() ?? null; } catch { return null; } };
  const guardarYa = () => {
    clearTimeout(guardarEspera);
    guardarEspera = null;
    if (!vivo() || modo !== "normal" || enPantallaCompleta() || hija.isMinimized()) return;
    const b = hija.getBounds();
    normalDeAhora = b;
    try { lugar.guardar?.(b); } catch { /* sin disco: se pierde y ya */ }
  };
  // Se guarda un momento después de soltar (estirar manda muchos eventos).
  const guardarLuego = () => {
    if (modo !== "normal" || cerrando) return;
    clearTimeout(guardarEspera);
    guardarEspera = setTimeout(guardarYa, GUARDAR_LUGAR_MS);
  };

  const aplicar = (nuevo) => {
    if (!vivo() || cerrando) return;
    arrastre = null;
    quietaHasta = Date.now() + QUIETA_TRAS_CAMBIO_MS;
    // Primero se sale de la pantalla completa; el resto va al terminar
    // (leave-full-screen). Cambiar el tamaño a mitad de la animación rebotaba.
    if (enPantallaCompleta() && nuevo !== "completa") {
      pendiente = nuevo;
      hija.setFullScreen(false);
      return;
    }
    if (hija.isMinimized()) hija.restore();
    if (hija.isMaximized()) hija.unmaximize();
    // Saliendo de la normal se recuerda dónde estaba, para volver igual.
    if (modo === "normal" && nuevo !== "normal") guardarYa();
    modo = nuevo;
    // En la mini y la píldora no se ven los tres botoncitos de la Mac encima del video.
    llamar("setWindowButtonVisibility", !chica(nuevo));
    if (nuevo === "completa") {
      encima(false);
      llamar("setResizable", true); // macOS no entra a pantalla completa si no se puede estirar
      hija.setFullScreen(true);
    } else if (chica(nuevo)) {
      const m = marco();
      const tam = nuevo === "pildora" ? TAMANO_PILDORA : TAMANO_MINI;
      const caja = { width: tam.width + m.width, height: tam.height + m.height };
      // El mínimo de la normal (640×400) no la dejaría achicarse: se baja antes.
      llamar("setMinimumSize", caja.width, caja.height);
      llamar("setResizable", false);
      llamar("setMaximizable", false);
      const desde = ultimaMini ?? hija.getBounds();
      const area = screen.getDisplayMatching({ ...desde, ...caja }).workArea;
      // Sin lugar recordado, arriba a la derecha (abajo a la derecha ya la usa la ventanita de Maven entero).
      // La píldora va a la misma esquina que la mini (se mide con su caja).
      const base = ultimaMini ? { ...ultimaMini, ...caja } : { x: area.x + area.width, y: area.y, ...caja };
      hija.setBounds({ ...esquinaMasCercana(base, area), ...caja });
      encima(true);
    } else {
      encima(false);
      llamar("setResizable", true);
      llamar("setMaximizable", true);
      llamar("setMinimumSize", TAMANO_MINIMO.width, TAMANO_MINIMO.height);
      const desde = normalDeAhora ?? leerGuardado();
      const area = screen.getDisplayMatching(desde ?? hija.getBounds()).workArea;
      hija.setBounds(lugarRecordado(desde, area));
    }
    avisar();
  };

  // La pantalla completa también llega por el botón verde de la Mac: el estado la sigue.
  hija.on("enter-full-screen", () => {
    if (modo === "completa") return;
    if (modo === "normal") guardarYa();
    modo = "completa";
    quietaHasta = Date.now() + QUIETA_TRAS_CAMBIO_MS;
    encima(false);
    avisar();
  });
  hija.on("leave-full-screen", () => {
    const despues = pendiente ?? "normal";
    pendiente = null;
    if (cerrando) { modo = "normal"; return; }
    modo = "saliendo"; // ni completa ni normal: aplicar() decide el resto
    aplicar(despues);
  });
  // Irse a otra app: la normal se achica sola a la mini. Se mira un momento
  // después porque el foco puede estar pasando a otra ventana de Maven (eso no
  // cuenta), y nunca con un selector o permiso abierto (compartir pantalla).
  hija.on("blur", () => {
    setTimeout(() => {
      if (!vivo() || cerrando || modo !== "normal" || !controlesListos) return;
      if (Date.now() < quietaHasta || (dialogosPorVentana.get(hija) || 0) > 0) return;
      if (hija.isMinimized() || (typeof hija.isVisible === "function" && !hija.isVisible())) return;
      const alFrente = electron.BrowserWindow?.getFocusedWindow?.();
      if (alFrente && !alFrente.isDestroyed()) return;
      aplicar("mini");
    }, ESPERA_FOCO_MS);
  });
  // Estirarla o moverla a mano: se recuerda para la próxima llamada.
  hija.on("resize", guardarLuego);
  hija.on("move", guardarLuego);

  const cerrar = () => {
    if (!vivo() || cerrando) return;
    if (modo === "normal") guardarYa();
    cerrando = true;
    arrastre = null;
    const fin = () => { if (vivo()) hija.destroy(); };
    if (enPantallaCompleta()) {
      // En Mac, cerrar a mitad de la pantalla completa deja un escritorio negro.
      hija.once("leave-full-screen", () => setTimeout(fin, 50));
      hija.setFullScreen(false);
      setTimeout(fin, 1500);
      return;
    }
    hija.close();
    setTimeout(fin, 1000); // por si la página no suelta
  };
  // La X de la ventana también la cierra siempre; en pantalla completa primero
  // sale de ella (en la Mac, si no, queda un escritorio negro).
  hija.on("close", (e) => {
    if (cerrando) return;
    if (enPantallaCompleta()) {
      e?.preventDefault?.();
      cerrar();
      return;
    }
    if (modo === "normal") guardarYa();
    cerrando = true;
  });

  controlesPorVentana.set(hija, (accion) => {
    if (accion === "estado") controlesListos = true;
    else if (accion === "expandir") { if (modo === "pildora") aplicar("mini"); else if (modo === "mini") aplicar("normal"); }
    else if (accion === "adelante") aplicar(modo === "mini" ? "normal" : "completa");
    // Esc solo saca de la pantalla completa: nunca achica la normal a mini.
    else if (accion === "atras") { if (modo === "completa") aplicar("normal"); }
    else if (accion === "mini" || accion === "pildora" || accion === "normal" || accion === "completa") { if (accion !== modo) aplicar(accion); }
    // «x»: se esconde sin colgar; «Volver a la llamada» la trae (mostrarVentana).
    else if (accion === "ocultar") { if (vivo()) hija.hide(); }
    else if (accion === "sin-llamada") { if (chica(modo)) aplicar("normal"); }
    else if (accion === "cerrar") cerrar();
    else if (accion === "arrastre-inicio" && chica(modo)) {
      arrastre = { cursor: screen.getCursorScreenPoint(), bounds: hija.getBounds(), movida: false };
    } else if ((accion === "arrastre-mover" || accion === "arrastre-fin") && arrastre) {
      const cursor = screen.getCursorScreenPoint();
      const dx = cursor.x - arrastre.cursor.x;
      const dy = cursor.y - arrastre.cursor.y;
      const area = screen.getDisplayNearestPoint(cursor).workArea;
      if (Math.hypot(dx, dy) >= 3 || arrastre.movida) {
        arrastre.movida = true;
        hija.setBounds(adentro({ ...arrastre.bounds, x: arrastre.bounds.x + dx, y: arrastre.bounds.y + dy }, area));
      }
      if (accion === "arrastre-fin") {
        // Al soltarla se pega a la esquina más cercana.
        if (arrastre.movida) {
          const b = hija.getBounds();
          ultimaMini = { ...b, ...esquinaMasCercana(b, area) };
          hija.setBounds(ultimaMini);
        }
        arrastre = null;
      }
    }
    return estado();
  });

  hija.on("focus", () => {
    // Una página vieja no sabe agrandar la mini: al tocarla vuelve a la normal.
    // La nueva espera el toque en el video (así arrastrarla no la agranda).
    if (!controlesListos && modo === "mini" && Date.now() >= quietaHasta) aplicar("normal");
  });
  hija.on("closed", () => clearTimeout(guardarEspera));
  // Un «¿seguro que quieres salir?» de la página no puede dejarla sin cerrar.
  hija.webContents.on?.("will-prevent-unload", (e) => e.preventDefault());

  aplicar("normal");
}

function controlarMiniatura(w, accion) {
  if (!w || w.isDestroyed() || !ACCIONES.includes(accion)) return null;
  return controlesPorVentana.get(w)?.(accion) ?? null;
}

function arrastrarMiniatura(w, fase) {
  if (!w || w.isDestroyed() || !["inicio", "mover", "fin"].includes(fase)) return;
  controlesPorVentana.get(w)?.("arrastre-" + fase);
}

/** «Volver a la llamada» desde la barra de Maven: trae esta ventana al frente. */
function mostrarVentana(w) {
  if (!w || w.isDestroyed()) return false;
  if (w.isMinimized()) w.restore();
  // Escondida con «x» o achicada: vuelve a la normal.
  const { modo } = controlarMiniatura(w, "estado") ?? {};
  if (modo === "pildora" || modo === "mini") controlarMiniatura(w, "normal");
  w.show();
  w.focus();
  return true;
}

/** Mantiene visible la llamada mientras un selector o permiso le quita el foco. */
function mantenerDuranteDialogo(w) {
  if (!w || w.isDestroyed()) return () => {};
  dialogosPorVentana.set(w, (dialogosPorVentana.get(w) || 0) + 1);
  mostrarVentana(w);
  let terminado = false;
  return () => {
    if (terminado) return;
    terminado = true;
    dialogosPorVentana.set(w, Math.max(0, (dialogosPorVentana.get(w) || 1) - 1));
  };
}

module.exports = {
  esLlamada, lugarNormal, lugarRecordado, esquinaMasCercana, prepararVentanaDeLlamada, mostrarVentana, controlarMiniatura,
  arrastrarMiniatura, mantenerDuranteDialogo, TAMANO_MINI, TAMANO_PILDORA, TAMANO_NORMAL, TAMANO_MINIMO, TOPE_NORMAL, QUIETA_TRAS_CAMBIO_MS,
};
