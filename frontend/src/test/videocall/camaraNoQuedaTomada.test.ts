// LA CÁMARA NO QUEDA TOMADA, Y UN REINTENTO QUE FALLA NO ES UNA SALIDA (16/12/2026).
//
// «Se apaga la cámara y la única solución es reiniciar la computadora». Al
// cortarse la sala desde afuera, la cámara quedaba prendida y sin dueño. Y cada
// intento fallido de volver llegaba como CLIENT_INITIATED: el reloj saltaba de
// «sin conexión» a «sin cámara» durante toda la caída.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

const salas: Array<Record<string, any>> = [];
const fallaAlConectar = { si: false };

vi.mock("livekit-client", async (importOriginal) => {
  const real = await importOriginal<typeof import("livekit-client")>();
  class Room {
    name = ""; state = "disconnected"; manejadores: Record<string, Array<(...a: any[]) => void>> = {};
    remoteParticipants = new Map(); canPlaybackAudio = true;
    pub: any; pedidos: string[] = [];
    localParticipant: any;
    constructor() {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      const sala = this;
      const pubs = new Map<string, any>();
      this.localParticipant = {
        identity: "yo", name: "Yo", sid: "s", metadata: "{}", isSpeaking: false,
        isMicrophoneEnabled: false, isCameraEnabled: false, connectionQuality: 3,
        audioTrackPublications: new Map(), videoTrackPublications: pubs, trackPublications: pubs,
        permissions: { canPublish: true, canSubscribe: true }, on: vi.fn(), off: vi.fn(),
        getTrackPublication: (f: string) => (f === "camera" ? pubs.get("cam") : undefined),
        setMicrophoneEnabled: vi.fn(async () => undefined),
        setCameraEnabled: vi.fn(async (si: boolean) => { sala.pedidos.push(si ? (pubs.has("cam") ? "desmutear" : "de cero") : "apagar"); if (si) throw Object.assign(new Error("Could not start video source"), { name: "NotReadableError" }); }),
        unpublishTrack: vi.fn(async (t: any, soltar: boolean) => { pubs.delete("cam"); if (soltar) t.stop(); }),
      };
      salas.push(this as any);
    }
    on(e: string, f: any) { (this.manejadores[e] ??= []).push(f); return this; }
    once(e: string, f: any) { return this.on(e, f); }
    off() { return this; }
    emitir(e: string, ...a: any[]) { for (const f of this.manejadores[e] ?? []) f(...a); }
    connect = vi.fn(async () => {
      if (fallaAlConectar.si) { this.emitir("disconnected", real.DisconnectReason.CLIENT_INITIATED); throw new Error("sin red"); }
      this.state = "connected";
    });
    disconnect = vi.fn(async () => { this.state = "disconnected"; });
    startAudio = vi.fn(async () => undefined);
    switchActiveDevice = vi.fn(async () => true);
    ponerCamara(stop: () => void) {
      const track = { stop, mediaStreamTrack: { readyState: "live" } };
      const pub = { source: "camera", track, isMuted: true };
      this.localParticipant.videoTrackPublications.set("cam", pub);
      this.emitir("localTrackPublished", pub);
    }
  }
  return { ...real, Room };
});
const anotados: any[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: vi.fn(async () => ({ data: { token: "t", url: "wss://x" }, error: null })) },
    from: () => ({ insert: async (f: any) => { anotados.push(f); return { error: null }; } }),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { DisconnectReason } from "livekit-client";
import { useLiveKit } from "@/hooks/useLiveKit";
import { conexionDeSala } from "@/lib/conexionSala";

const entrar = async () => {
  const h = renderHook(() => useLiveKit());
  await act(async () => { await h.result.current.connect("cowork_x", "Yo", false, { initialMicOn: false, initialCamOn: false }); });
  return h;
};

beforeEach(() => { vi.useFakeTimers(); salas.length = 0; anotados.length = 0; fallaAlConectar.si = false; sessionStorage.clear(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe("al cortarse la sala", () => {
  it.each([
    ["se cayó la red", DisconnectReason.SIGNAL_CLOSE],
    ["la tomó la app", DisconnectReason.DUPLICATE_IDENTITY],
    ["terminó la reunión", DisconnectReason.ROOM_DELETED],
  ])("⚠️ suelta la cámara: %s", async (_n, razon) => {
    const h = await entrar();
    const stop = vi.fn();
    act(() => { salas[0].ponerCamara(stop); });
    expect(stop).not.toHaveBeenCalled();
    act(() => { salas[0].emitir("disconnected", razon); });
    expect(stop).toHaveBeenCalledTimes(1);
    h.unmount();
  });
});

describe("un intento de volver que falla", () => {
  it("⚠️ sigue siendo la misma caída: el reloj no salta a «sin cámara»", async () => {
    const h = await entrar();
    fallaAlConectar.si = true;
    act(() => { salas[0].emitir("disconnected", DisconnectReason.SIGNAL_CLOSE); });
    for (let i = 0; i < 4; i++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(12_000); });
      expect(conexionDeSala(h.result.current.connectionState, h.result.current.razonDeSalida, true)).toBe("desconectada");
    }
    expect(salas.length).toBeGreaterThan(2);
    expect(anotados.filter((a) => a.fase === "salida")).toEqual([]);
    h.unmount();
  });
});

describe("la cámara sale «ocupada»", () => {
  it("⚠️ el segundo intento suelta la vieja y la pide de cero", async () => {
    const h = await entrar();
    const stop = vi.fn();
    act(() => { salas[0].ponerCamara(stop); });
    salas[0].pedidos.length = 0;
    await act(async () => { const p = h.result.current.toggleCam(); await vi.advanceTimersByTimeAsync(5_000); await p; });
    expect(salas[0].pedidos.slice(0, 3)).toEqual(["desmutear", "apagar", "de cero"]);
    expect(stop).toHaveBeenCalled();
    h.unmount();
  });
});
