import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock livekit-client
vi.mock("livekit-client", () => ({
  // El hook lo usa como VALOR (disconnect() deja la razón CLIENT_INITIATED).
  DisconnectReason: {
    UNKNOWN_REASON: 0, CLIENT_INITIATED: 1, DUPLICATE_IDENTITY: 2, SERVER_SHUTDOWN: 3, PARTICIPANT_REMOVED: 4,
    ROOM_DELETED: 5, STATE_MISMATCH: 6, JOIN_FAILURE: 7, MIGRATION: 8, SIGNAL_CLOSE: 9, ROOM_CLOSED: 10,
    USER_UNAVAILABLE: 11, USER_REJECTED: 12, SIP_TRUNK_FAILURE: 13, CONNECTION_TIMEOUT: 14, MEDIA_FAILURE: 15,
  },
  Room: vi.fn().mockImplementation(() => ({
    connect: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
    on: vi.fn().mockReturnThis(),
    localParticipant: {
      identity: "user-1",
      name: "Test User",
      sid: "sid-local",
      isSpeaking: false,
      isMicrophoneEnabled: true,
      isCameraEnabled: true,
      audioTrackPublications: new Map(),
      videoTrackPublications: new Map(),
      connectionQuality: 3,
      setMicrophoneEnabled: vi.fn().mockResolvedValue(undefined),
      setCameraEnabled: vi.fn().mockResolvedValue(undefined),
      setScreenShareEnabled: vi.fn().mockResolvedValue(undefined),
      publishData: vi.fn(),
      permissions: { canPublish: true, canSubscribe: true },
      metadata: '{"isAdmin":false}',
    },
    remoteParticipants: new Map(),
    startAudio: vi.fn().mockResolvedValue(undefined),
    canPlaybackAudio: true,
  })),
  RoomEvent: {
    ConnectionStateChanged: "connectionStateChanged",
    ParticipantConnected: "participantConnected",
    ParticipantDisconnected: "participantDisconnected",
    TrackSubscribed: "trackSubscribed",
    TrackUnsubscribed: "trackUnsubscribed",
    TrackPublished: "trackPublished",
    TrackMuted: "trackMuted",
    TrackUnmuted: "trackUnmuted",
    LocalTrackPublished: "localTrackPublished",
    LocalTrackUnpublished: "localTrackUnpublished",
    ActiveSpeakersChanged: "activeSpeakersChanged",
    DataReceived: "dataReceived",
    Disconnected: "disconnected",
    AudioPlaybackStatusChanged: "audioPlaybackStatusChanged",
    ConnectionQualityChanged: "connectionQualityChanged",
    Reconnecting: "reconnecting",
    Reconnected: "reconnected",
  },
  Track: { Source: { Camera: "camera", Microphone: "microphone", ScreenShare: "screen_share" } },
  ConnectionState: { Disconnected: "disconnected", Connecting: "connecting", Connected: "connected" },
  VideoPresets: { h1080: { resolution: { width: 1920, height: 1080 } }, h720: { resolution: { width: 1280, height: 720 } }, h180: {}, h360: {} },
  // useLiveKit lo lee al importar, para el perfil de la pantalla compartida.
  ScreenSharePresets: { h360fps3: { width: 640, height: 360, encoding: { maxBitrate: 200000, maxFramerate: 3 } } },
  ConnectionQuality: { Excellent: 3, Good: 2, Poor: 1, Lost: 0, Unknown: -1 },
  createLocalTracks: vi.fn().mockResolvedValue([]),
  LocalAudioTrack: vi.fn(),
  LocalVideoTrack: vi.fn(),
}));

vi.mock("@/lib/fondoFino/procesador", () => ({
  ProcesadorDeFondo: vi.fn().mockReturnValue({
    switchTo: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
  }),
  soportaProcesadorDeFondo: vi.fn().mockReturnValue(true),
  precalentarFondo: vi.fn(async () => true),
  fondoPrecalentado: vi.fn(() => true),
  topeParaPonerFondo: vi.fn((ms: number) => ms),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(),
    functions: {
      invoke: vi.fn().mockResolvedValue({
        data: { token: "mock-token", url: "wss://mock.livekit.cloud" },
        error: null,
      }),
    },
  },
}));

