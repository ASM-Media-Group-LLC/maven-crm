// LA CÁMARA VUELVE SOLA TRAS UN CORTE (Alvaro, 17/12/2026).
//
// Maven volvía a meter a la persona en la sala, pero con la cámara apagada: si no
// se daba cuenta, perdía tiempo. Vuelve sola SOLO si la tenía prendida y el corte
// fue corto; nunca en pausa. Y el micrófono no se abre si estaba callado.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import { act, fireEvent, render, renderHook } from "@testing-library/react";

const salas: Array<Record<string, any>> = [];
const red = { caida: false };
const camara = { falla: false, alPedir: null as null | (() => void) };

vi.mock("livekit-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("livekit-client")>();
  class Room {
    name = ""; state = "disconnected"; manejadores: Record<string, Array<(...a: any[]) => void>> = {};
    remoteParticipants = new Map(); canPlaybackAudio = true;
    localParticipant: any;
    constructor() {
      const pubs = new Map<string, any>();
      const lp: any = {
        identity: "yo", name: "Yo", sid: "s", metadata: "{}", isSpeaking: false,
        isMicrophoneEnabled: false, isCameraEnabled: false, connectionQuality: 3,
        audioTrackPublications: new Map(), videoTrackPublications: pubs, trackPublications: pubs,
        permissions: { canPublish: true, canSubscribe: true }, on: vi.fn(), off: vi.fn(),
        getTrackPublication: (f: string) => (f === "camera" ? pubs.get("cam") : undefined),
        setMicrophoneEnabled: vi.fn(async (si: boolean) => { lp.isMicrophoneEnabled = si; }),
        setCameraEnabled: vi.fn(async (si: boolean) => {
          if (!si) { pubs.delete("cam"); lp.isCameraEnabled = false; return; }
          camara.alPedir?.();
          if (camara.falla) throw Object.assign(new Error("Could not start video source"), { name: "NotReadableError" });
          const mst = { readyState: "live", enabled: true, muted: false, getSettings: () => ({}) };
          pubs.set("cam", { source: "camera", isMuted: false, trackSid: "v", track: { stop: vi.fn(), mediaStreamTrack: mst, isMuted: false } });
          lp.isCameraEnabled = true;
        }),
        unpublishTrack: vi.fn(async () => { pubs.delete("cam"); }),
      };
      this.localParticipant = lp;
      salas.push(this as any);
    }
    on(e: string, f: any) { (this.manejadores[e] ??= []).push(f); return this; }
    once(e: string, f: any) { return this.on(e, f); }
    off() { return this; }
    emitir(e: string, ...a: any[]) { for (const f of this.manejadores[e] ?? []) f(...a); }
    connect = vi.fn(async () => {
      if (red.caida) { this.emitir("disconnected", real.DisconnectReason.CLIENT_INITIATED); throw new Error("sin red"); }
      this.state = "connected";
    });
    disconnect = vi.fn(async () => { this.state = "disconnected"; });
    startAudio = vi.fn(async () => undefined);
    switchActiveDevice = vi.fn(async () => true);
  }
  return { ...real, Room };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn(async () => ({ data: { token: "t", url: "wss://x" }, error: null })) },
    from: () => ({ insert: async () => ({ error: null }) }),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

// El vigía de verdad mide el tiempo con un reloj propio que los relojes falsos cortan.
const sueno = { ms: 0 };
vi.mock("@/lib/equipoDormido", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/equipoDormido")>()),
  vigiaDelSueno: () => ({ durmioHacePoco: () => (sueno.ms ? { ms: sueno.ms } : null), parar: () => {} }),
}));

import { DisconnectReason } from "livekit-client";
import { toast } from "sonner";
import { useLiveKit } from "@/hooks/useLiveKit";
import { camaraAlVolverDe, LA_CAMARA_VUELVE_HASTA_MS } from "@/lib/conexionSala";

