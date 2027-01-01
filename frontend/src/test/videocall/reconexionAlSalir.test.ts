// Una caída no debe dejar salas ni reintentos vivos al salir o cambiar de llamada.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";

vi.mock("livekit-client", async (original) => ({
  ...await original<typeof import("livekit-client")>(),
  Room: vi.fn(),
}));
vi.mock("@/lib/noise-suppression-processor", () => ({
  NoiseSuppresionTrackProcessor: vi.fn(), supportsNoiseSuppression: () => false,
  loadNCPreference: () => false, saveNCPreference: vi.fn(),
}));
vi.mock("@/lib/fondoFino/procesador", () => ({
  ProcesadorDeFondo: vi.fn(), soportaProcesadorDeFondo: () => false,
  precalentarFondo: async () => false, fondoPrecalentado: () => false,
  topeParaPonerFondo: (ms: number) => ms,
}));
vi.mock("@/lib/equipoDormido", () => ({
  faseSegunSueno: (fase: string) => fase,
  vigiaDelSueno: () => ({ durmioHacePoco: () => null }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(() => ({ abortSignal: async () => ({ data: true, error: null }) })),
    from: vi.fn(() => ({ insert: async () => ({ error: null }) })),
    functions: { invoke: vi.fn() },
    auth: { getSession: async () => ({ data: { session: { access_token: "test-session" } } }) },
  },
  SUPABASE_URL: "https://test.invalid", SUPABASE_PUBLISHABLE_KEY: "test-public",
}));

import { ConnectionState, DisconnectReason, Room, RoomEvent } from "livekit-client";
import { useLiveKit } from "@/hooks/useLiveKit";
import { hayLlamadaActiva, olvidarLlamadasActivas } from "@/lib/llamadaActiva";