vi.mock("@/pages/messenger/videocall/BackgroundSelector", () => ({
  BACKGROUND_TEMPLATES: [
    { id: "tpl-office", label: "Oficina", src: "/backgrounds/bg-office.jpg" },
  ],
}));

import { useLiveKit, LKParticipant, LKChatMessage, ConnectionQualityLevel } from "@/hooks/useLiveKit";
import { renderHook, act } from "@testing-library/react";

describe("useLiveKit hook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("initializes with correct default state", () => {
    const { result } = renderHook(() => useLiveKit());

    expect(result.current.connectionState).toBe("disconnected");
    expect(result.current.participants).toEqual([]);
    expect(result.current.chatMessages).toEqual([]);
    expect(result.current.isMicOn).toBe(true);
    expect(result.current.isCamOn).toBe(true);
    expect(result.current.isScreenSharing).toBe(false);
    expect(result.current.isHandRaised).toBe(false);
    expect(result.current.activeSpeaker).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isReconnecting).toBe(false);
  });

  it("exports all required functions", () => {
    const { result } = renderHook(() => useLiveKit());

    expect(typeof result.current.connect).toBe("function");
    expect(typeof result.current.disconnect).toBe("function");
    expect(typeof result.current.toggleMic).toBe("function");
    expect(typeof result.current.toggleCam).toBe("function");
    expect(typeof result.current.toggleScreenShare).toBe("function");
    expect(typeof result.current.toggleHand).toBe("function");
    expect(typeof result.current.sendReaction).toBe("function");
    expect(typeof result.current.sendChatMessage).toBe("function");
    expect(typeof result.current.muteParticipant).toBe("function");
    expect(typeof result.current.removeParticipant).toBe("function");
    expect(typeof result.current.getRoom).toBe("function");
    expect(typeof result.current.setBackgroundEffect).toBe("function");
  });

  it("getRoom returns null when disconnected", () => {
    const { result } = renderHook(() => useLiveKit());
    expect(result.current.getRoom()).toBeNull();
  });

  it("disconnect resets all state", () => {
    const { result } = renderHook(() => useLiveKit());

    act(() => {
      result.current.disconnect();
    });

    expect(result.current.participants).toEqual([]);
    expect(result.current.chatMessages).toEqual([]);
    expect(result.current.isScreenSharing).toBe(false);
    expect(result.current.isHandRaised).toBe(false);
    expect(result.current.isReconnecting).toBe(false);
    expect(result.current.activeSpeaker).toBeNull();
    expect(result.current.connectionState).toBe("disconnected");
    // Salir a propósito queda registrado como tal: no se lee como una caída.
    expect(result.current.razonDeSalida).toBe(1);
  });
});

describe("LKParticipant type", () => {
  it("has correct shape", () => {
    const participant: LKParticipant = {
      sid: "sid-1",
      identity: "user-1",
      name: "Test User",
      isSpeaking: false,
      isMuted: false,
      isCameraOff: false,
      isScreenSharing: false,
      isLocal: true,
      handRaised: false,
      reactions: [],
      connectionQuality: "excellent",
      hasVideoTrack: false,
    };

    expect(participant.sid).toBe("sid-1");
    expect(participant.reactions).toEqual([]);
  });
});

describe("ConnectionQualityLevel type", () => {
  it("covers all expected levels", () => {
    const levels: ConnectionQualityLevel[] = ["excellent", "good", "poor", "lost", "unknown"];
    expect(levels).toHaveLength(5);
  });
});

describe("LKChatMessage type", () => {
  it("has correct shape", () => {
    const msg: LKChatMessage = {
      id: "msg-1",
      sender: "user-1",
      senderName: "Test",
      content: "Hello",
      timestamp: Date.now(),
    };
    expect(msg.content).toBe("Hello");
  });
});