const pasar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const entrar = async (mic = false, cam = false) => {
  const h = renderHook(() => useLiveKit());
  await act(async () => {
    const p = h.result.current.connect("cowork_x", "Yo", false, { initialMicOn: mic, initialCamOn: cam });
    await vi.advanceTimersByTimeAsync(3_000); await p;
  });
  return h;
};
type Llamada = Awaited<ReturnType<typeof entrar>>;
const tocarCamara = (h: Llamada) => act(async () => { const p = h.result.current.toggleCam(); await vi.advanceTimersByTimeAsync(3_000); await p; });
const cortar = () => act(() => { const s = salas[salas.length - 1]; s.state = "disconnected"; s.emitir("disconnected", DisconnectReason.SIGNAL_CLOSE); });
const ultima = () => salas[salas.length - 1].localParticipant;

beforeEach(() => {
  vi.useFakeTimers(); salas.length = 0; red.caida = false; sueno.ms = 0; camara.falla = false; camara.alPedir = null;
  sessionStorage.clear(); localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); });

describe("volver de un corte", () => {
  it("⚠️ la cámara que estaba prendida vuelve sola, aunque tarde varios intentos", async () => {
    const h = await entrar();
    await tocarCamara(h);
    red.caida = true; cortar();
    await pasar(15_000);
    red.caida = false;
    await pasar(40_000);
    expect(salas.length).toBeGreaterThan(2);
    expect(ultima().isCameraEnabled).toBe(true);
    expect(h.result.current.isCamOn).toBe(true);
    h.unmount();
  });

  it("⚠️ la que la persona apagó NO se prende, ni habiendo entrado con cámara", async () => {
    const h = await entrar(false, true);
    expect(ultima().isCameraEnabled).toBe(true);
    await tocarCamara(h);
    expect(ultima().isCameraEnabled).toBe(false);
    cortar(); await pasar(10_000);
    expect(salas).toHaveLength(2);
    expect(ultima().isCameraEnabled).toBe(false);
    h.unmount();
  });

  it("⚠️ tras un corte largo no se prende sola", async () => {
    const h = await entrar();
    await tocarCamara(h);
    red.caida = true; cortar();
    await pasar(LA_CAMARA_VUELVE_HASTA_MS + 1_000);
    red.caida = false;
    await pasar(60_000);
    expect(ultima().setCameraEnabled).toHaveBeenCalled(); // volvió a entrar
    expect(ultima().isCameraEnabled).toBe(false);
    h.unmount();
  });

  it("⚠️ si marcó una pausa durante el corte, no se prende", async () => {
    const h = await entrar();
    await tocarCamara(h);
    cortar();
    expect(h.result.current.camaraAlVolver(false)).toBe(true);
    await pasar(10_000);
    expect(salas).toHaveLength(2);
    expect(ultima().isCameraEnabled).toBe(false);
    h.unmount();
  });

  it("⚠️ si marcó la pausa justo mientras prendía, queda apagada", async () => {
    const h = await entrar();
    await tocarCamara(h);
    cortar();
    camara.alPedir = () => { h.result.current.camaraAlVolver(false); };
    await pasar(10_000);
    expect(ultima().isCameraEnabled).toBe(false);
    h.unmount();
  });

  it("si no prende a la primera, lo dice y el vigilante insiste", async () => {
    const h = await entrar();
    await tocarCamara(h);
    camara.falla = true; cortar();
    await pasar(6_000);
    expect(h.result.current.falloDeCamara).not.toBeNull();
    camara.falla = false;
    await pasar(60_000);
    expect(ultima().isCameraEnabled).toBe(true);
    h.unmount();
  });

  it("⚠️ el micrófono callado no se abre, aunque haya entrado con él abierto", async () => {
    const h = await entrar(true);
    await act(async () => { await h.result.current.toggleMic(); await vi.advanceTimersByTimeAsync(1_000); });
    expect(h.result.current.isMicOn).toBe(false);
    cortar(); await pasar(10_000);
    expect(salas).toHaveLength(2);
    expect(ultima().setMicrophoneEnabled).not.toHaveBeenCalledWith(true, undefined);
    h.unmount();
  });

  it("⚠️ con el equipo dormido no se prende nada hasta que la persona vuelve", async () => {
    const h = await entrar();
    await tocarCamara(h);
    sueno.ms = 90_000; cortar();
    await pasar(60_000);
    expect(salas).toHaveLength(1);
    sueno.ms = 0;
    act(() => { window.dispatchEvent(new Event("keydown")); });
    await pasar(5_000);
    expect(salas).toHaveLength(2);
    expect(ultima().isCameraEnabled).toBe(true);
    h.unmount();
  });

  it("salir a propósito no deja nada pendiente", async () => {
    const h = await entrar();
    await tocarCamara(h);
    cortar();
    act(() => { h.result.current.disconnect(); });
    expect(h.result.current.camaraAlVolver()).toBe(false);
    h.unmount();
  });
});

