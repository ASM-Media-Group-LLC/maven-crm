// LLAMADAS AL INSTANTE (Alvaro, 28/11/2026).
//
//   A. El botón del micrófono cambia al tocar, los toques seguidos se juntan
//      (queda el último), si falla vuelve a lo real; quien entra callado deja
//      el micrófono publicado y SILENCIADO desde la entrada; y el re-pedido del
//      micrófono tras un minuto callado queda solo en Cowork.
//   B. En el teléfono: cámara media, cancelación de ruido apagada por defecto
//      (respetando lo guardado) y sin fondos. El computador queda igual.
//   C. La pantalla no se apaga en plena llamada (Wake Lock).
//   E. Los tiempos van a llamada_salud.datos (mic_ms, entrar_ms).
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { crearInterruptorDeMicro, esSalaDeCowork } from "@/lib/microAlInstante";
import { esTelefonoSegun, olvidarTelefonoParaPruebas, ruidoPorDefecto } from "@/lib/telefonoEnLlamada";
import { mantenerPantallaEncendida } from "@/lib/pantallaEncendida";

const fuentes = import.meta.glob(
  [
    "/frontend/src/hooks/useLiveKit.ts",
    "/frontend/src/pages/messenger/videocall/LiveKitCallView.tsx",
    "/frontend/src/pages/messenger/videocall/CallControls.tsx",
    "/frontend/src/lib/noise-suppression-processor.ts",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;
const livekit = fuentes["/frontend/src/hooks/useLiveKit.ts"];
const vista = fuentes["/frontend/src/pages/messenger/videocall/LiveKitCallView.tsx"];
const controles = fuentes["/frontend/src/pages/messenger/videocall/CallControls.tsx"];
const ruido = fuentes["/frontend/src/lib/noise-suppression-processor.ts"];

/** Una sala falsa: `aplicar` queda en espera hasta que la prueba la suelte. */
function salaFalsa(inicial = false) {
  let real = inicial;
  const ordenes: boolean[] = [];
  const pendientes: Array<{ prender: boolean; si: () => void; no: (e: unknown) => void }> = [];
  const vistos: Array<[boolean, boolean]> = [];
  const fallos: unknown[] = [];
  const medidas: number[] = [];
  let reloj = 0;
  const interruptor = crearInterruptorDeMicro({
    real: () => real,
    aplicar: (prender) => new Promise<void>((si, no) => { ordenes.push(prender); pendientes.push({ prender, si, no }); }),
    mostrar: (prendido, enCamino) => { vistos.push([prendido, enCamino]); },
    alFallar: (e) => { fallos.push(e); },
    alMedirPrendido: (ms) => { medidas.push(ms); },
    ahora: () => reloj,
  });
  const terminar = async () => {
    const p = pendientes.shift()!;
    real = p.prender;
    p.si();
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  };
  const fallar = async () => {
    const p = pendientes.shift()!;
    p.no(new Error("sin permiso"));
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  };
  return {
    interruptor, ordenes, vistos, fallos, medidas, terminar, fallar,
    get real() { return real; }, avanzar: (ms: number) => { reloj += ms; },
  };
}

describe("A. el botón del micrófono, al instante", () => {
  it("cambia EN EL ACTO, antes de que la sala termine, con la marca «en camino»", () => {
    const s = salaFalsa(false);
    void s.interruptor.alternar();
    expect(s.vistos[0]).toEqual([true, true]);
    expect(s.real).toBe(false); // la sala todavía no terminó
    expect(s.interruptor.querido()).toBe(true);
    expect(s.interruptor.enCamino()).toBe(true);
  });

  it("al terminar dibuja lo real y suelta la marca; mide cuánto tardó en prender", async () => {
    const s = salaFalsa(false);
    const fin = s.interruptor.alternar();
    s.avanzar(240);
    await s.terminar();
    await fin;
    expect(s.vistos[s.vistos.length - 1]).toEqual([true, false]);
    expect(s.interruptor.enCamino()).toBe(false);
    expect(s.medidas).toEqual([240]);
  });

  it("tres toques seguidos: queda el ÚLTIMO y la sala recibe una orden, no tres", async () => {
    const s = salaFalsa(false);
    const fin = s.interruptor.alternar(); // prender
    void s.interruptor.alternar();        // apagar (mientras la primera sigue)
    void s.interruptor.alternar();        // prender
    expect(s.vistos.map((v) => v[0])).toEqual([true, false, true]);
    await s.terminar();
    await fin;
    expect(s.ordenes).toEqual([true]);
    expect(s.real).toBe(true);
    expect(s.vistos[s.vistos.length - 1]).toEqual([true, false]);
  });

  it("dos toques seguidos: termina la primera y aplica la segunda", async () => {
    const s = salaFalsa(false);
    const fin = s.interruptor.alternar(); // prender
    void s.interruptor.alternar();        // apagar
    await s.terminar();                   // la sala quedó prendida…
    await s.terminar();                   // …y se corrige a apagada
    await fin;
    expect(s.ordenes).toEqual([true, false]);
    expect(s.real).toBe(false);
    expect(s.vistos[s.vistos.length - 1]).toEqual([false, false]);
  });

  it("si falla: vuelve a lo real y avisa una vez", async () => {
    const s = salaFalsa(false);
    const fin = s.interruptor.alternar();
    await s.fallar();
    await fin;
    expect(s.fallos).toHaveLength(1);
    expect(s.vistos[s.vistos.length - 1]).toEqual([false, false]);
    expect(s.interruptor.querido()).toBe(false);
  });

  it("`poner` es explícito (la pausa): apagar con un «prender» en camino lo deja apagado", async () => {
    const s = salaFalsa(false);
    const fin = s.interruptor.alternar(); // la persona prende
    void s.interruptor.poner(false);      // entra la pausa
    await s.terminar();
    await s.terminar();
    await fin;
    expect(s.real).toBe(false);
  });

  it("toggleMic va por el interruptor y la pausa decide con lo que la persona pidió", () => {
    expect(livekit).toMatch(/const toggleMic = useCallback\(async \(\) => \{\s*if \(!roomRef\.current\) return;\s*await interruptorMic\.alternar\(\);/);
    expect(vista).toMatch(/if \(typeof l\.micQuerido === "function"\) return l\.micQuerido\(\);/);
    // Los eventos de LiveKit no pisan el botón mientras hay un cambio en camino.
    expect(livekit).toMatch(/!interruptorMicRef\.current\.enCamino\(\)\) setIsMicOn/);
    expect(controles).toMatch(/aria-busy=\{micEnCamino \|\| undefined\}/);
  });

  it("quien entra callado: el micrófono se SILENCIA antes de publicarse (nunca sale al aire)", () => {
    const cuerpo = livekit.slice(livekit.indexOf("prepararMicroCalladoRef.current = async"));
    const silencia = cuerpo.indexOf("await pista.mute();");
    const publica = cuerpo.indexOf("await lp.publishTrack(pista");
    expect(silencia).toBeGreaterThan(0);
    expect(publica).toBeGreaterThan(silencia);
    // Y en la entrada, solo para quien entra callado.
    expect(livekit).toMatch(/if \(!shouldEnableMic\) \{[\s\S]{0,700}prepararMicroCallado\(room, options\.audioDeviceId\)/);
    // El primer «prender» espera esa preparación: no publica una segunda pista.
    expect(livekit).toMatch(/if \(micPreparadoRef\.current\) await micPreparadoRef\.current;/);
  });

  it("el re-pedido tras un minuto callado queda SOLO en Cowork (y el Hub)", () => {
    expect(livekit).toMatch(/const silencioLargo = esSalaDeCowork\(room\.name\)\s*&& meSilencieYoRef\.current > 0/);
    expect(esSalaDeCowork("cowork_sala_1")).toBe(true);
    expect(esSalaDeCowork("cowork_hub_1")).toBe(true);
    expect(esSalaDeCowork("meet_abc")).toBe(false);
    expect(esSalaDeCowork("call-123")).toBe(false);
    expect(esSalaDeCowork(null)).toBe(false);
  });
});

describe("B. el teléfono", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36";
  const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

  it("iPhone y Android son teléfono; el computador, la app y la tableta no", () => {
    expect(esTelefonoSegun({ ua: IPHONE, tactil: true, ladoCorto: 390, enApp: false })).toBe(true);
    expect(esTelefonoSegun({ ua: ANDROID, tactil: true, ladoCorto: 412, enApp: false })).toBe(true);
    expect(esTelefonoSegun({ ua: MAC, tactil: false, ladoCorto: 900, enApp: false })).toBe(false);
    expect(esTelefonoSegun({ ua: MAC, tactil: false, ladoCorto: 900, enApp: true })).toBe(false);
    // Una ventana angosta de computador (sin dedo) no es un teléfono.
    expect(esTelefonoSegun({ ua: MAC, tactil: false, ladoCorto: 400, enApp: false })).toBe(false);
    // El iPad se presenta como Mac con pantalla táctil, pero es grande.
    expect(esTelefonoSegun({ ua: IPAD, tactil: true, ladoCorto: 820, enApp: false })).toBe(false);
  });

  describe("con un teléfono", () => {
    beforeEach(() => {
      vi.resetModules();
      vi.doMock("@/lib/telefonoEnLlamada", () => ({ esTelefono: () => true }));
      try { localStorage.clear(); } catch { /* noop */ }
    });
    afterEach(() => {
      vi.doUnmock("@/lib/telefonoEnLlamada");
      vi.resetModules();
      try { localStorage.clear(); } catch { /* noop */ }
    });

    it("la cámara va a calidad media (sin la capa de 1080p) también fuera de Cowork", async () => {
      const { camaraEnHD } = await import("@/lib/perfilDeCamara");
      expect(camaraEnHD("meet_abc")).toBe(false);
      expect(camaraEnHD("call-123")).toBe(false);
    });

    it("sin fondos: un fondo guardado de antes no se aplica", async () => {
      const { leerFondoGuardado } = await import("@/lib/fondoDeLlamada");
      expect(leerFondoGuardado()).toBe("none");
    });
  });

  it("la cancelación de ruido: APAGADA en el teléfono, prendida en el computador; lo guardado manda", () => {
    expect(ruidoPorDefecto(null, true)).toBe(false);
    expect(ruidoPorDefecto("si", true)).toBe(true);
    expect(ruidoPorDefecto("no", true)).toBe(false);
    expect(ruidoPorDefecto(null, false)).toBe(true);
    expect(ruidoPorDefecto("no", false)).toBe(false);
    expect(ruido).toMatch(/return ruidoPorDefecto\(localStorage\.getItem\(CLAVE_RUIDO_USUARIO\), telefono\);/);
  });

  it("en el computador la cámara queda igual: HD fuera de Cowork", async () => {
    olvidarTelefonoParaPruebas();
    const { camaraEnHD } = await import("@/lib/perfilDeCamara");
    expect(camaraEnHD("meet_abc", false)).toBe(true);
    expect(camaraEnHD("cowork_x", false)).toBe(false);
    expect(camaraEnHD("meet_abc", true)).toBe(false);
  });

  it("la vista no ofrece ni baja los fondos en el teléfono", () => {
    expect(vista).toMatch(/sinFondos=\{esTelefono\(\)\}/);
    expect(vista).toMatch(/if \(!soportaProcesadorDeFondo\(\) \|\| esTelefono\(\)\) return;/);
    expect(controles).toMatch(/\{!sinFondos && \(<>/);
  });
});

describe("C. la pantalla no se apaga en la llamada", () => {
  const candadoFalso = () => {
    const sueltos: number[] = [];
    let n = 0;
    const pedidos: number[] = [];
    const nav = {
      wakeLock: {
        request: vi.fn(async () => {
          const mio = ++n;
          pedidos.push(mio);
          const c = { released: false, release: vi.fn(async () => { c.released = true; sueltos.push(mio); }), addEventListener: vi.fn() };
          return c;
        }),
      },
    };
    return { nav, sueltos, pedidos };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it("se pide al entrar y se suelta al salir", async () => {
    const { nav, sueltos } = candadoFalso();
    const soltar = mantenerPantallaEncendida(nav, document);
    await tick();
    expect(nav.wakeLock.request).toHaveBeenCalledWith("screen");
    soltar();
    await tick();
    expect(sueltos).toEqual([1]);
  });

  it("al volver a la pestaña se pide de nuevo (el navegador lo suelta al esconderla)", async () => {
    const { nav } = candadoFalso();
    const soltar = mantenerPantallaEncendida(nav, document);
    await tick();
    const primero = await nav.wakeLock.request.mock.results[0].value;
    primero.released = true; // el navegador lo soltó al esconder la pestaña
    document.dispatchEvent(new Event("visibilitychange"));
    await tick();
    expect(nav.wakeLock.request).toHaveBeenCalledTimes(2); // el inicial + el nuevo
    soltar();
  });

  it("sin la API o si la niega: no pasa nada", async () => {
    expect(() => mantenerPantallaEncendida({}, document)()).not.toThrow();
    const nav = { wakeLock: { request: vi.fn(async () => { throw new Error("NotAllowedError"); }) } };
    const soltar = mantenerPantallaEncendida(nav, document);
    await tick();
    expect(() => soltar()).not.toThrow();
  });

  it("la vista lo usa mientras dure la llamada", () => {
    expect(vista).toMatch(/useEffect\(\(\) => \(enLlamada \? mantenerPantallaEncendida\(\) : undefined\), \[enLlamada\]\);/);
  });
});

describe("E. los tiempos de la llamada van a la salud de cada minuto", () => {
  it("mic_ms y entrar_ms viajan dentro del jsonb `datos` (sin columna nueva)", () => {
    expect(livekit).toMatch(/mic_ms: tiemposMicRef\.current\.slice\(0, 20\)/);
    expect(livekit).toMatch(/entrar_ms: tiempoEntrarRef\.current/);
    expect(livekit).toMatch(/tiempoEntrarRef\.current = Date\.now\(\) - entrarDesde;/);
  });
});