describe("⚠️ isMicOn se entera cuando OTRO silencia el micrófono", () => {
  it("un TrackMuted del micrófono propio baja isMicOn (y el Unmuted lo sube)", async () => {
    const { Room } = await import("livekit-client");
    const oyentes: Record<string, Array<(...a: unknown[]) => void>> = {};
    const lp: Record<string, unknown> = {
      identity: "user-1", name: "Test User", sid: "sid-local", isSpeaking: false,
      isMicrophoneEnabled: true, isCameraEnabled: false,
      audioTrackPublications: new Map(), videoTrackPublications: new Map(), trackPublications: new Map(),
      connectionQuality: 3, permissions: { canPublish: true, canSubscribe: true }, metadata: "{}",
      setMicrophoneEnabled: vi.fn().mockResolvedValue(undefined),
      setCameraEnabled: vi.fn().mockResolvedValue(undefined),
      setScreenShareEnabled: vi.fn().mockResolvedValue(undefined),
      publishData: vi.fn(),
      getTrackPublication: vi.fn().mockReturnValue(undefined),
    };
    const sala = {
      connect: vi.fn().mockResolvedValue(undefined), disconnect: vi.fn(),
      on: vi.fn((ev: string, cb: (...a: unknown[]) => void) => { (oyentes[ev] ??= []).push(cb); return sala; }),
      once: vi.fn().mockReturnThis(), off: vi.fn().mockReturnThis(),
      localParticipant: lp, remoteParticipants: new Map(), startAudio: vi.fn().mockResolvedValue(undefined),
      canPlaybackAudio: true, name: "sala-1",
    };
    // `function` y no flecha: connect() hace `new Room(...)`.
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect("sala-1", "Test User", false, { initialMicOn: true, initialCamOn: false }).catch(() => {});
    });
    expect(oyentes["trackMuted"]?.length ?? 0).toBeGreaterThan(0); // que PUEDA fallar
    // La supervisora lo silencia desde el tablero.
    lp.isMicrophoneEnabled = false;
    await act(async () => { for (const cb of oyentes["trackMuted"]) cb({ source: "microphone" }, { isLocal: true }); });
    expect(result.current.isMicOn).toBe(false);
    lp.isMicrophoneEnabled = true;
    await act(async () => { for (const cb of oyentes["trackUnmuted"] ?? []) cb({ source: "microphone" }, { isLocal: true }); });
    expect(result.current.isMicOn).toBe(true);
  });
});

