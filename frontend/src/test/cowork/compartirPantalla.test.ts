import { describe, it, expect, afterEach, vi } from "vitest";
import { puedeCompartirPantalla, motivoDeFalloAlCompartir } from "@/lib/compartirPantalla";

// Compartir pantalla no existe en los teléfonos, y hasta ahora el botón estaba
// igual y el error se tragaba en un console.error: quien lo tocaba desde el
// celular no veía absolutamente nada pasar. Se reportó como "el botón no
// funciona", que es exactamente lo que parecía.

const conGetDisplayMedia = (existe: boolean) => {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: existe ? { getDisplayMedia: () => {} } : {},
  });
};

/** El puntero del dispositivo: grueso = se maneja con un dedo. */
const conPuntero = (grueso: boolean) => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true, writable: true,
    value: (q: string) => ({ matches: q.includes("coarse") ? grueso : false, media: q,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }),
  });
};

afterEach(() => { vi.restoreAllMocks(); conGetDisplayMedia(true); conPuntero(false); });

describe("saber si se puede compartir pantalla", () => {
  it("en una computadora, sí", () => {
    conGetDisplayMedia(true); conPuntero(false);
    expect(puedeCompartirPantalla()).toBe(true);
  });

  it("una laptop Windows táctil sí permite compartir", () => {
    conGetDisplayMedia(true); conPuntero(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    expect(puedeCompartirPantalla()).toBe(true);
  });

  it("en un iPhone, no: la función ni existe", () => {
    conGetDisplayMedia(false); conPuntero(true);
    expect(puedeCompartirPantalla()).toBe(false);
  });

  // LA TRAMPA. Android SÍ expone getDisplayMedia, pero nunca la implementó:
  // siempre rechaza. Mirar solo si la función existe daba "sí puede" y el
  // teléfono se quedaba otra vez sin explicación.
  it("en un Android tampoco, aunque la función exista", () => {
    conGetDisplayMedia(true); conPuntero(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14) Mobile");
    expect(puedeCompartirPantalla()).toBe(false);
  });
});

describe("qué se le dice a la persona", () => {
  it("en un teléfono, el motivo real y qué hacer en su lugar", () => {
    conGetDisplayMedia(false); conPuntero(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone) Mobile");
    const m = motivoDeFalloAlCompartir(new Error("lo que sea"));
    expect(m).toContain("teléfonos");
    expect(m).toContain("computadora");
    expect(m).toContain("Hazlo");   // neutro, sin voseo
  });

  it("si la captura no está disponible en escritorio, explica dónde reintentar", () => {
    conGetDisplayMedia(false); conPuntero(false);
    expect(motivoDeFalloAlCompartir(null)).toContain("ventana principal de la llamada");
  });

  // Cerrar el diálogo del navegador es una decisión, no un error. Avisarla
  // sería regañar a alguien por cambiar de opinión.
  // Android rechaza con NotAllowedError, el MISMO error que "cerré el diálogo".
  // Sin mirar el puntero, este caso caía en el silencio de abajo y el botón
  // volvía a no hacer nada.
  it("en Android, el NotAllowedError NO se toma como una cancelación", () => {
    conGetDisplayMedia(true); conPuntero(true);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14) Mobile");
    const androide = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    expect(motivoDeFalloAlCompartir(androide)).toContain("teléfonos");
  });

  it("si canceló el diálogo, NO se le dice nada", () => {
    conGetDisplayMedia(true); conPuntero(false);
    const cancelo = Object.assign(new Error("Permission denied"), { name: "NotAllowedError" });
    expect(motivoDeFalloAlCompartir(cancelo)).toBeNull();
    const aborto = Object.assign(new Error("aborted"), { name: "AbortError" });
    expect(motivoDeFalloAlCompartir(aborto)).toBeNull();
  });

  it("un error de verdad sí se cuenta, pero nunca con el texto en inglés del navegador", () => {
    conGetDisplayMedia(true); conPuntero(false);
    const roto = Object.assign(new Error("Invalid state"), { name: "InvalidStateError" });
    const m = motivoDeFalloAlCompartir(roto);
    expect(m).toContain("No se pudo compartir la pantalla");
    expect(m).not.toContain("Invalid state");
  });

  // Erick (11/12/2026): «Could not start video source» le salía en inglés y sin
  // decirle qué hacer.
  it("si el sistema no deja tomar la pantalla, explica qué hacer en su idioma", () => {
    conGetDisplayMedia(true); conPuntero(false);
    const bloqueada = Object.assign(new Error("Could not start video source"), { name: "NotReadableError" });
    const m = motivoDeFalloAlCompartir(bloqueada);
    expect(m).toContain("Reinicia el computador");
    expect(m).not.toContain("Could not start");
    expect(motivoDeFalloAlCompartir({ name: "TrackStartError" })).toBe(m);
  });

  it("y si no trae mensaje, algo se dice igual", () => {
    conGetDisplayMedia(true); conPuntero(false);
    expect(motivoDeFalloAlCompartir(null)).toBeTruthy();
  });
});
