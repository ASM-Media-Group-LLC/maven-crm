import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as web from "@/lib/modoDeLlamada";

// LA VENTANA DE LA LLAMADA: TRES TAMAÑOS, COMO ZOOM (Alvaro, 01/12/2026: «se
// estira y se deforma, la ventanita se esconde, el ↗ entra y sale de pantalla
// completa, y una ventana se quedó trabada sin poder cerrarla»).
//   · mini (320×180, encima de todo, pegada a una esquina) · normal (1100×700
//     centrada, máx. 92 %) · completa. No se estira a mano.
//   · ↗ sube un paso, Esc baja uno. Tras un cambio, 1,5 s sin cambios solos;
//     en pantalla completa nunca se achica sola.
//   · Colgar o cerrar SIEMPRE la cierra.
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
  const emitir = (ev: string) => {
    for (const f of eventos.get(ev) ?? []) f();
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
  };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("la app y la página usan las mismas medidas", () => {
  it("mini 320×180, normal 1100×700 con tope del 92 % y 1,5 s quieta", () => {
    const { m } = cargar();
    expect(m.TAMANO_MINI).toEqual({ width: web.TAMANO_MINI.w, height: web.TAMANO_MINI.h });
    expect(m.TAMANO_NORMAL).toEqual({ width: web.TAMANO_NORMAL.w, height: web.TAMANO_NORMAL.h });
    expect(m.TOPE_NORMAL).toBe(web.TOPE_NORMAL);
    expect(m.QUIETA_TRAS_CAMBIO_MS).toBe(web.QUIETA_TRAS_CAMBIO_MS);
    for (const area of [AREA, { x: 0, y: 0, width: 1280, height: 720 }, { x: 1512, y: 0, width: 2560, height: 1415 }]) {
      expect(m.lugarNormal(area)).toEqual(web.lugarNormal(area));
      const caja = { x: area.x + 40, y: area.y + area.height - 200, width: 320, height: 180 };
      expect(m.esquinaMasCercana(caja, area)).toEqual(web.esquinaMasCercana(caja, area));
    }
  });

  it("la normal nunca pasa del 92 % y no se deforma", () => {
    const chica = web.lugarNormal({ x: 0, y: 0, width: 1024, height: 640 });
    expect(chica.width).toBeLessThanOrEqual(Math.round(1024 * 0.92));
    expect(chica.height).toBeLessThanOrEqual(Math.round(640 * 0.92));
    expect(chica.width / chica.height).toBeCloseTo(1100 / 700, 1);
    expect(web.lugarNormal({ x: 0, y: 0, width: 2560, height: 1440 })).toMatchObject({ width: 1100, height: 700 });
  });

  it("↗ y Esc, un paso a la vez", () => {
    expect(web.modoSiguiente("mini")).toBe("normal");
    expect(web.modoSiguiente("normal")).toBe("completa");
    expect(web.modoSiguiente("completa")).toBe("completa");
    expect(web.modoAnterior("completa")).toBe("normal");
    expect(web.modoAnterior("normal")).toBe("mini");
    expect(web.modoAnterior("mini")).toBe("mini");
  });
});