// LA APP MANDA, EL NAVEGADOR SE APARTA SOLO (Alvaro, 17/11/2026). La pestaña a la
// que la app (u otra pestaña) le quitó la sala por identidad duplicada no vuelve
// sola: ni con la re-entrada, ni con una recarga (el connect automático de la
// vista que se vuelve a montar). Solo con `tomarLaSala` (el botón).
describe("⚠️ la sala que se soltó a otro lado no se retoma sola", () => {
  const salaFalsa = (nombre: string) => {
    const oyentes: Record<string, Array<(...a: unknown[]) => void>> = {};
    const lp: Record<string, unknown> = {
      identity: "user-1", name: "Test User", sid: "sid-local", isSpeaking: false,
      isMicrophoneEnabled: false, isCameraEnabled: false,
      audioTrackPublications: new Map(), videoTrackPublications: new Map(), trackPublications: new Map(),
      connectionQuality: 3, permissions: { canPublish: true, canSubscribe: true }, metadata: "{}",
      setMicrophoneEnabled: vi.fn().mockResolvedValue(undefined),
      setCameraEnabled: vi.fn().mockResolvedValue(undefined),
      setScreenShareEnabled: vi.fn().mockResolvedValue(undefined),
      publishData: vi.fn(),
      getTrackPublication: vi.fn().mockReturnValue(undefined),
    };
    const sala = {
      connect: vi.fn().mockResolvedValue(undefined), disconnect: vi.fn(),
      on: vi.fn((ev: string, cb: (...a: unknown[]) => void) => { (oyentes[ev] ??= []).push(cb); return sala; }),
      once: vi.fn().mockReturnThis(), off: vi.fn().mockReturnThis(),
      localParticipant: lp, remoteParticipants: new Map(), startAudio: vi.fn().mockResolvedValue(undefined),
      canPlaybackAudio: true, name: nombre,
    };
    return { sala, oyentes };
  };

  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("Cowork espera antes de conectar en el segundo equipo y solo se traslada al pulsar Usar aquí", async () => {
    const { Room } = await import("livekit-client");
    const { supabase } = await import("@/integrations/supabase/client");
    const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
    const llamadas: string[] = [];
    rpc.mockImplementation((_nombre: string, args: { p_accion: string }) => ({
      abortSignal: async () => {
        llamadas.push(args.p_accion);
        return { data: args.p_accion !== "reservar", error: null };
      },
    }));
    const nombre = "cowork_hub_abcd1234";
    const opciones = { tokenProvider: async () => ({ token: "simulado", url: "wss://mock.livekit.cloud" }),
      initialMicOn: false, initialCamOn: false };
    const { result, unmount } = renderHook(() => useLiveKit());
    const antes = vi.mocked(Room).mock.calls.length;
    await act(async () => { await result.current.connect(nombre, "Prueba", false, opciones); });
    expect(vi.mocked(Room).mock.calls).toHaveLength(antes);
    expect(result.current.quienTieneLaSala).toBe("enUso");
    expect(result.current.otraPestanaTomoLaSesion).toBe(true);
    expect(result.current.isReconnecting).toBe(false);
    expect(llamadas).toEqual(["reservar"]);
    const { sala } = salaFalsa(nombre);
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return sala; });
    await act(async () => { await result.current.connect(nombre, "Prueba", false, { ...opciones, tomarLaSala: true }); });
    expect(sala.connect).toHaveBeenCalledTimes(1);
    expect(result.current.otraPestanaTomoLaSesion).toBe(false);
    unmount();
    expect(llamadas).toEqual(["reservar", "trasladar", "soltar"]);
    rpc.mockReset();
  });

  it("la tomó la app: queda «app», se anota, y el connect automático (recarga) no entra", async () => {
    const { Room } = await import("livekit-client");
    const RoomMock = Room as unknown as ReturnType<typeof vi.fn>;
    const { sala, oyentes } = salaFalsa("cowork_sala_1");
    RoomMock.mockImplementationOnce(function () { return sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect("cowork_sala_1", "Test User", false, { initialMicOn: false, initialCamOn: false }).catch(() => {});
    });
    expect(oyentes["disconnected"]?.length ?? 0).toBeGreaterThan(0); // que PUEDA fallar

    // LiveKit nos saca: entró la misma identidad desde otro lado (la app).
    await act(async () => { for (const cb of oyentes["disconnected"]) cb(2 /* DUPLICATE_IDENTITY */); });
    expect(result.current.otraPestanaTomoLaSesion).toBe(true);
    expect(result.current.quienTieneLaSala).toBe("app");
    expect(result.current.isReconnecting).toBe(false);
    expect(sessionStorage.getItem("sala-soltada:cowork_sala_1")).toContain("\"app\"");

    // La vista se vuelve a montar (F5, recarga por versión nueva): no entra.
    const salasAntes = RoomMock.mock.calls.length;
    await act(async () => {
      await result.current.connect("cowork_sala_1", "Test User", false, {}).catch(() => {});
    });
    expect(RoomMock.mock.calls.length).toBe(salasAntes);
    expect(result.current.otraPestanaTomoLaSesion).toBe(true);
    expect(result.current.quienTieneLaSala).toBe("app");
    expect(result.current.razonDeSalida).toBe(2);
    expect(result.current.connectionState).toBe("disconnected");

    // «Usar esta pestaña»: entra, y la marca se borra.
    const otra = salaFalsa("cowork_sala_1");
    RoomMock.mockImplementationOnce(function () { return otra.sala; });
    await act(async () => {
      await result.current.connect("cowork_sala_1", "Test User", false, { tomarLaSala: true }).catch(() => {});
    });
    expect(RoomMock.mock.calls.length).toBe(salasAntes + 1);
    expect(result.current.otraPestanaTomoLaSesion).toBe(false);
    expect(sessionStorage.getItem("sala-soltada:cowork_sala_1")).toBeNull();
  });

  it("la tomó otra pestaña de este navegador: queda «pestana» (el cartel de siempre)", async () => {
    const { Room } = await import("livekit-client");
    const { sala, oyentes } = salaFalsa("cowork_hub_1");
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect("cowork_hub_1", "Test User", false, { initialMicOn: false, initialCamOn: false }).catch(() => {});
    });
    // La otra pestaña anotó que estaba entrando a la misma sala.
    localStorage.setItem("maven.sala-entrando", JSON.stringify({ sala: "cowork_hub_1", pestana: "otra-pestana", t: Date.now() }));
    await act(async () => { for (const cb of oyentes["disconnected"] ?? []) cb(2); });
    expect(result.current.quienTieneLaSala).toBe("pestana");
  });

  it("una caída de red NO deja la marca (esa sí vuelve sola)", async () => {
    const { Room } = await import("livekit-client");
    const { sala, oyentes } = salaFalsa("cowork_sala_2");
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect("cowork_sala_2", "Test User", false, { initialMicOn: false, initialCamOn: false }).catch(() => {});
    });
    await act(async () => { for (const cb of oyentes["disconnected"] ?? []) cb(9 /* SIGNAL_CLOSE */); });
    expect(result.current.otraPestanaTomoLaSesion).toBe(false);
    expect(result.current.quienTieneLaSala).toBeNull();
    expect(sessionStorage.getItem("sala-soltada:cowork_sala_2")).toBeNull();
    act(() => { result.current.disconnect(); }); // apaga la re-entrada que quedó esperando
  });
});

