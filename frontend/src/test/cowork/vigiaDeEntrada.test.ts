import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENTRADA_INICIAL, ENTRE_INTENTOS_MS, SIN_ENTRAR_MS, mirarEntrada, type EstadoDeEntrada } from "@/lib/vigiaDeEntrada";
import { bajarSinSalir } from "@/lib/bajarSinSalir";
import { marcarLlamadaActiva, olvidarLlamadasActivas, salaConectadaAqui } from "@/lib/llamadaActiva";
import { cuadrosQuietos, daImagen } from "@/lib/imagenDeCamara";

// 16/12/2026: «se desactiva la cámara de un momento a otro y me descuenta el
// tiempo». Bajar un archivo del Drive colgaba la llamada; y quien salía y volvía
// a la misma sala quedaba con el reloj andando y sin llamada.
const crudo = (m: Record<string, unknown>) => Object.values(m)[0] as string;
const vista = crudo(import.meta.glob("../../pages/messenger/videocall/LiveKitCallView.tsx", { query: "?raw", import: "default", eager: true }));
const sala = crudo(import.meta.glob("../../pages/cowork/CoworkParticipantView.tsx", { query: "?raw", import: "default", eager: true }));

describe("el vigía de la entrada", () => {
  const afuera = { debeEstar: true, conexion: null } as const;
  it("espera lo que tarda en entrar, reintenta, y no insiste a cada rato", () => {
    let m: EstadoDeEntrada = ENTRADA_INICIAL;
    const t0 = 1_000_000;
    let r = mirarEntrada(afuera, m, t0); m = r.memoria;
    expect(r.reintentar).toBe(false);
    r = mirarEntrada(afuera, m, t0 + SIN_ENTRAR_MS - 1); m = r.memoria;
    expect([r.reintentar, r.sinEntrar]).toEqual([false, false]);
    r = mirarEntrada(afuera, m, t0 + SIN_ENTRAR_MS); m = r.memoria;
    expect([r.reintentar, r.sinEntrar]).toEqual([true, true]);
    r = mirarEntrada(afuera, m, t0 + SIN_ENTRAR_MS + 5_000); m = r.memoria;
    expect([r.reintentar, r.sinEntrar]).toEqual([false, true]);
    r = mirarEntrada(afuera, m, t0 + SIN_ENTRAR_MS + ENTRE_INTENTOS_MS); m = r.memoria;
    expect(r.reintentar).toBe(true);
    expect(m.intentos).toBe(2);
  });
  it.each(["conectada", "reconectando", "desconectada", "dormido", "reemplazada"] as const)("con «%s» no toca nada", (conexion) => {
    const r = mirarEntrada({ debeEstar: true, conexion }, { desde: 0, intentos: 3, ultimoIntento: 0 }, 9e9);
    expect(r).toEqual({ reintentar: false, sinEntrar: false, memoria: ENTRADA_INICIAL });
  });
  it("sin sala, en pausa de llamada o en otra pestaña tampoco", () => {
    expect(mirarEntrada({ debeEstar: false, conexion: null }, { desde: 0, intentos: 0, ultimoIntento: 0 }, 9e9).reintentar).toBe(false);
  });
  it("volver a la MISMA sala suelta el «ya me salí»", () => {
    expect(sala).toContain("if (myAssignment?.room_id && !prevRoomIdRef.current) setManuallyLeft(false);");
  });
});

describe("bajar un archivo no corta la llamada", () => {
  beforeEach(() => olvidarLlamadasActivas());
  afterEach(() => { olvidarLlamadasActivas(); document.querySelectorAll("iframe").forEach((f) => f.remove()); });
  it("la llamada se suelta al irse la página, no al empezar una descarga", () => {
    expect(vista).not.toContain('addEventListener("beforeunload"');
    expect(vista).toContain('window.addEventListener("pagehide", h);');
  });
  it("con llamada, baja por un marco escondido", () => {
    marcarLlamadaActiva("cowork_x_0");
    expect(salaConectadaAqui("cowork_x_0")).toBe(true);
    bajarSinSalir("about:blank#archivo");
    const marco = document.querySelector("iframe");
    expect(marco?.hidden).toBe(true);
    expect(marco?.getAttribute("src")).toBe("about:blank#archivo");
  });
});

describe("cámara prendida sin imagen", () => {
  it("solo se sospecha con dos lecturas iguales; sin dato, no", () => {
    expect(cuadrosQuietos(10, 10)).toBe(true);
    expect(cuadrosQuietos(10, 11)).toBe(false);
    expect(cuadrosQuietos(null, 10)).toBe(false);
    expect(cuadrosQuietos(10, null)).toBe(false);
  });
  it("sin un solo cuadro en el tiempo dado, no da imagen", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("MediaStream", class {});
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const p = daImagen({} as MediaStreamTrack, 4_000);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await p).toBe(false);
    play.mockRestore(); vi.unstubAllGlobals(); vi.useRealTimers();
  });
});
