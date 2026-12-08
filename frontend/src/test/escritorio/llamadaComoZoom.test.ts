import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as web from "@/lib/modoDeLlamada";

// LA VENTANA DE LA LLAMADA COMO ZOOM (Alvaro, 02/12/2026: «la ventana se
// queda, no se puede cerrar… no sigue los parámetros de Zoom»). Reemplaza a
// los tres tamaños fijos del 01/12/2026.
//   · normal: se estira libre (mínimo 640×400), tiene pantalla completa y
//     recuerda tamaño y lugar (ajustes.json → lugarLlamada).
//   · irse a otra app la achica sola a la mini (07/12/2026, antes no); también
//     sale al compartir o con «Mini». «–» = píldora, «x» = esconder sin colgar.
//   · Esc solo deja la pantalla completa.
//   · Colgar o cerrar SIEMPRE la cierra, también con la X en pantalla completa.
const leer = (g: Record<string, unknown>) => Object.values(g)[0] as string;
const fuente = leer(import.meta.glob("../../../../desktop/src/ventanaDeLlamada.js", { query: "?raw", import: "default", eager: true }));
const main = leer(import.meta.glob("../../../../desktop/src/main.js", { query: "?raw", import: "default", eager: true }));

type Caja = { x: number; y: number; width: number; height: number };
const AREA: Caja = { x: 0, y: 25, width: 1512, height: 920 };
const MARCO = 28; // la barra de título del sistema

function cargar() {
  let cursor = { x: 0, y: 0 };
  const pantalla = () => ({ workArea: AREA });
  const electron = { screen: { getDisplayMatching: pantalla, getDisplayNearestPoint: pantalla, getCursorScreenPoint: () => cursor } };
  // El módulo de la app es JavaScript sin tipos: se prueba tal cual.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const modulo = { exports: {} as Record<string, any> };
  new Function("require", "module", fuente)(() => electron, modulo);
  return { m: modulo.exports, moverCursor: (c: { x: number; y: number }) => { cursor = c; } };
}

