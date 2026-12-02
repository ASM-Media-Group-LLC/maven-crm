// LA VENTANA DE LA LLAMADA: TRES TAMAÑOS, COMO ZOOM (Alvaro, 01/12/2026).
//
// Antes (18/11/2026) la ventana se podía estirar a mano, se achicaba a una
// ventanita con botón de anclar, y el «↗» la mandaba a pantalla completa con
// la pantalla completa de la PÁGINA. Mientras macOS animaba esa pantalla
// completa, la ventana perdía el foco y se achicaba sola: entraba y salía,
// saltaba, y una vez quedó trabada a 1512×982 sin cómo cerrarla.
//
// Ahora hay UN solo estado y tres tamaños fijos:
//   · mini     — 320×180, encima de todo y en todos los escritorios, pegada a
//                la esquina más cercana al soltarla; nunca medio afuera.
//   · normal   — 1100×700 centrada (máximo el 92 % de la pantalla).
//   · completa — la pantalla completa del sistema (no la de la página).
// No se estira a mano en mini ni en normal. Se cambia solo con los controles:
// la página pide «adelante» (↗) o «atras» (Esc), un paso a la vez.
// Después de cada cambio, 1,5 s sin cambios automáticos; en pantalla completa
// nunca se achica sola. Colgar o cerrar la ventana SIEMPRE la cierra.
//
// Las medidas son las mismas de frontend/src/lib/modoDeLlamada.ts
// (test/escritorio/llamadaTresTamanos.test.ts lo exige).
//
// Compatibilidad: una página vieja sigue hablando con «estado», «expandir» y
// «anclaje» (este último ya no hace nada: la mini siempre va encima) y lee
// { miniatura, anclada }; la nueva lee además { modo }.
const { screen } = require("electron");
const controlesPorVentana = new WeakMap();
const dialogosPorVentana = new WeakMap();

const TAMANO_MINI = { width: 320, height: 180 };
const TAMANO_NORMAL = { width: 1100, height: 700 };
const TOPE_NORMAL = 0.92;
const MARGEN_MINI = 16;
const QUIETA_TRAS_CAMBIO_MS = 1500;
const ACCIONES = ["estado", "expandir", "anclaje", "adelante", "atras", "mini", "normal", "completa", "cerrar", "sin-llamada"];

/** ¿Esta dirección es una llamada (Messenger) o un Meet de Maven? */
function esLlamada(url) {
  try {
    const { pathname } = new URL(url);
    return /^\/(call|meet|entrar|unirse)\/[^/]+/.test(pathname);
  } catch {
    return false;
  }
}

/** La normal, centrada y achicada (sin deformarse) si no cabe. */
function lugarNormal(area) {
  const escala = Math.min(1, (area.width * TOPE_NORMAL) / TAMANO_NORMAL.width, (area.height * TOPE_NORMAL) / TAMANO_NORMAL.height);
  const width = Math.round(TAMANO_NORMAL.width * escala);
  const height = Math.round(TAMANO_NORMAL.height * escala);
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height };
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

/** Que la caja quede entera dentro del área. */
function adentro(caja, area) {
  return {
    ...caja,
    x: Math.max(area.x, Math.min(caja.x, area.x + area.width - caja.width)),
    y: Math.max(area.y, Math.min(caja.y, area.y + area.height - caja.height)),
  };
}