const TOKEN = { token: "test", url: "wss://test.invalid" };
const OPCIONES = { initialMicOn: false, initialCamOn: false };
function pendiente<T>() {
  let resolver!: (valor: T) => void;
  let rechazar!: (error: Error) => void;
  const promesa = new Promise<T>((ok, mal) => { resolver = ok; rechazar = mal; });
  return { promesa, resolver, rechazar };
}
function salaFalsa(nombre = "dm_prueba") {
  type Oyente = (...args: unknown[]) => void;
  const oyentes = new Map<string, Set<Oyente>>();
  const sala = {
    name: nombre, state: ConnectionState.Connected,
    connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}),
    on(evento: string, fn: Oyente) {
      if (!oyentes.has(evento)) oyentes.set(evento, new Set());
      oyentes.get(evento)!.add(fn);
      return sala;
    },
    off(evento: string, fn: Oyente) { oyentes.get(evento)?.delete(fn); return sala; },
    once(evento: string, fn: Oyente) {
      const una: Oyente = (...args) => { sala.off(evento, una); fn(...args); };
      return sala.on(evento, una);
    },
    emitir(evento: string, ...args: unknown[]) { for (const fn of [...oyentes.get(evento) ?? []]) fn(...args); },
    localParticipant: {
      identity: "persona-test", name: "Prueba", sid: "local", isSpeaking: false,
      isMicrophoneEnabled: false, isCameraEnabled: false,
      audioTrackPublications: new Map(), videoTrackPublications: new Map(), trackPublications: new Map(),
      connectionQuality: "excellent", permissions: { canPublish: true, canSubscribe: true }, metadata: "{}",
      getTrackPublication: vi.fn(), setMicrophoneEnabled: vi.fn(async () => {}),
      setCameraEnabled: vi.fn(async () => {}), publishData: vi.fn(),
    },
    remoteParticipants: new Map(), startAudio: vi.fn(async () => {}), canPlaybackAudio: true,
  };
  return sala;
}
const colarSala = (sala: ReturnType<typeof salaFalsa>) => {
  vi.mocked(Room).mockImplementationOnce(function () { return sala as unknown as Room; });
};
const avanzar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  // Ninguna sala simulada debe hacer solicitudes reales a los servidores.
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(null, { status: 204 }));
  vi.mocked(Room).mockReset().mockImplementation(function () { return salaFalsa() as unknown as Room; });
  olvidarLlamadasActivas();
  localStorage.clear(); sessionStorage.clear();
  Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
});
afterEach(() => { cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe("recuperación de llamadas sin conexiones huérfanas", () => {
  it("un token tardío no abre una sala después de desmontar la llamada", async () => {
    const token = pendiente<typeof TOKEN>();
    const proveedor = vi.fn(() => token.promesa);
    const { result, unmount } = renderHook(() => useLiveKit());
    let entrando!: Promise<void>;
    act(() => { entrando = result.current.connect("dm_prueba", "Prueba", false, { ...OPCIONES, tokenProvider: proveedor }); });
    unmount();
    await act(async () => { token.resolver(TOKEN); await entrando; });
    expect(Room).not.toHaveBeenCalled();
  });

  it.each(["cowork_d0aa2110_1", "cowork_hub_d0aa2110", "dm_prueba", "meet_prueba"])(
    "retoma %s si el navegador recupera la red pero pierde el aviso online", async (nombre) => {
      const primera = salaFalsa(nombre); const vuelta = salaFalsa(nombre);
      colarSala(primera); colarSala(vuelta);
      const proveedor = vi.fn(async () => TOKEN);
      const { result, unmount } = renderHook(() => useLiveKit());
      await act(async () => { await result.current.connect(nombre, "Prueba", false, { ...OPCIONES, tokenProvider: proveedor }); });
      Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
      act(() => primera.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE));
      await avanzar(45_000);
      expect(proveedor).toHaveBeenCalledTimes(1);
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
      await avanzar(3_000);
      expect(vuelta.connect).toHaveBeenCalledTimes(1);
      expect(result.current.isReconnecting).toBe(false);
      act(() => window.dispatchEvent(new Event("online")));
      await avanzar(30_000);
      expect(proveedor).toHaveBeenCalledTimes(2);
      expect(Room).toHaveBeenCalledTimes(2);
      unmount();
    },
  );

  it("la actualización espera a que termine una conversación en el Hub aunque el supervisor esté silenciado", async () => {
    const sala = salaFalsa("cowork_hub_abcdef12"); colarSala(sala);
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: async () => TOKEN }); });
    act(() => sala.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Connected));
    expect(hayLlamadaActiva()).toBe(false);
    act(() => sala.emitir(RoomEvent.ActiveSpeakersChanged, [{ identity: "compañero" }]));
    expect(hayLlamadaActiva()).toBe(true);
    act(() => sala.emitir(RoomEvent.ActiveSpeakersChanged, []));
    expect(hayLlamadaActiva()).toBe(false);
    unmount();
    expect(hayLlamadaActiva()).toBe(false);
  });

  it.each(["microphone", "camera"])("si el Hub transmite %s, espera para actualizar hasta salir de la llamada", async (source) => {
    const sala = salaFalsa("cowork_hub_abcdef12"); colarSala(sala);
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: async () => TOKEN }); });
    act(() => {
      sala.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Connected);
      if (source === "microphone") sala.localParticipant.isMicrophoneEnabled = true;
      else sala.localParticipant.videoTrackPublications.set("cam", { source, track: {}, isMuted: false });
      sala.emitir(RoomEvent.TrackUnmuted, { source }, { isLocal: true });
    });
    expect(hayLlamadaActiva()).toBe(true);
    unmount();
    expect(hayLlamadaActiva()).toBe(false);
  });

  it("si la persona sale mientras no hay red, la vuelta de internet no reabre la llamada", async () => {
    const sala = salaFalsa(); colarSala(sala);
    const proveedor = vi.fn(async () => TOKEN);
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: proveedor }); });
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    act(() => sala.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE));
    await avanzar(4_000);
    expect(hayLlamadaActiva()).toBe(true);
    act(() => result.current.disconnect());
    expect(hayLlamadaActiva()).toBe(false);
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    act(() => window.dispatchEvent(new Event("online")));
    await avanzar(35_000);
    expect(proveedor).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("salir durante una caída cancela el temporizador y la espera de internet", async () => {
    const sala = salaFalsa(); colarSala(sala);
    const proveedor = vi.fn(async () => TOKEN);
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: proveedor }); });
    act(() => { sala.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE); });
    unmount();
    act(() => { window.dispatchEvent(new Event("online")); });
    await avanzar(10_000);
    expect(proveedor).toHaveBeenCalledTimes(1);
    expect(Room).toHaveBeenCalledTimes(1);
  });

  it.each(["sin internet", "reconectando", "salir"])("la prueba de velocidad se cancela al %s", async (cambio) => {
    const sala = salaFalsa("cowork_abcd1234_1"); colarSala(sala);
    const abortar = vi.fn<() => void>();
    const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("bytes=0")) return new Response(null, { status: 204 });
      return new Promise<Response>((_, rechazar) => {
        init!.signal!.addEventListener("abort", () => {
          abortar();
          rechazar(new DOMException("Cancelada", "AbortError"));
        }, { once: true });
      });
    });
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: async () => TOKEN }); });
    await avanzar(15_000);
    expect(fetchFn).toHaveBeenCalledTimes(3); // calentamiento, ping y bajada en curso
    act(() => {
      if (cambio === "sin internet") window.dispatchEvent(new Event("offline"));
      else if (cambio === "reconectando") sala.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
      else unmount();
    });
    await avanzar(0);
    expect(abortar).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledTimes(3); // no empieza a subir 1 MB después de cancelar
  });

  it.each(["sin internet", "reconectando", "salir"])("detiene también los pings regionales al %s", async (cambio) => {
    const sala = salaFalsa(); colarSala(sala);
    const abortar = vi.fn<() => void>();
    const fetchFn = vi.mocked(fetch).mockImplementation(async (_, init) => new Promise<Response>((_, rechazar) => {
      init!.signal!.addEventListener("abort", () => {
        abortar();
        rechazar(new DOMException("Cancelada", "AbortError"));
      }, { once: true });
    }));
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: async () => TOKEN }); });
    await avanzar(15_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toMatch(/\/ping$/);
    act(() => {
      if (cambio === "sin internet") window.dispatchEvent(new Event("offline"));
      else if (cambio === "reconectando") sala.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
      else unmount();
    });
    await avanzar(35_000);
    expect(abortar).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("los eventos tardíos de una sala anterior no cambian la llamada actual", async () => {
    const vieja = salaFalsa(); const nueva = salaFalsa("dm_nueva"); colarSala(vieja); colarSala(nueva);
    const { result } = renderHook(() => useLiveKit());
    const opciones = { ...OPCIONES, tokenProvider: async () => TOKEN };
    await act(async () => { await result.current.connect(vieja.name, "Prueba", false, opciones); });
    await act(async () => { await result.current.connect(nueva.name, "Prueba", false, opciones); });
    act(() => { vieja.emitir(RoomEvent.Reconnecting); });
    expect(result.current.isReconnecting).toBe(false);
    act(() => { nueva.emitir(RoomEvent.Reconnecting); vieja.emitir(RoomEvent.Reconnected); });
    expect(result.current.isReconnecting).toBe(true);
  });

  it("una caída de Cowork revalida su propia reserva sin forzar un traslado", async () => {
    const { supabase } = await import("@/integrations/supabase/client");
    const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
    const primera = salaFalsa("cowork_a1234567_1");
    const segunda = salaFalsa(primera.name);
    colarSala(primera); colarSala(segunda);
    const { result, unmount } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(primera.name, "Prueba", false,
      { ...OPCIONES, tokenProvider: async () => TOKEN }); });
    act(() => primera.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE));
    await avanzar(2000);
    const pedidos = rpc.mock.calls.map((args) => args[1]);
    expect(pedidos.map(p => p.p_accion)).toEqual(["reservar", "reservar"]);
    expect(pedidos[1].p_intento).toBe(pedidos[0].p_intento);
    expect(segunda.connect).toHaveBeenCalledTimes(1);
    unmount();
    expect(rpc.mock.calls.slice(-1)[0]?.[1].p_accion).toBe("soltar");
  });

  it("una caída repetida conserva un solo reintento, sin acelerar el contador", async () => {
    const primera = salaFalsa(); const segunda = salaFalsa(); colarSala(primera); colarSala(segunda);
    const proveedor = vi.fn(async () => TOKEN);
    const { result } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(primera.name, "Prueba", false, { ...OPCIONES, tokenProvider: proveedor }); });
    act(() => {
      primera.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE);
      primera.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE);
    });
    await avanzar(2000);
    expect(proveedor).toHaveBeenCalledTimes(2);
    await avanzar(10_000);
    expect(proveedor).toHaveBeenCalledTimes(2);
    expect(segunda.connect).toHaveBeenCalledTimes(1);
  });

  it("un fallo tardío de una reentrada no reconecta la nueva llamada", async () => {
    const vieja = salaFalsa(); const nueva = salaFalsa("dm_nueva"); colarSala(vieja); colarSala(nueva);
    const tokenViejo = pendiente<typeof TOKEN>();
    const proveedorViejo = vi.fn().mockResolvedValueOnce(TOKEN).mockImplementationOnce(() => tokenViejo.promesa);
    const proveedorNuevo = vi.fn(async () => TOKEN);
    const { result } = renderHook(() => useLiveKit());
    await act(async () => { await result.current.connect(vieja.name, "Prueba", false, { ...OPCIONES, tokenProvider: proveedorViejo }); });
    act(() => { vieja.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE); });
    await avanzar(2000);
    act(() => { result.current.disconnect(); });
    await act(async () => { await result.current.connect(nueva.name, "Prueba", false, { ...OPCIONES, tokenProvider: proveedorNuevo }); });
    await act(async () => { tokenViejo.rechazar(new Error("red anterior caída")); });
    await avanzar(10_000);
    expect(proveedorNuevo).toHaveBeenCalledTimes(1);
    expect(result.current.getRoom()).toBe(nueva);
  });
});