function ventanaFalsa() {
  let bounds: Caja = { x: 0, y: 0, width: 1100, height: 760 };
  let completa = false;
  let foco = false;
  const eventos = new Map<string, Array<(...a: unknown[]) => void>>();
  const una = new Map<string, Array<() => void>>();
  const deLaPagina = new Map<string, (e: { preventDefault: () => void }) => void>();
  const emitir = (ev: string, ...args: unknown[]) => {
    for (const f of eventos.get(ev) ?? []) f(...args);
    const unica = una.get(ev) ?? [];
    una.delete(ev);
    for (const f of unica) f();
  };
  const h = {
    getBounds: () => bounds,
    getContentBounds: () => ({ ...bounds, y: bounds.y + MARCO, height: bounds.height - MARCO }),
    setBounds: vi.fn((b: Caja) => { bounds = { ...b }; }),
    isDestroyed: vi.fn(() => false),
    isMinimized: () => false, isMaximized: () => false, restore: vi.fn(), unmaximize: vi.fn(),
    isFullScreen: () => completa,
    setFullScreen: vi.fn((si: boolean) => { completa = si; emitir(si ? "enter-full-screen" : "leave-full-screen"); }),
    isFocused: () => foco,
    setAlwaysOnTop: vi.fn(), setVisibleOnAllWorkspaces: vi.fn(), setResizable: vi.fn(),
    setMinimumSize: vi.fn(), setMaximizable: vi.fn(),
    show: vi.fn(), focus: vi.fn(), close: vi.fn(), destroy: vi.fn(),
    on: (ev: string, f: (...a: unknown[]) => void) => { eventos.set(ev, [...(eventos.get(ev) ?? []), f]); },
    once: (ev: string, f: () => void) => { una.set(ev, [...(una.get(ev) ?? []), f]); },
    webContents: {
      isDestroyed: () => false, send: vi.fn(),
      on: (ev: string, f: (e: { preventDefault: () => void }) => void) => { deLaPagina.set(ev, f); },
    },
  };
  return {
    h, emitir, deLaPagina,
    bounds: () => bounds,
    perderFoco: () => { foco = false; emitir("blur"); vi.advanceTimersByTime(400); },
    tomarFoco: () => { foco = true; emitir("focus"); },
    /** La persona la estira o la mueve a mano. */
    estirar: (b: Caja) => { bounds = { ...b }; emitir("resize"); },
  };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function memoria(inicial: Caja | null = null) {
  let guardado: Caja | null = inicial;
  return { leer: vi.fn(() => guardado), guardar: vi.fn((c: Caja) => { guardado = { ...c }; }), ver: () => guardado };
}

describe("la app y la página usan las mismas medidas", () => {
  it("mini 320×180, normal 1100×700 con tope del 92 %, mínimo 640×400", () => {
    const { m } = cargar();
    expect(m.TAMANO_MINI).toEqual({ width: web.TAMANO_MINI.w, height: web.TAMANO_MINI.h });
    expect(m.TAMANO_NORMAL).toEqual({ width: web.TAMANO_NORMAL.w, height: web.TAMANO_NORMAL.h });
    expect(m.TAMANO_MINIMO).toEqual({ width: web.TAMANO_MINIMO.w, height: web.TAMANO_MINIMO.h });
    expect(m.TOPE_NORMAL).toBe(web.TOPE_NORMAL);
    for (const area of [AREA, { x: 0, y: 0, width: 1280, height: 720 }, { x: 1512, y: 0, width: 2560, height: 1415 }]) {
      expect(m.lugarNormal(area)).toEqual(web.lugarNormal(area));
      const caja = { x: area.x + 40, y: area.y + area.height - 200, width: 320, height: 180 };
      expect(m.esquinaMasCercana(caja, area)).toEqual(web.esquinaMasCercana(caja, area));
    }
  });

  it("lo recordado se usa si cabe; si no, se mete en la pantalla y nunca baja del mínimo", () => {
    const { m } = cargar();
    expect(m.lugarRecordado(null, AREA)).toEqual(m.lugarNormal(AREA));
    expect(m.lugarRecordado({ x: "a" }, AREA)).toEqual(m.lugarNormal(AREA));
    expect(m.lugarRecordado({ x: 100, y: 100, width: 900, height: 600 }, AREA)).toEqual({ x: 100, y: 100, width: 900, height: 600 });
    // De otra pantalla que ya no está: entera dentro de esta.
    const fuera = m.lugarRecordado({ x: 4000, y: 3000, width: 900, height: 600 }, AREA);
    expect(fuera.x + fuera.width).toBeLessThanOrEqual(AREA.x + AREA.width);
    expect(fuera.y + fuera.height).toBeLessThanOrEqual(AREA.y + AREA.height);
    expect(m.lugarRecordado({ x: 0, y: 25, width: 200, height: 100 }, AREA)).toMatchObject({ width: 640, height: 400 });
  });
});

describe("la ventana de la llamada en la app", () => {
  it("nace estirable (mínimo 640×400), con pantalla completa, en la normal de la primera vez", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(v.h.setResizable).toHaveBeenLastCalledWith(true);
    expect(v.h.setMaximizable).toHaveBeenLastCalledWith(true);
    expect(v.h.setMinimumSize).toHaveBeenLastCalledWith(640, 400);
    expect(m.controlarMiniatura(v.h, "estado")).toEqual({ miniatura: false, anclada: false, modo: "normal" });
    expect(main).toMatch(/new BrowserWindow\(\{\s*width: 1100, height: 700, minWidth: 640, minHeight: 400, center: true, resizable: true, maximizable: true, fullscreenable: true,/);
    expect(main).toMatch(/acceptFirstMouse: true/);
  });

  it("recuerda el tamaño y lugar en que la dejaste (la próxima llamada abre igual)", () => {
    const { m } = cargar();
    const mem = memoria();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, mem);
    v.estirar({ x: 50, y: 80, width: 1300, height: 820 });
    vi.advanceTimersByTime(500);
    expect(mem.ver()).toEqual({ x: 50, y: 80, width: 1300, height: 820 });
    const otra = ventanaFalsa();
    m.prepararVentanaDeLlamada(otra.h, mem);
    expect(otra.bounds()).toEqual({ x: 50, y: 80, width: 1300, height: 820 });
    expect(main).toMatch(/lugarLlamada/);
    expect(main).toMatch(/prepararVentanaDeLlamada\(hija, lugarDeLaLlamada\)/);
  });

  it("irse a otra app la achica sola a la mini (07/12/2026); volver solo si la tocas", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    vi.advanceTimersByTime(5000);
    v.perderFoco();
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "mini", miniatura: true });
    expect(v.bounds().width).toBe(320);
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(true, "floating");
    // Tomar el foco no la agranda; tocarla (expandir) sí.
    v.tomarFoco();
    expect(v.bounds().width).toBe(320);
    m.controlarMiniatura(v.h, "expandir");
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "normal" });
  });

  it("con un selector o permiso abierto (compartir pantalla) NO se achica", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    vi.advanceTimersByTime(5000);
    const fin = m.mantenerDuranteDialogo(v.h);
    v.perderFoco();
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "normal" });
    fin();
  });

  it("«–» la encoge a píldora (300×52) en la misma esquina; tocarla vuelve a la mini", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "mini");
    expect(m.controlarMiniatura(v.h, "pildora")).toMatchObject({ modo: "pildora", miniatura: true });
    expect(v.bounds()).toEqual({ x: AREA.x + AREA.width - 300 - 16, y: AREA.y + 16, width: 300, height: 52 + MARCO });
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(true, "floating");
    m.controlarMiniatura(v.h, "expandir");
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "mini" });
  });

  it("«x» la esconde sin colgar; «Volver a la llamada» la trae en la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    const hide = vi.fn();
    Object.assign(v.h, { hide });
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "mini");
    m.controlarMiniatura(v.h, "ocultar");
    expect(hide).toHaveBeenCalled();
    expect(v.h.close).not.toHaveBeenCalled();
    expect(m.mostrarVentana(v.h)).toBe(true);
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "normal" });
    expect(v.h.show).toHaveBeenCalled();
  });

  it("«mini» (compartir o el botón): encima de todo en una esquina; tocarla vuelve igual que estaba", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria({ x: 60, y: 90, width: 1000, height: 640 }));
    m.controlarMiniatura(v.h, "estado");
    expect(m.controlarMiniatura(v.h, "mini")).toMatchObject({ modo: "mini", miniatura: true });
    expect(v.bounds()).toEqual({ x: AREA.x + AREA.width - 320 - 16, y: AREA.y + 16, width: 320, height: 180 + MARCO });
    expect(v.h.setMinimumSize).toHaveBeenLastCalledWith(320, 180 + MARCO); // el mínimo no la traba
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(true, "floating");
    expect(v.h.setVisibleOnAllWorkspaces).toHaveBeenLastCalledWith(true, { visibleOnFullScreen: true });
    expect(v.h.webContents.send).toHaveBeenLastCalledWith("maven:miniatura-llamada", { miniatura: true, anclada: true, modo: "mini" });
    // La página nueva no la agranda al tomar el foco (así arrastrarla no la agranda).
    v.tomarFoco();
    expect(v.bounds().width).toBe(320);
    m.controlarMiniatura(v.h, "expandir");
    expect(v.bounds()).toEqual({ x: 60, y: 90, width: 1000, height: 640 });
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(false);
  });

  it("arrastrar la mini (IPC) la deja entera en la pantalla y al soltarla se pega a la esquina más cercana", () => {
    const { m, moverCursor } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "mini");
    moverCursor({ x: 1400, y: 60 });
    m.arrastrarMiniatura(v.h, "inicio");
    moverCursor({ x: -500, y: 2000 }); // muy afuera, abajo a la izquierda
    m.arrastrarMiniatura(v.h, "mover");
    expect(v.bounds().x).toBeGreaterThanOrEqual(AREA.x);
    expect(v.bounds().y + v.bounds().height).toBeLessThanOrEqual(AREA.y + AREA.height);
    moverCursor({ x: 300, y: 700 });
    m.arrastrarMiniatura(v.h, "mover");
    m.arrastrarMiniatura(v.h, "fin");
    expect(v.bounds()).toMatchObject({ x: AREA.x + 16, y: AREA.y + AREA.height - (180 + MARCO) - 16 });
    // La próxima mini va a la misma esquina.
    m.controlarMiniatura(v.h, "expandir");
    m.controlarMiniatura(v.h, "mini");
    expect(v.bounds()).toMatchObject({ x: AREA.x + 16, y: AREA.y + AREA.height - (180 + MARCO) - 16, width: 320 });
    // En la normal arrastrar no hace nada (la mueve el sistema).
    m.controlarMiniatura(v.h, "expandir");
    const normal = v.bounds();
    m.arrastrarMiniatura(v.h, "inicio");
    moverCursor({ x: 10, y: 10 });
    m.arrastrarMiniatura(v.h, "fin");
    expect(v.bounds()).toEqual(normal);
  });

  it("pantalla completa: Esc (atras) solo sale de ella; en la normal Esc no achica", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "estado");
    expect(m.controlarMiniatura(v.h, "atras")).toMatchObject({ modo: "normal" });
    expect(v.h.setFullScreen).not.toHaveBeenCalled();
    expect(m.controlarMiniatura(v.h, "completa")).toMatchObject({ modo: "completa" });
    expect(v.h.setFullScreen).toHaveBeenLastCalledWith(true);
    expect(v.h.setResizable).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(5000);
    v.perderFoco();
    expect(v.h.setFullScreen).toHaveBeenCalledTimes(1); // ni entra ni sale sola
    expect(m.controlarMiniatura(v.h, "atras")).toMatchObject({ modo: "normal" });
    expect(v.h.setFullScreen).toHaveBeenLastCalledWith(false);
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(m.controlarMiniatura(v.h, "atras")).toMatchObject({ modo: "normal" });
  });

  it("el botón verde de la Mac también: el estado lo sigue y al salir vuelve a la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    v.h.setFullScreen(true);
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "completa" });
    v.h.setFullScreen(false);
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "normal" });
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
  });

  it("una página vieja: «anclaje» no hace nada y tocar la mini la devuelve a la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "mini");
    expect(m.controlarMiniatura(v.h, "anclaje")).toEqual({ miniatura: true, anclada: true, modo: "mini" });
    vi.advanceTimersByTime(1500);
    v.tomarFoco();
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(m.controlarMiniatura(v.h, "inventada")).toBeNull();
  });

  it("terminada la llamada, la mini vuelve a la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "mini");
    m.controlarMiniatura(v.h, "sin-llamada");
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
  });

  it("colgar la cierra en cualquier tamaño, también en pantalla completa, aunque la página no suelte", () => {
    const { m } = cargar();
    const normal = ventanaFalsa();
    m.prepararVentanaDeLlamada(normal.h, memoria());
    m.controlarMiniatura(normal.h, "cerrar");
    expect(normal.h.close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(normal.h.destroy).toHaveBeenCalledOnce();

    const mini = ventanaFalsa();
    m.prepararVentanaDeLlamada(mini.h, memoria());
    m.controlarMiniatura(mini.h, "mini");
    m.controlarMiniatura(mini.h, "cerrar");
    vi.advanceTimersByTime(1000);
    expect(mini.h.destroy).toHaveBeenCalledOnce();

    const completa = ventanaFalsa();
    m.prepararVentanaDeLlamada(completa.h, memoria());
    m.controlarMiniatura(completa.h, "completa");
    m.controlarMiniatura(completa.h, "cerrar");
    expect(completa.h.setFullScreen).toHaveBeenLastCalledWith(false); // primero sale (Mac)
    vi.advanceTimersByTime(60);
    expect(completa.h.destroy).toHaveBeenCalled();

    // Un «¿seguro que quieres salir?» no la deja abierta.
    const e = { preventDefault: vi.fn() };
    normal.deLaPagina.get("will-prevent-unload")?.(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it("la X en pantalla completa: primero sale de ella y después se cierra (sin escritorio negro)", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, memoria());
    m.controlarMiniatura(v.h, "completa");
    const e = { preventDefault: vi.fn() };
    v.emitir("close", e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(v.h.setFullScreen).toHaveBeenLastCalledWith(false);
    vi.advanceTimersByTime(60);
    expect(v.h.destroy).toHaveBeenCalled();
  });

  it("la X en la normal recuerda el lugar y no se frena", () => {
    const { m } = cargar();
    const mem = memoria();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h, mem);
    v.estirar({ x: 10, y: 40, width: 800, height: 500 });
    const e = { preventDefault: vi.fn() };
    v.emitir("close", e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(mem.ver()).toEqual({ x: 10, y: 40, width: 800, height: 500 });
  });
});

// Después de salir, la ventana de la llamada SIEMPRE se cierra en la app (02/12/2026):
// también la del Meet por link y la del invitado, no solo la del Messenger.
const paginas = import.meta.glob(["../../pages/VideoCallPage.tsx", "../../pages/meet/MeetLinkPage.tsx", "../../pages/meet/MeetGuestPage.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
describe("salir cierra la ventana de la llamada", () => {
  it("Messenger, Meet por link e invitado piden «cerrar» al salir", () => {
    const de = (fin: string) => Object.entries(paginas).find(([k]) => k.endsWith(fin))?.[1] ?? "";
    expect(de("VideoCallPage.tsx")).toMatch(/pedir\("cerrar"\)/);
    expect(de("MeetLinkPage.tsx")).toMatch(/Promise\.resolve\(salir\(\)\)\.finally\(cerrarVentanaDeLlamada\)/);
    expect(de("MeetGuestPage.tsx")).toMatch(/Promise\.resolve\(leave\(\)\)\.finally\(cerrarVentanaDeLlamada\)/);
  });
});
