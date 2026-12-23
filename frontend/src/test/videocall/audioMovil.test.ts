import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { esperarParaRecapturar, mantenerAudioMovil, reintentarAudioMovil } from "@/lib/audioMovil";

function telefono(userAgent = "iPhone") {
  const audioSession = { type: "auto" };
  vi.stubGlobal("navigator", { userAgent, audioSession });
  return audioSession;
}

function iphone() {
  telefono();
  const remove = vi.fn();
  const nativePromise = vi.fn().mockResolvedValue({});
  let evento: (d: unknown) => void = () => {};
  const addListener = vi.fn((_plugin: string, _nombre: string, callback: typeof evento) => {
    evento = callback;
    return { remove };
  });
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, nativePromise, addListener });
  return { remove, nativePromise, addListener, informar: (d: unknown) => evento(d) };
}

function visible(si: boolean) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(si ? "visible" : "hidden");
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  window.dispatchEvent(new Event("pagehide"));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("sesión de voz del teléfono", () => {
  it("dos salas comparten una sesión. Ocultar la app no la termina y colgar la última sí", () => {
    const cap = iphone();
    const revisar = vi.fn();
    const primera = mantenerAudioMovil(revisar);
    const segunda = mantenerAudioMovil(revisar);
    expect(cap.nativePromise.mock.calls).toEqual([["AudioLlamada", "establecer", { activa: true }]]);
    expect(cap.addListener).toHaveBeenCalledWith("AudioLlamada", "recuperar", expect.any(Function));
    visible(false);
    cap.informar({});
    vi.advanceTimersByTime(60_000);
    expect(esperarParaRecapturar()).toBe(true);
    expect(revisar).not.toHaveBeenCalled();
    primera(); primera();
    expect(cap.nativePromise).toHaveBeenCalledTimes(1);
    visible(true);
    cap.informar({});
    window.dispatchEvent(new Event("pageshow"));
    vi.advanceTimersByTime(1_000);
    expect(revisar).toHaveBeenCalledTimes(1);
    segunda();
    expect(cap.nativePromise).toHaveBeenLastCalledWith("AudioLlamada", "establecer", { activa: false });
    expect(cap.remove).toHaveBeenCalledTimes(1);
  });

  it("respeta una interrupción hasta que el sistema devuelve el audio", () => {
    const cap = iphone();
    const revisar = vi.fn();
    const salir = mantenerAudioMovil(revisar);
    cap.informar({ interrumpida: true });
    visible(true);
    vi.advanceTimersByTime(60_000);
    expect(esperarParaRecapturar()).toBe(true);
    expect(revisar).not.toHaveBeenCalled();
    expect(cap.nativePromise).toHaveBeenCalledTimes(1);
    reintentarAudioMovil();
    expect(cap.nativePromise).toHaveBeenLastCalledWith("AudioLlamada", "reintentar");
    cap.informar({});
    vi.advanceTimersByTime(1_000);
    expect(revisar).toHaveBeenCalledTimes(1);
    expect(esperarParaRecapturar()).toBe(false);
    salir();
  });

  it("solo una interrupción del sistema silencia las dos salas", () => {
    const cap = iphone();
    const micA = vi.fn();
    const micB = vi.fn();
    const salirA = mantenerAudioMovil(undefined, micA);
    const salirB = mantenerAudioMovil(undefined, micB);
    visible(false);
    cap.informar({});
    visible(true);
    vi.advanceTimersByTime(1_000);
    expect(micA).not.toHaveBeenCalled();
    expect(micB).not.toHaveBeenCalled();
    cap.informar({ interrumpida: true });
    expect(micA).toHaveBeenCalledOnce();
    expect(micB).toHaveBeenCalledOnce();
    salirA();
    cap.informar({});
    cap.informar({ interrumpida: true });
    expect(micA).toHaveBeenCalledOnce();
    expect(micB).toHaveBeenCalledTimes(2);
    salirB();
  });

  it("un aviso tardío de los auriculares no toca la siguiente llamada", () => {
    const cap = iphone();
    const revisar = vi.fn();
    const salir = mantenerAudioMovil(revisar);
    cap.informar({});
    window.dispatchEvent(new Event("pagehide"));
    salir();
    expect(cap.remove).toHaveBeenCalledOnce();
    const siguiente = vi.fn();
    const terminar = mantenerAudioMovil(siguiente);
    const avisoViejo = cap.addListener.mock.calls[0][2];
    avisoViejo({ interrumpida: true });
    vi.advanceTimersByTime(2_000);
    expect(revisar).not.toHaveBeenCalled();
    expect(siguiente).not.toHaveBeenCalled();
    expect(esperarParaRecapturar()).toBe(false);
    cap.informar({});
    vi.advanceTimersByTime(1_000);
    expect(siguiente).toHaveBeenCalledOnce();
    terminar();
  });

  it.each(["Android", "iPhone"])("pide audio de conversación en %s web y restaura la sesión al colgar", (ua) => {
    const audio = telefono(ua);
    const salir = mantenerAudioMovil();
    expect(audio.type).toBe("play-and-record");
    visible(false);
    expect(audio.type).toBe("play-and-record");
    salir();
    expect(audio.type).toBe("auto");
    const otra = mantenerAudioMovil();
    audio.type = "playback";
    otra();
    expect(audio.type).toBe("playback");
  });

  it("sin API de voz en el teléfono conserva la recuperación al volver", () => {
    vi.stubGlobal("navigator", { userAgent: "Android" });
    const revisar = vi.fn();
    const salir = mantenerAudioMovil(revisar);
    visible(false); visible(true); vi.advanceTimersByTime(1_000);
    expect(revisar).toHaveBeenCalledOnce();
    salir();
  });

  it("una ventana de computadora en segundo plano conserva su vigilancia normal", () => {
    const audio = telefono("Macintosh");
    const revisar = vi.fn();
    const salir = mantenerAudioMovil(revisar);
    visible(false);
    expect(esperarParaRecapturar()).toBe(false);
    visible(true); vi.advanceTimersByTime(1_000);
    expect(revisar).not.toHaveBeenCalled();
    expect(audio.type).toBe("auto");
    salir();
  });
});