function prepararVentanaDeLlamada(hija) {
  if (controlesPorVentana.has(hija)) return;
  let modo = "normal";
  let quietaHasta = 0;
  let pendiente = null;     // el modo que va después de salir de pantalla completa
  let enLlamada = true;     // una página vieja nunca avisa que terminó
  let controlesListos = false;
  let ultimaMini = null;    // dónde se dejó la mini (se recuerda la esquina)
  let arrastre = null;
  let cerrando = false;

  const vivo = () => !hija.isDestroyed();
  const estado = () => ({ miniatura: modo === "mini", anclada: modo === "mini", modo });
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

  const aplicar = (nuevo) => {
    if (!vivo() || cerrando) return;
    arrastre = null;
    quietaHasta = Date.now() + QUIETA_TRAS_CAMBIO_MS;
    // Primero se sale de la pantalla completa; el resto va al terminar
    // (leave-full-screen). Cambiar el tamaño a mitad de la animación es lo que rebotaba.
    if (enPantallaCompleta() && nuevo !== "completa") {
      pendiente = nuevo;
      hija.setFullScreen(false);
      return;
    }
    if (hija.isMinimized()) hija.restore();
    if (hija.isMaximized()) hija.unmaximize();
    modo = nuevo;
    // En la mini no se ven los tres botoncitos de la Mac encima del video.
    llamar("setWindowButtonVisibility", nuevo !== "mini");
    if (nuevo === "completa") {
      encima(false);
      llamar("setResizable", true); // macOS no entra a pantalla completa si no se puede estirar
      hija.setFullScreen(true);
    } else if (nuevo === "mini") {
      llamar("setResizable", false);
      const m = marco();
      const caja = { width: TAMANO_MINI.width + m.width, height: TAMANO_MINI.height + m.height };
      const desde = ultimaMini ?? hija.getBounds();
      const area = screen.getDisplayMatching({ ...desde, ...caja }).workArea;
      // Sin lugar recordado, arriba a la derecha (abajo a la derecha ya la usa la ventanita de Maven entero).
      const base = ultimaMini ? { ...ultimaMini, ...caja } : { x: area.x + area.width, y: area.y, ...caja };
      hija.setBounds({ ...esquinaMasCercana(base, area), ...caja });
      encima(true);
    } else {
      encima(false);
      llamar("setResizable", false);
      hija.setBounds(lugarNormal(screen.getDisplayMatching(hija.getBounds()).workArea));
    }
    avisar();
  };

  // La pantalla completa también puede llegar por el menú del sistema (o una
  // página vieja que pide la de la página): el estado la sigue.
  hija.on("enter-full-screen", () => {
    if (modo === "completa") return;
    modo = "completa";
    quietaHasta = Date.now() + QUIETA_TRAS_CAMBIO_MS;
    encima(false);
    avisar();
  });
  hija.on("leave-full-screen", () => {
    const despues = pendiente ?? "normal";
    pendiente = null;
    modo = "normal"; // ya no está en completa: aplicar() decide el resto
    if (!cerrando) aplicar(despues);
  });

  const cerrar = () => {
    if (!vivo() || cerrando) return;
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

  controlesPorVentana.set(hija, (accion) => {
    if (accion === "estado") { controlesListos = true; enLlamada = true; }
    else if (accion === "expandir") { if (modo === "mini") aplicar("normal"); }
    else if (accion === "adelante") aplicar(modo === "mini" ? "normal" : "completa");
    else if (accion === "atras") aplicar(modo === "completa" ? "normal" : "mini");
    else if (accion === "mini" || accion === "normal" || accion === "completa") { if (accion !== modo) aplicar(accion); }
    else if (accion === "sin-llamada") { enLlamada = false; if (modo !== "normal") aplicar("normal"); }
    else if (accion === "cerrar") cerrar();
    else if (accion === "arrastre-inicio" && modo === "mini") {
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

  // Al perder el foco, la normal se achica a mini (que la llamada no se
  // esconda detrás de Maven). Un momento de gracia: los diálogos del sistema
  // (permisos, elegir pantalla) también le sacan el foco un instante.
  // Nunca en pantalla completa ni justo después de un cambio.
  let espera = null;
  hija.on("blur", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (!vivo() || hija.isFocused() || cerrando) return;
      if (!enLlamada || modo !== "normal" || pendiente || enPantallaCompleta() || hija.isMinimized()) return;
      if (dialogosPorVentana.get(hija) || Date.now() < quietaHasta) return;
      aplicar("mini");
    }, 400);
  });
  hija.on("focus", () => {
    clearTimeout(espera);
    // Una página vieja no sabe agrandarla: al tocarla vuelve a la normal.
    // La nueva espera el toque en el video (así arrastrarla no la agranda).
    if (!controlesListos && modo === "mini" && Date.now() >= quietaHasta) aplicar("normal");
  });
  hija.on("closed", () => clearTimeout(espera));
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
  controlarMiniatura(w, "expandir");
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
  esLlamada, lugarNormal, esquinaMasCercana, prepararVentanaDeLlamada, mostrarVentana, controlarMiniatura,
  arrastrarMiniatura, mantenerDuranteDialogo, TAMANO_MINI, TAMANO_NORMAL, TOPE_NORMAL, QUIETA_TRAS_CAMBIO_MS,
};