describe("prioridad de voz", () => {
  it.each(["call-prueba", "meet_prueba", "cowork_abc01234_1", "cowork_hub_abc01234"])("reduce el video en %s tras dos lecturas malas y restablece los topes con red estable", async (nombre) => {
    const enCowork = nombre.startsWith("cowork_");
    const sala = salaFalsa(nombre);
    colarSala(sala);
    let limite = "none";
    const crearPista = (maxBitrate: number, maxFramerate: number) => {
      let encodings: RTCRtpEncodingParameters[] = [{ maxBitrate, maxFramerate, scaleResolutionDownBy: 1 }];
      const sender = {
        getParameters: () => ({ encodings: structuredClone(encodings) }),
        setParameters: vi.fn(async (params: { encodings: RTCRtpEncodingParameters[] }) => { encodings = params.encodings; }),
      };
      const track = {
        sender,
        mediaStreamTrack: { getSettings: () => ({ width: 1920, height: 1080 }) },
        getRTCStatsReport: async () => new Map([["out", { type: "outbound-rtp", qualityLimitationReason: enCowork ? "none" : limite }]]),
      };
      return { track, sender };
    };
    // En Cowork simulamos pérdida en la voz aun sin límite del codificador
    // de video. Las otras llamadas reproducen el límite de ancho de banda.
    const microfono = { getRTCStatsReport: async () => new Map([["in", {
      type: "remote-inbound-rtp", fractionLost: limite === "bandwidth" ? 0.15 : 0,
    }]]) };
    const camara = crearPista(3_000_000, 30);
    const pantalla = crearPista(1_500_000, 15);
    sala.localParticipant.getTrackPublication.mockImplementation((fuente) => {
      if (enCowork && fuente === "microphone") return { track: microfono };
      if (fuente === "camera") return { track: camara.track };
      if (fuente === "screen_share") return { track: pantalla.track };
      return undefined;
    });
    const telemetria = { corte: vi.fn(), salud: vi.fn() };
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect(sala.name, "Prueba", false, { ...OPCIONES, tokenProvider: async () => TOKEN, telemetria });
    });

    await avanzar(5_000);
    expect(camara.sender.setParameters).not.toHaveBeenCalled();
    expect(pantalla.sender.setParameters).not.toHaveBeenCalled();

    limite = "bandwidth";
    await avanzar(5_000);
    expect(camara.sender.setParameters).not.toHaveBeenCalled();
    await avanzar(5_000);
    const reducido = enCowork ? 250_000 : 350_000;
    expect(camara.sender.getParameters().encodings[0]).toMatchObject({ maxBitrate: reducido, scaleResolutionDownBy: 3 });
    expect(pantalla.sender.getParameters().encodings[0]).toMatchObject({ maxBitrate: 700_000, maxFramerate: 5 });
    expect(sala.localParticipant.setMicrophoneEnabled).toHaveBeenCalledExactlyOnceWith(false);

    limite = "none";
    await avanzar(60_000);
    expect(camara.sender.getParameters().encodings[0].maxBitrate).toBe(reducido);
    if (enCowork) expect(fetch).not.toHaveBeenCalled();
    await avanzar(5_000);
    expect(camara.sender.getParameters().encodings[0]).toMatchObject({ maxBitrate: enCowork ? 1_000_000 : 3_000_000, scaleResolutionDownBy: 1 });
    expect(pantalla.sender.getParameters().encodings[0]).toMatchObject({ maxBitrate: 1_500_000, maxFramerate: 15 });
  });
});