// BOTÓN AL INSTANTE (Alvaro, 28/11/2026): quien entra callado deja el micrófono
// publicado y SILENCIADO desde la entrada; el botón cambia al tocar; y tras un
// minuto callado ya no se re-pide el micrófono fuera de Cowork.
describe("⚠️ el micrófono callado de la entrada y el botón al instante", () => {
  const armar = (nombre: string) => {
    const orden: string[] = [];
    const pubs = new Map<string, Record<string, unknown>>();
    const pista: Record<string, unknown> = {
      kind: "audio", isMuted: false,
      _mediaStreamTrack: { readyState: "live", muted: false },
      mute: vi.fn(async () => { orden.push("mute"); pista.isMuted = true; }),
      stop: vi.fn(),
      restartTrack: vi.fn().mockResolvedValue(undefined),
      on: vi.fn(),
      getProcessor: vi.fn(() => undefined),
    };
    let soltarPrender: (() => void) | null = null;
    const lp: Record<string, unknown> = {
      identity: "user-1", name: "Test User", sid: "sid-local", isSpeaking: false,
      isMicrophoneEnabled: false, isCameraEnabled: false,
      audioTrackPublications: pubs, videoTrackPublications: new Map(), trackPublications: new Map(),
      connectionQuality: 3, permissions: { canPublish: true, canSubscribe: true }, metadata: "{}",
      createTracks: vi.fn(async () => { orden.push("createTracks"); return [pista]; }),
      publishTrack: vi.fn(async (t: Record<string, unknown>) => {
        orden.push(`publish:${t.isMuted ? "callado" : "AL AIRE"}`);
        pubs.set("mic", { source: "microphone", track: t, isMuted: t.isMuted });
      }),
      setMicrophoneEnabled: vi.fn((prender: boolean) => {
        orden.push(`setMic:${prender}`);
        if (!prender) { lp.isMicrophoneEnabled = false; return Promise.resolve(); }
        // Prender queda en espera hasta que la prueba lo suelte.
        return new Promise<void>((r) => { soltarPrender = () => { lp.isMicrophoneEnabled = true; r(); }; });
      }),
      setCameraEnabled: vi.fn().mockResolvedValue(undefined),
      setScreenShareEnabled: vi.fn().mockResolvedValue(undefined),
      publishData: vi.fn(),
      getTrackPublication: vi.fn(() => pubs.get("mic")),
    };
    const sala = {
      connect: vi.fn().mockResolvedValue(undefined), disconnect: vi.fn(),
      on: vi.fn().mockReturnThis(), once: vi.fn().mockReturnThis(), off: vi.fn().mockReturnThis(),
      localParticipant: lp, remoteParticipants: new Map(), startAudio: vi.fn().mockResolvedValue(undefined),
      canPlaybackAudio: true, name: nombre, state: "connected",
    };
    // El primer setMicrophoneEnabled(false) de la entrada no espera.
    return { sala, lp, pista, orden, soltar: () => soltarPrender?.() };
  };

  beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });

  const entrar = async (nombre: string) => {
    const { Room } = await import("livekit-client");
    const a = armar(nombre);
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return a.sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect(nombre, "Test User", false, { initialMicOn: false, initialCamOn: false }).catch(() => {});
    });
    return { ...a, result };
  };

  it("entra callado: pide el micrófono, lo SILENCIA y recién ahí lo publica (nunca al aire)", async () => {
    const { orden, result } = await entrar("meet_abc");
    expect(orden.slice(orden.indexOf("createTracks"))).toEqual(["createTracks", "mute", "publish:callado"]);
    expect(orden).not.toContain("setMic:true");
    expect(result.current.isMicOn).toBe(false);
  });

  it("el botón cambia al tocar, antes de que LiveKit termine; al terminar queda prendido", async () => {
    const { result, soltar } = await entrar("meet_abc");
    let fin: Promise<void> = Promise.resolve();
    await act(async () => { fin = result.current.toggleMic(); await Promise.resolve(); });
    expect(result.current.isMicOn).toBe(true);
    expect(result.current.micEnCamino).toBe(true);
    await act(async () => { soltar(); await fin; });
    expect(result.current.isMicOn).toBe(true);
    expect(result.current.micEnCamino).toBe(false);
  });

  it("fuera de Cowork, tras más de un minuto callado, NO re-pide el micrófono", async () => {
    const { result, pista, soltar } = await entrar("meet_abc");
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 5 * 60_000);
    let fin: Promise<void> = Promise.resolve();
    await act(async () => { fin = result.current.toggleMic(); await Promise.resolve(); await Promise.resolve(); });
    await act(async () => { soltar(); await fin; });
    expect(pista.restartTrack).not.toHaveBeenCalled();
    reloj.mockRestore();
  });

  it("en Cowork, tras la pausa larga, SÍ lo re-pide (la cura de la pausa sigue)", async () => {
    const { result, pista, soltar } = await entrar("cowork_sala_9");
    const ahora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockReturnValue(ahora + 5 * 60_000);
    let fin: Promise<void> = Promise.resolve();
    await act(async () => { fin = result.current.toggleMic(); for (let i = 0; i < 5; i++) await Promise.resolve(); });
    await act(async () => { soltar(); await fin; });
    expect(pista.restartTrack).toHaveBeenCalledTimes(1);
    reloj.mockRestore();
  });

  it("sin permiso de micrófono al entrar: entra igual, callado, como antes", async () => {
    const { Room } = await import("livekit-client");
    const a = armar("meet_sin_permiso");
    (a.lp.createTracks as ReturnType<typeof vi.fn>).mockRejectedValueOnce(Object.assign(new Error("denegado"), { name: "NotAllowedError" }));
    (Room as unknown as ReturnType<typeof vi.fn>).mockImplementationOnce(function () { return a.sala; });
    const { result } = renderHook(() => useLiveKit());
    await act(async () => {
      await result.current.connect("meet_sin_permiso", "Test User", false, { initialMicOn: false, initialCamOn: false });
    });
    expect(a.lp.publishTrack).not.toHaveBeenCalled();
    expect(result.current.isMicOn).toBe(false);
    expect(result.current.error).toBeNull();
  });
});