describe("la ventana de la llamada en la app", () => {
  it("nace en la normal, centrada y sin poder estirarse", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(v.h.setResizable).toHaveBeenLastCalledWith(false);
    expect(m.controlarMiniatura(v.h, "estado")).toEqual({ miniatura: false, anclada: false, modo: "normal" });
    expect(main).toMatch(/new BrowserWindow\(\{\s*width: 1100, height: 700, center: true, resizable: false, maximizable: false, fullscreenable: true,/);
  });

  it("al perder el foco pasa a mini, encima de todo y en una esquina — pero nunca justo después de un cambio", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    m.controlarMiniatura(v.h, "estado");
    v.perderFoco();
    expect(v.bounds()).toEqual(m.lugarNormal(AREA)); // recién abierta: quieta
    vi.advanceTimersByTime(1500);
    v.perderFoco();
    expect(v.bounds()).toEqual({ x: AREA.x + AREA.width - 320 - 16, y: AREA.y + 16, width: 320, height: 180 + MARCO });
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(true, "floating");
    expect(v.h.setVisibleOnAllWorkspaces).toHaveBeenLastCalledWith(true, { visibleOnFullScreen: true });
    expect(v.h.setResizable).toHaveBeenLastCalledWith(false);
    expect(v.h.webContents.send).toHaveBeenLastCalledWith("maven:miniatura-llamada", { miniatura: true, anclada: true, modo: "mini" });
    // La página nueva no la agranda al tomar el foco (así arrastrarla no la agranda).
    v.tomarFoco();
    expect(v.bounds().width).toBe(320);
  });

  it("arrastrarla la deja entera en la pantalla y al soltarla se pega a la esquina más cercana", () => {
    const { m, moverCursor } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "atras");
    expect(v.bounds().width).toBe(320);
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
    // Vuelve a la mini en la misma esquina.
    m.controlarMiniatura(v.h, "expandir");
    vi.advanceTimersByTime(1500);
    v.perderFoco();
    expect(v.bounds()).toMatchObject({ x: AREA.x + 16, y: AREA.y + AREA.height - (180 + MARCO) - 16, width: 320 });
  });

  it("↗: mini → normal → completa; Esc: completa → normal → mini; en completa no se achica sola", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "atras");
    expect(m.controlarMiniatura(v.h, "adelante")).toMatchObject({ modo: "normal" });
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(m.controlarMiniatura(v.h, "adelante")).toMatchObject({ modo: "completa" });
    expect(v.h.setFullScreen).toHaveBeenLastCalledWith(true);
    expect(v.h.setResizable).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(5000);
    v.perderFoco();
    v.perderFoco();
    expect(v.h.setFullScreen).toHaveBeenCalledTimes(1); // ni entra ni sale sola
    expect(m.controlarMiniatura(v.h, "atras")).toMatchObject({ modo: "normal" });
    expect(v.h.setFullScreen).toHaveBeenLastCalledWith(false);
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(v.h.setResizable).toHaveBeenLastCalledWith(false);
    expect(m.controlarMiniatura(v.h, "atras")).toMatchObject({ modo: "mini" });
  });

  it("la pantalla completa del menú del sistema también la entiende, y al salir vuelve a la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    v.h.setFullScreen(true);
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "completa" });
    v.h.setFullScreen(false);
    expect(m.controlarMiniatura(v.h, "estado")).toMatchObject({ modo: "normal" });
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
  });

  it("una página vieja: «anclaje» ya no hace nada y tocarla la devuelve a la normal", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    vi.advanceTimersByTime(1500);
    v.perderFoco();
    expect(v.bounds().width).toBe(320);
    expect(m.controlarMiniatura(v.h, "anclaje")).toEqual({ miniatura: true, anclada: true, modo: "mini" });
    expect(v.h.setAlwaysOnTop).toHaveBeenLastCalledWith(true, "floating");
    vi.advanceTimersByTime(1500);
    v.tomarFoco();
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    expect(m.controlarMiniatura(v.h, "inventada")).toBeNull();
  });

  it("terminada la llamada vuelve a la normal y deja de achicarse", () => {
    const { m } = cargar();
    const v = ventanaFalsa();
    m.prepararVentanaDeLlamada(v.h);
    m.controlarMiniatura(v.h, "estado");
    m.controlarMiniatura(v.h, "atras");
    m.controlarMiniatura(v.h, "sin-llamada");
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
    vi.advanceTimersByTime(1500);
    v.perderFoco();
    expect(v.bounds()).toEqual(m.lugarNormal(AREA));
  });

  it("colgar la cierra en cualquier tamaño, también en pantalla completa, aunque la página no suelte", () => {
    const { m } = cargar();
    const normal = ventanaFalsa();
    m.prepararVentanaDeLlamada(normal.h);
    m.controlarMiniatura(normal.h, "cerrar");
    expect(normal.h.close).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1000);
    expect(normal.h.destroy).toHaveBeenCalledOnce();

    const completa = ventanaFalsa();
    m.prepararVentanaDeLlamada(completa.h);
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
});