describe("una falla local no desmonta la sala", () => {
  it.each(["dm_prueba", "meet_prueba", "cowork_hub_d0aa2110"])(
    "si el micro falla al entrar en %s se conserva la escucha y se puede volver a activar", async (nombre) => {
      const sala = salaFalsa(nombre);
      colarSala(sala);
      sala.connect.mockImplementation(async () => sala.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Connected));
      sala.localParticipant.setMicrophoneEnabled.mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new DOMException("Micrófono no disponible", "NotAllowedError"));
      const { result } = renderHook(() => useLiveKit());
      await act(async () => result.current.connect(nombre, "Prueba", false, {
        ...OPCIONES, initialMicOn: true, tokenProvider: async () => TOKEN,
      }));
      expect(result.current.connectionState).toBe(ConnectionState.Connected);
      expect(result.current.isMicOn).toBe(false);
      expect(result.current.error).toBeFalsy();
      expect(sala.startAudio).toHaveBeenCalled();
      await act(async () => result.current.toggleMic());
      expect(sala.localParticipant.setMicrophoneEnabled.mock.calls.length).toBeGreaterThan(2);
      await avanzar(5000);
      expect(sala.connect).toHaveBeenCalledTimes(1);
      expect(sala.disconnect).not.toHaveBeenCalled();
    },
  );

  it("una petición pendiente de micrófono no bloquea la vuelta tras un corte", async () => {
    const micro = pendiente<void>();
    const vieja = salaFalsa(), nueva = salaFalsa();
    colarSala(vieja); colarSala(nueva);
    vieja.localParticipant.setMicrophoneEnabled.mockResolvedValueOnce(undefined).mockReturnValueOnce(micro.promesa);
    const { result } = renderHook(() => useLiveKit());
    let entrada!: Promise<void>;
    await act(async () => {
      entrada = result.current.connect(vieja.name, "Prueba", false, {
        ...OPCIONES, initialMicOn: true, tokenProvider: async () => TOKEN,
      });
    });
    expect(vieja.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(2);
    act(() => vieja.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE));
    await avanzar(2100);
    expect(nueva.connect).toHaveBeenCalledTimes(1);
    expect(nueva.localParticipant.setMicrophoneEnabled.mock.calls).toEqual([[false]]);
    await act(async () => { micro.resolver(); await entrada; });
    expect(vieja.localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(false);
    expect(nueva.disconnect).not.toHaveBeenCalled();
    expect(result.current.isMicOn).toBe(false);
  });

  it("un rechazo de cámara tardío no vuelve a pedirla en la sala anterior", async () => {
    const camara = pendiente<void>();
    const vieja = salaFalsa(), nueva = salaFalsa();
    colarSala(vieja); colarSala(nueva);
    nueva.connect.mockImplementation(async () => nueva.emitir(RoomEvent.ConnectionStateChanged, ConnectionState.Connected));
    vieja.localParticipant.setCameraEnabled.mockResolvedValueOnce(undefined).mockReturnValueOnce(camara.promesa);
    const { result } = renderHook(() => useLiveKit());
    let entrada!: Promise<void>;
    await act(async () => {
      entrada = result.current.connect(vieja.name, "Prueba", false, {
        ...OPCIONES, initialCamOn: true, tokenProvider: async () => TOKEN,
      });
    });
    expect(vieja.localParticipant.setCameraEnabled).toHaveBeenCalledTimes(2);
    act(() => vieja.emitir(RoomEvent.Disconnected, DisconnectReason.SIGNAL_CLOSE));
    await avanzar(2100);
    expect(nueva.connect).toHaveBeenCalledTimes(1);
    await act(async () => { camara.rechazar(new Error("No disponible")); });
    await avanzar(1500);
    await entrada;
    expect(vieja.localParticipant.setCameraEnabled.mock.calls.filter((args: unknown[]) => args[0] === true)).toHaveLength(1);
    expect(nueva.disconnect).not.toHaveBeenCalled();
    expect(result.current.connectionState).toBe(ConnectionState.Connected);
  });

  it("una salida tardía del mismo nombre no deja la llamada nueva expuesta a recargas", async () => {
    const vieja = salaFalsa(), nueva = salaFalsa();
    colarSala(vieja); colarSala(nueva);
    const { result } = renderHook(() => useLiveKit());
    const entrar = () => result.current.connect(vieja.name, "Prueba", false, {
      ...OPCIONES, tokenProvider: async () => TOKEN,
    });
    await act(async () => entrar());
    act(() => result.current.disconnect());
    await act(async () => entrar());
    act(() => vieja.emitir(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED));
    expect(hayLlamadaActiva()).toBe(true);
    act(() => result.current.disconnect());
    expect(hayLlamadaActiva()).toBe(false);
  });
});