it("el tope se mide desde el corte", () => {
  const v = { camara: true, micro: false, desde: 1_000 };
  expect(camaraAlVolverDe(v, 1_000 + LA_CAMARA_VUELVE_HASTA_MS - 1)).toBe(true);
  expect(camaraAlVolverDe(v, 1_000 + LA_CAMARA_VUELVE_HASTA_MS)).toBe(false);
  expect(camaraAlVolverDe(null, 0)).toBe(false);
});

describe("llamada en el teléfono al cambiar de app", () => {
  beforeEach(() => { vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone"); });
  afterEach(() => { vi.restoreAllMocks(); });

  function mostrar(visible: boolean) {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(visible ? "visible" : "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  }

  function pistaPausada() {
    const track = {
      isUpstreamPaused: true, isMuted: false, restartTrack: vi.fn(),
      resumeUpstream: vi.fn(async () => { track.isUpstreamPaused = false; }),
      mediaStreamTrack: { readyState: "live", muted: false, enabled: true, getSettings: () => ({}) },
    };
    ultima().audioTrackPublications.set("voz", { source: "microphone", track, isMuted: false });
    return track;
  }

  it.each([true, false])("el teléfono deja la voz apagada hasta un toque, micro inicial %s", async (mic) => {
    let informar = (_d: unknown) => {};
    const sistema = { disponible: false };
    vi.stubGlobal("Capacitor", {
      isNativePlatform: () => true,
      nativePromise: async () => sistema,
      addListener: (_p: string, _n: string, cb: typeof informar) => { informar = cb; return { remove() {} }; },
    });
    const h = await entrar(mic);
    try {
      const pista = pistaPausada();
      ultima().setMicrophoneEnabled.mockClear();
      await act(async () => { informar({ interrumpida: true }); });
      expect(pista.mediaStreamTrack.enabled).toBe(false);
      expect(h.result.current.micTrasInterrupcion).toBe(true);
      expect(ultima().isMicrophoneEnabled).toBe(false);
      // Tocar antes de terminar la llamada no deja una orden pendiente.
      await act(async () => { await h.result.current.activarMicTrasInterrupcion(); });
      expect(ultima().isMicrophoneEnabled).toBe(false);
      sistema.disponible = true;
      if (mic) act(() => informar({}));
      mostrar(true); await pasar(15_000);
      expect(ultima().isMicrophoneEnabled).toBe(false);
      expect(pista.resumeUpstream).not.toHaveBeenCalled();
      expect(h.result.current.micTrasInterrupcion).toBe(true);
      await act(async () => {
        const activar = h.result.current.activarMicTrasInterrupcion();
        await vi.advanceTimersByTimeAsync(1_000);
        await activar;
      });
      expect(ultima().isMicrophoneEnabled).toBe(true);
      expect(h.result.current.micTrasInterrupcion).toBe(false);
    } finally {
      h.unmount();
      vi.unstubAllGlobals();
    }
  });

  it("no destruye el micro en segundo plano y al volver reanuda una pista viva con envío pausado", async () => {
    const h = await entrar(true);
    const sala = salas[salas.length - 1];
    const pista = pistaPausada();
    mostrar(false);
    await pasar(30_000);
    expect(pista.restartTrack).not.toHaveBeenCalled();
    expect(pista.resumeUpstream).not.toHaveBeenCalled();
    sala.startAudio.mockClear();
    ultima().setMicrophoneEnabled.mockClear();
    mostrar(true); await pasar(1_000);
    expect(sala.startAudio).toHaveBeenCalled();
    expect(pista.resumeUpstream).toHaveBeenCalledOnce();
    expect(ultima().setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(pista.restartTrack).not.toHaveBeenCalled();
    h.unmount();
  });

  it("el Hub solo toma la sesión de voz cuando el supervisor activa el micrófono", async () => {
    const sesion = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { configurable: true, value: sesion });
    const h = await entrar();
    try {
      const sala = salas[salas.length - 1];
      act(() => {
        sala.name = "cowork_hub_equipo";
        sala.emitir("connectionStateChanged", "connected");
      });
      // Una sala normal ya la había tomado al entrar. Se libera al desconectar.
      act(() => h.result.current.disconnect());
      expect(sesion.type).toBe("auto");
      await act(async () => {
        await h.result.current.connect("cowork_hub_equipo", "Yo", true, { initialMicOn: false, initialCamOn: false });
        const hub = salas[salas.length - 1];
        hub.name = "cowork_hub_equipo";
        hub.emitir("connectionStateChanged", "connected");
      });
      expect(sesion.type).toBe("auto");
      await act(async () => { await h.result.current.toggleMic(); });
      expect(sesion.type).toBe("play-and-record");
      await act(async () => { await h.result.current.toggleMic(); });
      expect(sesion.type).toBe("auto");
    } finally {
      h.unmount();
      Reflect.deleteProperty(navigator, "audioSession");
    }
  });

  it("una caída suelta el micro y el aviso viejo de reparación no toca la nueva llamada", async () => {
    const h = await entrar(true);
    const aviso = vi.spyOn(toast, "error");
    const pista = {
      mediaStreamTrack: new EventTarget(), stop: vi.fn(), off: vi.fn(), isMuted: false,
      on: vi.fn<(evento: string, fn: () => void) => void>(),
    };
    const pub = { source: "microphone", track: pista };
    ultima().audioTrackPublications.set("voz", pub);
    act(() => salas[0].emitir("localTrackPublished", pub));
    const pausa = pista.on.mock.calls.find(([evento]) => evento === "upstreamPaused")![1];
    act(() => pausa());
    const accion = aviso.mock.calls.find(([, config]) => config?.id === "mic-sin-salida")?.[1]?.action;
    expect(accion).toBeDefined();
    cortar();
    expect(pista.stop).toHaveBeenCalledOnce();
    expect(pista.off).toHaveBeenCalledWith("upstreamPaused", pausa);
    await pasar(10_000);
    const actual = pistaPausada();
    if (!accion || typeof accion !== "object" || !("onClick" in accion)) throw new Error("Falta la acción");
    const boton = render(createElement("button", { onClick: accion.onClick }, "Reparar"));
    fireEvent.click(boton.getByRole("button", { name: "Reparar" }));
    boton.unmount();
    expect(actual.restartTrack).not.toHaveBeenCalled();
    h.unmount();
  });

  it("si la persona silenció el micro, volver a la app no lo abre", async () => {
    const h = await entrar(true);
    await act(async () => { await h.result.current.toggleMic(); await vi.advanceTimersByTimeAsync(1_000); });
    expect(ultima().isMicrophoneEnabled).toBe(false);
    const pista = pistaPausada();
    ultima().setMicrophoneEnabled.mockClear();
    mostrar(false); await pasar(15_000); mostrar(true); await pasar(15_000);
    expect(ultima().setMicrophoneEnabled).not.toHaveBeenCalled();
    expect(pista.resumeUpstream).not.toHaveBeenCalled();
    expect(pista.restartTrack).not.toHaveBeenCalled();
    h.unmount();
  });
});
