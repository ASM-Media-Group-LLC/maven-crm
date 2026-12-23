import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLAVE_RUIDO_USUARIO, loadNCPreference, saveNCPreference,
  supportsNoiseSuppression, usarAudioNativoEnMovil,
} from "@/lib/noise-suppression-processor";

const paquete = vi.hoisted(() => ({ EN_IPHONE: false }));
vi.mock("@/lib/enIphone", () => paquete);

describe("voz al cambiar de aplicación", () => {
  beforeEach(() => {
    vi.stubGlobal("AudioWorkletNode", vi.fn());
    vi.stubGlobal("AudioContext", vi.fn());
    saveNCPreference(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    paquete.EN_IPHONE = false;
    localStorage.removeItem(CLAVE_RUIDO_USUARIO);
  });

  it.each([
    ["iPhone", "iPhone", 5],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", "MacIntel", 5],
    ["Android", "Linux armv8l", 5],
  ])("en %s evita el procesador de Web Audio incluso si quedó activado", (userAgent, platform, maxTouchPoints) => {
    vi.stubGlobal("navigator", { userAgent, platform, maxTouchPoints });
    expect(usarAudioNativoEnMovil()).toBe(true);
    expect(supportsNoiseSuppression()).toBe(false);
    expect(loadNCPreference()).toBe(true);
    expect(localStorage.getItem(CLAVE_RUIDO_USUARIO)).toBe("si");
  });

  it("el paquete de iPhone conserva el audio nativo con un navegador sin identificar", () => {
    paquete.EN_IPHONE = true;
    vi.stubGlobal("navigator", { userAgent: "" });
    expect(supportsNoiseSuppression()).toBe(false);
  });

  it("en el computador sigue disponible el filtro si el navegador lo admite", () => {
    vi.stubGlobal("navigator", { userAgent: "Safari", platform: "MacIntel", maxTouchPoints: 0 });
    expect(usarAudioNativoEnMovil()).toBe(false);
    expect(supportsNoiseSuppression()).toBe(true);
    vi.stubGlobal("AudioWorkletNode", undefined);
    expect(supportsNoiseSuppression()).toBe(false);
  });
});
