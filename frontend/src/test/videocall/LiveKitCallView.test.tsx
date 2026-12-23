import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, within } from "@testing-library/react";
import { ConnectionState, DisconnectReason, RoomEvent } from "livekit-client";

// Default mock state
const makeParticipant = (overrides: Record<string, any> = {}) => ({
  sid: "local-sid",
  identity: "user-1",
  name: "Test User",
  isSpeaking: false,
  isMuted: false,
  isCameraOff: true,
  isScreenSharing: false,
  isLocal: true,
  handRaised: false,
  reactions: [] as string[],
  connectionQuality: "excellent" as string,
  hasVideoTrack: false,
  ...overrides,
});

// ── La sala falsa de LiveKit ──────────────────────────────────────────────
//
// La vista no solo dibuja la lista de participantes que le da el hook: pide la
// Room de verdad con `lk.getRoom()` y se le cuelga de los eventos. Hoy la usan
// el silencio del audio entrante (`incomingAudioMuted`: setVolume por
// participante remoto + re-aplicar en ParticipantConnected/TrackSubscribed),
// la red de seguridad de audio (RoomAudioSink) y el punto rojo de grabación
// (RecordingControl, que escucha RecordingStatusChanged).
//
// Por eso el doble tiene que parecerse a una Room: `remoteParticipants` es un
// Map (no un array ni undefined) y `on`/`off` son funciones que devuelven la
// propia sala, como en la librería. Cuando esto era un objeto pelado con solo
// `localParticipant`, los efectos reventaban y se caía el render ENTERO — las
// 11 pruebas del archivo, aunque ninguna hablara de audio.
const crearParticipanteRemoto = (identity: string) => ({
  sid: `sid-${identity}`,
  identity,
  name: identity,
  isLocal: false,
  setVolume: vi.fn(),
  audioTrackPublications: new Map(),
  videoTrackPublications: new Map(),
  trackPublications: new Map(),
});

type SalaFalsa = ReturnType<typeof crearSalaFalsa>;

function crearSalaFalsa(remotos: Array<ReturnType<typeof crearParticipanteRemoto>> = []) {
  const sala = {
    localParticipant: {
      sid: "local-sid",
      identity: "user-1",
      name: "Test User",
      // La vista lo consulta en un tic de 1s (¿comparte pantalla?, ¿qué pista
      // de cámara hay?). Sin publicaciones: nadie comparte nada.
      getTrackPublication: vi.fn().mockReturnValue(undefined),
      audioTrackPublications: new Map(),
      videoTrackPublications: new Map(),
    },
    // Map, igual que en livekit-client (identity -> RemoteParticipant).
    remoteParticipants: new Map(remotos.map((p) => [p.identity, p])),
    activeSpeakers: [] as Array<{ isLocal: boolean }>,
    isRecording: false,
    canPlaybackAudio: true,
    startAudio: vi.fn().mockResolvedValue(undefined),
    // `on`/`off` devuelven la sala, como los de la librería, y además guardan
    // los oyentes para poder dispararlos a mano en las pruebas.
    oyentes: new Map<string, Set<(...args: unknown[]) => void>>(),
    on: vi.fn((evento: string, fn: (...args: unknown[]) => void) => {
      if (!sala.oyentes.has(evento)) sala.oyentes.set(evento, new Set());
      sala.oyentes.get(evento)!.add(fn);
      return sala;
    }),
    off: vi.fn((evento: string, fn: (...args: unknown[]) => void) => {
      sala.oyentes.get(evento)?.delete(fn);
      return sala;
    }),
    emitir: (evento: string, ...args: unknown[]) => {
      sala.oyentes.get(evento)?.forEach((fn) => fn(...args));
    },
  };
  return sala;
}

let salaFalsa: SalaFalsa = crearSalaFalsa();

const defaultLkState = {
  connectionState: ConnectionState.Connected,
  participants: [makeParticipant()],
  activeSpeaker: null as string | null,
  isMicOn: true,
  isCamOn: true,
  isScreenSharing: false,
  isHandRaised: false,
  chatMessages: [],
  error: null,
  isReconnecting: false,
  connect: vi.fn(),
  disconnect: vi.fn(),
  toggleMic: vi.fn(),
  micTrasInterrupcion: false,
  activarMicTrasInterrupcion: vi.fn(async () => {}),
  micEnCamino: false,
  toggleCam: vi.fn(),
  toggleScreenShare: vi.fn(),
  setExigirPantallaCompleta: vi.fn(),
  toggleHand: vi.fn(),
  sendChatMessage: vi.fn(),
  sendReaction: vi.fn(),
  muteParticipant: vi.fn(),
  removeParticipant: vi.fn(),
  setBackgroundEffect: vi.fn(),
  // Siempre la sala vigente: cada prueba estrena una en el beforeEach.
  getRoom: vi.fn(() => salaFalsa),
};

let lkState = { ...defaultLkState };

vi.mock("@/hooks/useLanguage", (original) =>
  import("@/test/messenger/espanolEnTests").then((m) => m.idiomaEnEspanol(original)));

vi.mock("@/hooks/useLiveKit", () => ({
  useLiveKit: () => lkState,
}));

vi.mock("livekit-client", async () => {
  const actual = await vi.importActual("livekit-client");
  return {
    ...actual,
    ConnectionState: {
      Connecting: "connecting",
      Connected: "connected",
      Disconnected: "disconnected",
      Reconnecting: "reconnecting",
      SignalReconnecting: "signalReconnecting",
    },
    // ScreenShareAudio existe de verdad y la vista la usa para silenciar el
    // sonido de una pantalla compartida: sin ella el segundo setVolume se
    // hacía con `undefined` y no se podía distinguir de ningún otro.
    Track: { Source: { Camera: "camera", ScreenShare: "screen_share", Microphone: "microphone", ScreenShareAudio: "screen_share_audio" } },
    Room: vi.fn(),
  };
});

vi.mock("@/pages/messenger/videocall/ParticipantTile", () => ({
  default: ({ participant }: any) => (
    <div data-testid={`participant-${participant.identity}`}>
      {participant.isLocal ? "Tú" : participant.name}
    </div>
  ),
}));

vi.mock("sonner", () => ({ toast: { info: vi.fn(), success: vi.fn() } }));

import LiveKitCallView from "@/pages/messenger/videocall/LiveKitCallView";
import { useMiniaturaLlamada } from "@/pages/messenger/videocall/BarraMiniaturaLlamada";
import { pedirApagarPorPausa, pedirReanudarTrasPausa, olvidarOrdenesDePausa } from "@/lib/ordenesDePausa";

describe("LiveKitCallView", () => {
  const defaultProps = {
    roomName: "test-room",
    displayName: "Test User",
    callDisplayName: "My Call",
    isAdmin: false,
    onLeave: vi.fn(),
    initialMicOn: true,
    initialCamOn: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // La marca "ya estuvo conectada" vive en sessionStorage y pasaría de una
    // prueba a la otra; la orden de pausa vive a nivel de módulo.
    sessionStorage.clear();
    olvidarOrdenesDePausa();
    salaFalsa = crearSalaFalsa();
    lkState = { ...defaultLkState, connect: vi.fn(), disconnect: vi.fn() };
  });

  it("shows loading spinner when connecting", () => {
    lkState = { ...defaultLkState, connectionState: "connecting" as any };
    const { container } = render(<LiveKitCallView {...defaultProps} />);
    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
    expect(screen.getByText("Conectando a la sala...")).toBeInTheDocument();
  });

  it("shows error state with message and back button", () => {
    lkState = { ...defaultLkState, error: "Connection failed" };
    render(<LiveKitCallView {...defaultProps} />);
    expect(screen.getByText("Error de conexión")).toBeInTheDocument();
    expect(screen.getByText("Connection failed")).toBeInTheDocument();
    expect(screen.getByText("Volver")).toBeInTheDocument();
  });

  it("renders call top bar (room name hidden by design)", () => {
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    // Room name is hidden; just verify top bar renders with timer
    expect(screen.getByText("00:00")).toBeInTheDocument();
  });

  // El botón de colgar dejó de decir "Salir": desde el rediseño estilo Google
  // Chat (806f7bea) es una pastilla roja SOLO con el ícono, y el texto vive en
  // el tooltip ("Colgar"). Solo muestra palabras cuando quien monta la vista
  // pasa `leaveLabel` (Cowork: "Regresar a la sala"). Por eso se busca por
  // título y no por texto — y de paso se comprueba que el botón haga algo.
  it("renders call controls with leave button", () => {
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    const colgar = screen.getByRole("button", { name: "Salir" });
    expect(colgar).toBeInTheDocument();
    fireEvent.click(colgar);
    expect(lkState.disconnect).toHaveBeenCalled();
    expect(defaultProps.onLeave).toHaveBeenCalled();
  });

  it("shows waiting message when alone", () => {
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    expect(screen.getByText("Esperando a que otros participantes se unan...")).toBeInTheDocument();
  });

  it("does NOT show waiting message with multiple participants", () => {
    lkState = {
      ...defaultLkState,
      participants: [
        makeParticipant(),
        makeParticipant({ sid: "remote-sid", identity: "user-2", name: "Remote User", isLocal: false, connectionQuality: "good" }),
      ],
    };
    render(<LiveKitCallView {...defaultProps} />);
    expect(screen.queryByText("Esperando a que otros participantes se unan...")).not.toBeInTheDocument();
  });

  it("shows the reconnecting signal dot in the top bar (no banner over the video)", () => {
    lkState = { ...defaultLkState, isReconnecting: true };
    const { container } = render(<LiveKitCallView {...defaultProps} />);
    expect(container.querySelector("[data-senal-debil]")).not.toBeNull();
    expect(screen.queryByText("Reconectando...")).not.toBeInTheDocument();
  });

  it("does NOT show reconnecting banner when connected normally", () => {
    lkState = { ...defaultLkState, isReconnecting: false };
    render(<LiveKitCallView {...defaultProps} />);
    expect(screen.queryByText("Reconectando...")).not.toBeInTheDocument();
  });

  it("renders participant tiles", () => {
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    // Local participant should show "Tú" label
    expect(screen.getByText("Tú")).toBeInTheDocument();
  });

  it("recupera el audio bloqueado en miniatura y conserva el mismo reproductor al ampliar", async () => {
    const remoto = crearParticipanteRemoto("externo");
    const pista = { sid: "mic-externo", source: "microphone", attach: vi.fn(), detach: vi.fn() };
    remoto.audioTrackPublications.set(pista.sid, { track: pista });
    salaFalsa = crearSalaFalsa([remoto]);
    salaFalsa.canPlaybackAudio = false;
    const reproducir = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    lkState.participants = [
      makeParticipant(),
      makeParticipant({ identity: remoto.identity, sid: remoto.sid, isLocal: false, name: "Invitado" }),
    ];

    try {
      const { rerender } = render(<LiveKitCallView {...defaultProps} estadoMiniatura={{ miniatura: true, anclada: true }} />);
      const salida = document.querySelector("audio[data-lk-audio]");
      expect(salida).toBeTruthy();
      expect(pista.attach).toHaveBeenCalledExactlyOnceWith(salida);
      expect(await screen.findByTestId("video-miniatura-llamada")).toBeInTheDocument();

      salaFalsa.startAudio.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
      fireEvent.click(screen.getByRole("button", { name: "Activar sonido" }));
      expect(await screen.findByText(/aún bloquea el sonido/)).toBeInTheDocument();

      salaFalsa.startAudio.mockImplementationOnce(async () => {
        salaFalsa.canPlaybackAudio = true;
        salaFalsa.emitir(RoomEvent.AudioPlaybackStatusChanged);
      });
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Activar sonido" })));
      expect(screen.queryByRole("button", { name: "Activar sonido" })).not.toBeInTheDocument();

      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={{ miniatura: false, anclada: false }} />);
      expect(document.querySelector("audio[data-lk-audio]")).toBe(salida);
      expect(pista.detach).not.toHaveBeenCalled();
    } finally {
      reproducir.mockRestore();
    }
  });

  it("la mini muestra solo a quien habla; tocarla pide la normal, arrastrarla no; Esc solo deja la completa (02/12/2026)", async () => {
    type Estado = { miniatura: boolean; anclada: boolean; modo?: "mini" | "normal" | "completa" };
    const host = window as Window & { mavenEscritorio?: unknown };
    let evento: ((estado: Estado) => void) | undefined;
    const miniaturaLlamada = vi.fn(async (_accion: string) => ({ miniatura: true, anclada: true, modo: "mini" as const }));
    const arrastrarMiniaturaLlamada = vi.fn();
    host.mavenEscritorio = {
      esApp: true, plataforma: "windows", miniaturaLlamada, arrastrarMiniaturaLlamada,
      alCambiarMiniaturaLlamada: (cb: (estado: Estado) => void) => {
        evento = cb;
        return () => { evento = undefined; };
      },
    };
    lkState.participants = [
      makeParticipant(),
      makeParticipant({ sid: "remote-sid", identity: "user-2", name: "Remote User", isLocal: false }),
    ];
    function VistaDePrueba() {
      const estadoMiniatura = useMiniaturaLlamada(true);
      return <LiveKitCallView {...defaultProps} estadoMiniatura={estadoMiniatura} />;
    }
    // jsdom no trae PointerEvent: uno mínimo con pointerId, button y screenX/Y.
    const conPuntero = window as unknown as { PointerEvent?: unknown };
    const puntoAntes = conPuntero.PointerEvent;
    conPuntero.PointerEvent = class extends MouseEvent {
      pointerId: number;
      constructor(tipo: string, init: PointerEventInit = {}) { super(tipo, init); this.pointerId = init.pointerId ?? 0; }
    };
    try {
      render(<VistaDePrueba />);
      const videos = await screen.findByTestId("video-miniatura-llamada");
      expect(within(videos).getByText("Remote User")).toBeInTheDocument();
      // Solo quien habla: sin fila de caras, sin tu cámara, sin barra ni anclar.
      expect(within(videos).queryByText("Tú")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /anclar/i })).not.toBeInTheDocument();
      // Micrófono, cámara, compartir, volver a la grande y «Salir» (07/12/2026),
      // y arriba «–» (píldora) y «x» (esconder sin colgar).
      expect(within(screen.getByTestId("controles-mini")).getAllByRole("button")).toHaveLength(5);
      expect(within(screen.getByTestId("esquina-mini")).getAllByRole("button")).toHaveLength(2);

      // Arrastrarla la mueve (la app) y NO la agranda.
      fireEvent.pointerDown(videos, { button: 0, pointerId: 1, screenX: 10, screenY: 10 });
      fireEvent.pointerMove(videos, { pointerId: 1, screenX: 80, screenY: 40 });
      fireEvent.pointerUp(videos, { pointerId: 1, screenX: 80, screenY: 40 });
      expect(arrastrarMiniaturaLlamada).toHaveBeenCalledWith("inicio");
      expect(arrastrarMiniaturaLlamada).toHaveBeenLastCalledWith("fin");
      expect(miniaturaLlamada).not.toHaveBeenCalledWith("expandir");
      // Tocarla sí.
      fireEvent.pointerDown(videos, { button: 0, pointerId: 2, screenX: 10, screenY: 10 });
      fireEvent.pointerUp(videos, { pointerId: 2, screenX: 11, screenY: 10 });
      expect(miniaturaLlamada).toHaveBeenCalledWith("expandir");

      act(() => evento?.({ miniatura: false, anclada: false, modo: "normal" }));
      expect(screen.queryByTestId("video-miniatura-llamada")).not.toBeInTheDocument();
      expect(screen.getByText("Remote User")).toBeInTheDocument();
      // En la normal Esc NO la achica (como Zoom).
      fireEvent.keyDown(document, { key: "Escape" });
      expect(miniaturaLlamada).not.toHaveBeenCalledWith("atras");
      // «Mini» arriba a la derecha.
      fireEvent.click(screen.getByTitle("Achicar a ventanita"));
      expect(miniaturaLlamada).toHaveBeenCalledWith("mini");
      // En pantalla completa, Esc la deja.
      act(() => evento?.({ miniatura: false, anclada: false, modo: "completa" }));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(miniaturaLlamada).toHaveBeenCalledWith("atras");
      expect(lkState.connect).toHaveBeenCalledTimes(1);
      expect(lkState.disconnect).not.toHaveBeenCalled();
    } finally {
      delete host.mavenEscritorio;
      conPuntero.PointerEvent = puntoAntes;
    }
  });

  // COMO ZOOM (02/12/2026): al EMPEZAR a compartir mi pantalla en la app, la
  // ventana pasa a la mini; al dejar de compartir vuelve a la normal.
  it("compartir mi pantalla en la app pide la mini, y dejar de compartir la normal", async () => {
    type Estado = { miniatura: boolean; anclada: boolean; modo?: "mini" | "normal" | "completa" };
    const host = window as Window & { mavenEscritorio?: unknown };
    const miniaturaLlamada = vi.fn(async (_accion: string) => ({ miniatura: false, anclada: false, modo: "normal" as const }));
    host.mavenEscritorio = {
      esApp: true, plataforma: "mac", miniaturaLlamada, arrastrarMiniaturaLlamada: vi.fn(),
      alCambiarMiniaturaLlamada: (_cb: (estado: Estado) => void) => () => {},
    };
    function VistaDePrueba() {
      const estadoMiniatura = useMiniaturaLlamada(true);
      return <LiveKitCallView {...defaultProps} estadoMiniatura={estadoMiniatura} />;
    }
    try {
      const { rerender } = render(<VistaDePrueba />);
      await screen.findByTitle("Achicar a ventanita");
      expect(miniaturaLlamada).not.toHaveBeenCalledWith("mini");
      lkState = { ...lkState, isScreenSharing: true };
      rerender(<VistaDePrueba />);
      expect(miniaturaLlamada).toHaveBeenCalledWith("mini");
      lkState = { ...lkState, isScreenSharing: false };
      rerender(<VistaDePrueba />);
      expect(miniaturaLlamada).toHaveBeenLastCalledWith("normal");
    } finally {
      delete host.mavenEscritorio;
    }
  });

  it("el anfitrión: «Salir» → «Finalizar reunión para todos» la termina y sale", async () => {
    const endRoomForAll = vi.fn(async () => {});
    lkState = { ...lkState, endRoomForAll } as typeof lkState;
    const onLeave = vi.fn();
    render(<LiveKitCallView {...defaultProps} isAdmin onLeave={onLeave} />);
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onLeave).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(await screen.findByText("Finalizar reunión para todos")); });
    expect(endRoomForAll).toHaveBeenCalledOnce();
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("quien no es anfitrión (o un invitado) sale directo", () => {
    const onLeave = vi.fn();
    render(<LiveKitCallView {...defaultProps} isAdmin onLeave={onLeave} soyInvitado />);
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("durante una presentación la mini muestra solo la pantalla, en grande", () => {
    lkState.participants = [
      makeParticipant(),
      makeParticipant({ sid: "camara-remota", identity: "user-2", name: "Presentadora", isLocal: false }),
      makeParticipant({ sid: "camara-remota-screen", identity: "user-2", name: "Pantalla presentada", isLocal: false, isScreenSharing: true, esTileDePantalla: true }),
      makeParticipant({ sid: "otra", identity: "user-3", name: "Otra persona", isLocal: false }),
    ];
    render(<LiveKitCallView {...defaultProps} estadoMiniatura={{ miniatura: true, anclada: true }} />);
    const mini = within(screen.getByTestId("video-miniatura-llamada"));
    expect(within(screen.getByTestId("video-miniatura-principal")).getByText("Pantalla presentada")).toBeInTheDocument();
    expect(mini.queryByText("Presentadora")).not.toBeInTheDocument();
    expect(mini.queryByText("Otra persona")).not.toBeInTheDocument();
  });

  it("sigue una voz sostenida solo en la miniatura grupal y restaura la vista completa", () => {
    vi.useFakeTimers();
    try {
      lkState.participants = [
        makeParticipant(),
        makeParticipant({ sid: "remoto-1", identity: "user-2", name: "Ana", isLocal: false }),
        makeParticipant({ sid: "remoto-2", identity: "user-3", name: "Camilo", isLocal: false }),
      ];
      const mini = { miniatura: true, anclada: true };
      const { rerender } = render(<LiveKitCallView {...defaultProps} estadoMiniatura={mini} />);
      const principal = () => within(screen.getByTestId("video-miniatura-principal"));
      expect(principal().getByText("Ana")).toBeInTheDocument();
      expect(screen.queryByTestId("participant-user-3")).not.toBeInTheDocument();

      lkState.activeSpeaker = "user-3";
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={mini} />);
      act(() => { vi.advanceTimersByTime(300); });
      lkState.activeSpeaker = null;
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={mini} />);
      act(() => { vi.advanceTimersByTime(800); });
      expect(principal().getByText("Ana")).toBeInTheDocument();

      lkState.activeSpeaker = "user-3";
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={mini} />);
      act(() => { vi.advanceTimersByTime(750); });
      expect(principal().getByText("Camilo")).toBeInTheDocument();
      lkState.activeSpeaker = "user-1";
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={mini} />);
      act(() => { vi.advanceTimersByTime(800); });
      expect(principal().getByText("Camilo")).toBeInTheDocument();

      const completa = { ...mini, miniatura: false };
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={completa} />);
      const camaraCompleta = screen.getByTestId("participant-user-3");
      lkState.activeSpeaker = "user-2";
      rerender(<LiveKitCallView {...defaultProps} estadoMiniatura={completa} />);
      act(() => { vi.advanceTimersByTime(800); });
      expect(screen.queryByTestId("video-miniatura-llamada")).not.toBeInTheDocument();
      expect(screen.getByTestId("participant-user-3")).toBe(camaraCompleta);
      expect(screen.getByText("Ana")).toBeInTheDocument();
      expect(screen.getByText("Tú")).toBeInTheDocument();
      expect(lkState.connect).toHaveBeenCalledTimes(1);
      expect(lkState.disconnect).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("calls connect on mount with correct args", () => {
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    expect(lkState.connect).toHaveBeenCalledWith(
      "test-room",
      "Test User",
      false,
      expect.objectContaining({ initialMicOn: true, initialCamOn: true })
    );
  });

  it("calls disconnect on unmount", () => {
    lkState = { ...defaultLkState };
    const { unmount } = render(<LiveKitCallView {...defaultProps} />);
    unmount();
    expect(lkState.disconnect).toHaveBeenCalled();
  });

  // Silencio local del audio entrante (el Hub de Cowork mientras el coordinador
  // está metido en una sala): se le baja el volumen a CADA participante remoto
  // —micrófono y audio de pantalla compartida—, y a nadie más. Este efecto era
  // justamente el que tumbaba el archivo entero y nunca tuvo prueba propia.
  it("incomingAudioMuted silencia a cada remoto y lo re-aplica cuando entra otro", () => {
    const remoto = crearParticipanteRemoto("user-2");
    salaFalsa = crearSalaFalsa([remoto]);
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} incomingAudioMuted />);

    expect(remoto.setVolume).toHaveBeenCalledWith(0);
    expect(remoto.setVolume).toHaveBeenCalledWith(0, "screen_share_audio");

    // Quien llega DESPUÉS también tiene que entrar mudo: por eso el efecto se
    // queda escuchando la sala mientras el silencio siga puesto.
    remoto.setVolume.mockClear();
    salaFalsa.emitir(RoomEvent.ParticipantConnected);
    expect(remoto.setVolume).toHaveBeenCalledWith(0);
  });

  it("sin incomingAudioMuted el volumen de los remotos queda en 1", () => {
    const remoto = crearParticipanteRemoto("user-2");
    salaFalsa = crearSalaFalsa([remoto]);
    lkState = { ...defaultLkState };
    render(<LiveKitCallView {...defaultProps} />);
    expect(remoto.setVolume).toHaveBeenCalledWith(1);
    expect(remoto.setVolume).not.toHaveBeenCalledWith(0);
  });

  // ── EL RELOJ DE COWORK Y LA CÁMARA CONGELADA ────────────────────────────
  //
  // Maria Villegas, 28/09/2026: su cara visible en la grilla de Maven y el
  // reloj diciendo "cámara apagada" cinco minutos. El reloj de Cowork se mueve
  // SOLO con el `camOn` de este aviso, así que congelarlo mueve tiempo pago:
  // pegado en false le roba horas trabajadas, pegado en true le regala horas
  // con la cámara apagada.
  //
  // La trampa: quien comparte pantalla genera DOS recuadros y el PRIMERO es el
  // de la pantalla, con `isCameraOff: true` escrito a mano
  // (`tilesDeParticipante`). Como acá se hace `find(p => p.isLocal)`, la
  // variable `localCamOn` queda clavada en false mientras dure la pantalla —y
  // era la dependencia que decidía si el aviso se recalculaba—.
  //
  // Estas dos pruebas fallan sobre el código anterior.
  describe("⚠️ el aviso de cámara no se congela al compartir pantalla", () => {
    /** Los dos recuadros de quien comparte: el de la PANTALLA primero. */
    const recuadrosCompartiendo = (camaraEncendida: boolean) => [
      makeParticipant({
        sid: "local-sid-screen", isScreenSharing: true,
        isCameraOff: true,                       // clavado, pase lo que pase
        isCameraOffReal: !camaraEncendida,       // el estado de verdad
      }),
      makeParticipant({
        sid: "local-sid", isScreenSharing: false,
        isCameraOff: !camaraEncendida, isCameraOffReal: !camaraEncendida,
      }),
    ];

    it("apagar la cámara compartiendo pantalla SÍ llega al reloj", () => {
      const avisos = vi.fn();
      lkState = { ...defaultLkState, participants: recuadrosCompartiendo(true) };
      const { rerender } = render(
        <LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />,
      );
      expect(avisos).toHaveBeenLastCalledWith(expect.objectContaining({ camOn: true }));

      // Apaga la cámara: el recuadro de la pantalla NO cambia (su isCameraOff
      // ya era true). Lo único que se mueve es el estado real.
      lkState = { ...lkState, participants: recuadrosCompartiendo(false) };
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(avisos).toHaveBeenLastCalledWith(expect.objectContaining({ camOn: false }));
    });

    it("y el repetidor de 10 s tampoco manda el valor viejo", () => {
      vi.useFakeTimers();
      try {
        const avisos = vi.fn();
        lkState = { ...defaultLkState, participants: recuadrosCompartiendo(true) };
        const { rerender } = render(
          <LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />,
        );
        lkState = { ...lkState, participants: recuadrosCompartiendo(false) };
        rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);

        avisos.mockClear();
        vi.advanceTimersByTime(10_000);
        expect(avisos).toHaveBeenCalled();
        for (const [aviso] of avisos.mock.calls) {
          expect(aviso).toEqual(expect.objectContaining({ camOn: false }));
        }
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // ── LA SALA SE CAYÓ ─────────────────────────────────────────────────────
  //
  // Antes, cuando LiveKit se rendía la persona quedaba con la grilla vacía, sin
  // cartel ni forma de volver, y el reloj de Cowork anotaba "sin cámara".
  // Decisión de Jhon (29/09/2026): se informa la conexión al reloj y hay un
  // cartel con un botón para volver. NO vuelve sola: la revisión mostró que la
  // vuelta automática reabría llamadas horas después con el micrófono abierto.
  describe("⚠️ la sala se cayó", () => {
    const ultimo = <T,>(xs: T[]): T | undefined => xs[xs.length - 1];
    const avisoFinal = (fn: ReturnType<typeof vi.fn>) => ultimo(fn.mock.calls)?.[0];
    const conectadoCon = (extra: Record<string, unknown> = {}) =>
      ({ ...defaultLkState, connect: lkState.connect, disconnect: lkState.disconnect, ...extra });
    const cayo = (extra: Record<string, unknown> = {}) =>
      conectadoCon({ connectionState: ConnectionState.Disconnected, participants: [], razonDeSalida: DisconnectReason.SIGNAL_CLOSE, ...extra });
    const llamadasAConnect = () => (lkState.connect as ReturnType<typeof vi.fn>).mock.calls;
    const CARTEL = "Se perdió la conexión con la sala.";

    it("perder la sala después de estar adentro se informa como 'desconectada', con cartel y botón", () => {
      const avisos = vi.fn();
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "conectada" });

      lkState = cayo();
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      // La cámara "apagada" viaja JUNTO con la caída: el reloj ve las dos.
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "desconectada", camOn: false });
      expect(screen.getByText(CARTEL)).toBeInTheDocument();
      expect(screen.getByText("Reconectar")).toBeInTheDocument();
    });

    it("⚠️ NO vuelve sola: espera a que la persona toque el botón", () => {
      vi.useFakeTimers();
      try {
        lkState = conectadoCon();
        const { rerender } = render(<LiveKitCallView {...defaultProps} />);
        const alEntrar = llamadasAConnect().length;
        lkState = cayo();
        rerender(<LiveKitCallView {...defaultProps} />);
        act(() => { vi.advanceTimersByTime(10 * 60_000); });
        expect(llamadasAConnect().length).toBe(alEntrar);
        fireEvent.click(screen.getByText("Reconectar"));
        expect(llamadasAConnect().length).toBe(alEntrar + 1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("⚠️ con un intento en curso el botón NO está (dos intentos a la vez dejaban una sala huérfana)", () => {
      const avisos = vi.fn();
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      lkState = cayo({ connectionState: ConnectionState.Connecting, razonDeSalida: null });
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(screen.queryByText("Reconectar")).not.toBeInTheDocument();
      expect(screen.getByText("Volviendo a la sala…")).toBeInTheDocument();
      // Mientras vuelve sigue siendo una caída (no "sin cámara"), y no se tapa la llamada.
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "desconectada" });
      expect(screen.queryByText("Conectando a la sala...")).not.toBeInTheDocument();
    });

    it("⚠️ un intento de volver que falla NO muestra la pantalla de error (su botón saca de la sala)", () => {
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo({ razonDeSalida: null, error: "No se pudo conectar" });
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(screen.queryByText("Error de conexión")).not.toBeInTheDocument();
      expect(screen.getByText(CARTEL)).toBeInTheDocument();
    });

    it("⚠️ recargar la página en plena caída NO la convierte en 'primera entrada'", () => {
      // El F5 (o la recarga sola por un deploy) borraba el "ya estuvo conectada":
      // el intento fallido volvía a anotar "sin cámara" y mostraba el error.
      sessionStorage.setItem("sala-caida:test-room", "1");
      const avisos = vi.fn();
      lkState = cayo({ razonDeSalida: DisconnectReason.JOIN_FAILURE, error: "No se pudo conectar" });
      render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "desconectada" });
      expect(screen.getByText(CARTEL)).toBeInTheDocument();
      expect(screen.queryByText("Error de conexión")).not.toBeInTheDocument();
    });

    it("entrar por primera vez no es una caída: ni cartel ni 'desconectada'", () => {
      const avisos = vi.fn();
      lkState = conectadoCon({ connectionState: ConnectionState.Disconnected, participants: [] });
      render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: null });
      expect(screen.queryByText(CARTEL)).not.toBeInTheDocument();
    });

    // 17/12/2026 (Alvaro): la cámara vuelve sola si estaba prendida y el corte
    // fue corto (lo decide useLiveKit, `camaraAlVolver`). El micrófono, no.
    it("⚠️ «Reconectar» vuelve con la cámara que estaba prendida, y el micrófono apagado", () => {
      lkState = conectadoCon({ isCamOn: true });
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo({ camaraAlVolver: () => true });
      rerender(<LiveKitCallView {...defaultProps} />);
      fireEvent.click(screen.getByText("Reconectar"));
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ initialMicOn: false, initialCamOn: true, volviendo: true });
    });

    it("⚠️ una pausa durante el corte cancela la cámara, y al volver de la pausa se prende", () => {
      const toggleCam = vi.fn(); const camaraAlVolver = vi.fn(() => true);
      lkState = conectadoCon({ isCamOn: true, toggleCam });
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo({ isCamOn: true, toggleCam, camaraAlVolver });
      rerender(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirApagarPorPausa(); });
      expect(camaraAlVolver).toHaveBeenLastCalledWith(false);
      lkState = conectadoCon({ isCamOn: false, toggleCam, camaraAlVolver: vi.fn(() => false) });
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(toggleCam).not.toHaveBeenCalled(); // en pausa, nada
      act(() => { pedirReanudarTrasPausa(); });
      expect(toggleCam).toHaveBeenCalledTimes(1);
    });

    it("⚠️ si no hay cámara que devolver (apagada o corte largo), vuelve con todo APAGADO", () => {
      // Restaurarlos "como estaban" terminaba con el micrófono abierto sin que
      // nadie lo pidiera (pausa a mitad del intento, silenciada por otro, F5).
      // Se entra apagado, como se entra a Cowork: la persona acaba de tocar Reconectar.
      lkState = conectadoCon({ isMicOn: true, isCamOn: true });
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ initialMicOn: true, initialCamOn: true }); // la primera entrada, como siempre
      lkState = cayo({ isMicOn: false, isCamOn: false });
      rerender(<LiveKitCallView {...defaultProps} />);
      fireEvent.click(screen.getByText("Reconectar"));
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ initialMicOn: false, initialCamOn: false });
    });

    it("de vuelta, avisa que quedaron apagados; el aviso se va al prender la cámara", () => {
      const cowork = { ...defaultProps, supervisorEncuadre: true };
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...cowork} />);
      lkState = cayo();
      rerender(<LiveKitCallView {...cowork} />);
      fireEvent.click(screen.getByText("Reconectar"));
      lkState = conectadoCon({ isCamOn: false, isMicOn: false });
      rerender(<LiveKitCallView {...cowork} />);
      expect(screen.getByText(/Volviste a la sala\. Tu cámara y tu micrófono quedaron apagados/)).toBeInTheDocument();
      lkState = conectadoCon({ isCamOn: true });
      rerender(<LiveKitCallView {...cowork} />);
      expect(screen.queryByText(/Volviste a la sala/)).not.toBeInTheDocument();
    });

    it("⚠️ con la sala caída, los interruptores NO tocan una sala que ya no existe", () => {
      // Antes el micrófono quedaba tomado 15 s y salía "el micrófono no enciende".
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo();
      rerender(<LiveKitCallView {...defaultProps} />);
      for (const b of screen.getAllByTitle("Micrófono")) fireEvent.click(b);
      expect(lkState.toggleMic).not.toHaveBeenCalled();
    });

    it("⚠️ una pausa con la sala caída no prende ni apaga nada, ni al terminar", () => {
      // Tras un F5 isMicOn/isCamOn arrancan en true: la pausa los "apagaba" con
      // toggles sobre una sala muerta, y al terminar los prendía.
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo({ isMicOn: true, isCamOn: true });
      rerender(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirApagarPorPausa(); });
      act(() => { pedirReanudarTrasPausa(); });
      expect(lkState.toggleMic).not.toHaveBeenCalled();
      expect(lkState.toggleCam).not.toHaveBeenCalled();
    });

    it("la marca de caída se pone al caerse y se borra al volver", () => {
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      expect(sessionStorage.getItem("sala-caida:test-room")).toBeNull(); // conectada sana: nada
      lkState = cayo();
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(sessionStorage.getItem("sala-caida:test-room")).toBe("1");
      lkState = conectadoCon({ isCamOn: false, isMicOn: false });
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(sessionStorage.getItem("sala-caida:test-room")).toBeNull();
    });

    it("⚠️ salir de la sala dentro de la app borra la marca (la próxima entrada no parece una caída)", () => {
      lkState = conectadoCon();
      const { rerender, unmount } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo();
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(sessionStorage.getItem("sala-caida:test-room")).toBe("1");
      unmount();
      expect(sessionStorage.getItem("sala-caida:test-room")).toBeNull();
    });

    it("⚠️ el F5 de una llamada SANA es una entrada normal: sin cartel, sin 'desconectada'", () => {
      // Con la marca vieja ("ya estuvo conectada") el F5 de una llamada sana se
      // leía como caída: "Volviendo a la sala…", botones bloqueados, y el reloj
      // anotaba "sin conexión" en cada recarga.
      const avisos = vi.fn();
      lkState = conectadoCon({ connectionState: ConnectionState.Connecting });
      render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(screen.getByText("Conectando a la sala...")).toBeInTheDocument();
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: null });
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ initialMicOn: true, initialCamOn: true });
    });

    it("⚠️ el F5 EN PLENA CAÍDA vuelve apagado, como el botón", () => {
      sessionStorage.setItem("sala-caida:test-room", "1");
      lkState = conectadoCon({ connectionState: ConnectionState.Connecting });
      render(<LiveKitCallView {...defaultProps} />);
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ initialMicOn: false, initialCamOn: false });
    });

    it("fuera de Cowork el aviso de vuelta no habla de compartir pantalla", () => {
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      lkState = cayo();
      rerender(<LiveKitCallView {...defaultProps} />);
      fireEvent.click(screen.getByText("Reconectar"));
      lkState = conectadoCon({ isCamOn: false, isMicOn: false });
      rerender(<LiveKitCallView {...defaultProps} />);
      expect(screen.getByText("Volviste a la llamada. Tu cámara y tu micrófono quedaron apagados.")).toBeInTheDocument();
    });

    it("⚠️ si la sacó el supervisor no es una caída: ni cartel ni botón", () => {
      const avisos = vi.fn();
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      lkState = cayo({ razonDeSalida: DisconnectReason.PARTICIPANT_REMOVED });
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(screen.queryByText("Reconectar")).not.toBeInTheDocument();
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: null });
    });

    it("con otra pestaña adentro es 'reemplazada' y el cartel es el de siempre ('Usar aquí')", () => {
      const avisos = vi.fn();
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      lkState = cayo({ razonDeSalida: DisconnectReason.DUPLICATE_IDENTITY, otraPestanaTomoLaSesion: true });
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "reemplazada" });
      expect(screen.queryByText(CARTEL)).not.toBeInTheDocument();
    });

    // LA APP MANDA (Alvaro, 17/11/2026): la pestaña que soltó la sala a la app
    // dice que la persona sigue desde la app, no vuelve sola, y SOLO su botón la
    // vuelve a tomar (con `tomarLaSala`). Ver test/videocall/laAppManda.test.ts.
    it("la tomó la app: «Sigues en la llamada desde la app de Maven» y solo el botón la retoma", () => {
      const avisos = vi.fn();
      lkState = conectadoCon();
      const { rerender } = render(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      const antes = llamadasAConnect().length;
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ tomarLaSala: false });
      lkState = cayo({ razonDeSalida: DisconnectReason.DUPLICATE_IDENTITY, otraPestanaTomoLaSesion: true, quienTieneLaSala: "app" });
      rerender(<LiveKitCallView {...defaultProps} onMediaStateChange={avisos} />);
      expect(screen.getByText("Sigues en la llamada desde la app de Maven.")).toBeInTheDocument();
      expect(screen.getByText("Esta pestaña soltó la llamada.")).toBeInTheDocument();
      expect(avisoFinal(avisos)).toMatchObject({ conexionSala: "reemplazada" });
      // Nada la reconecta sola.
      expect(llamadasAConnect().length).toBe(antes);
      fireEvent.click(screen.getByText("Usar esta pestaña"));
      expect(llamadasAConnect().length).toBe(antes + 1);
      expect(ultimo(llamadasAConnect())?.[3]).toMatchObject({ tomarLaSala: true });
    });

    it("la soltó la app: «Sigues en la llamada desde otra ventana o el navegador» y «Usar esta ventana»", () => {
      lkState = cayo({ razonDeSalida: DisconnectReason.DUPLICATE_IDENTITY, otraPestanaTomoLaSesion: true, quienTieneLaSala: "otroLado" });
      render(<LiveKitCallView {...defaultProps} />);
      expect(screen.getByText("Sigues en la llamada desde otra ventana o el navegador.")).toBeInTheDocument();
      expect(screen.getByText("Usar esta ventana")).toBeInTheDocument();
    });
  });

  describe("Al volver de una llamada del teléfono", () => {
    it.each(["meet_equipo", "call-directa"])("en %s solo vuelve la voz con un toque, incluso con las barras ocultas", (roomName) => {
      const vista = () => <LiveKitCallView {...defaultProps} roomName={roomName} />;
      lkState = { ...lkState, micTrasInterrupcion: true, isMicOn: false };
      const { rerender } = render(vista());
      const activar = screen.getByRole("button", { name: "Activar micrófono" });
      expect(activar.closest("[data-barra-llamada]")).toBeNull();
      expect(screen.getByText("Volviste con el micrófono silenciado.")).toBeVisible();
      expect(lkState.activarMicTrasInterrupcion).not.toHaveBeenCalled();
      fireEvent.click(activar);
      expect(lkState.activarMicTrasInterrupcion).toHaveBeenCalledOnce();
      expect(lkState.toggleMic).not.toHaveBeenCalled();
      lkState = { ...lkState, micEnCamino: true };
      rerender(vista());
      expect(activar).toBeDisabled();
      lkState = { ...lkState, micEnCamino: false, micTrasInterrupcion: false, isMicOn: true };
      rerender(vista());
      expect(activar).not.toBeInTheDocument();
    });

    it("evita pedir el micrófono durante la reconexión", () => {
      lkState = { ...lkState, micTrasInterrupcion: true, isMicOn: false, connectionState: ConnectionState.Reconnecting };
      render(<LiveKitCallView {...defaultProps} />);
      expect(screen.queryByRole("button", { name: "Activar micrófono" })).not.toBeInTheDocument();
      expect(lkState.activarMicTrasInterrupcion).not.toHaveBeenCalled();
    });
  });

  // ── LA PAUSA Y EL MICRÓFONO DE QUIEN SILENCIARON ───────────────────────
  // Una supervisora silencia a una chatter por ruido de fondo; la chatter marca
  // Baño. `isMicOn` seguía en "prendido" (no se enteraba del silencio ajeno), la
  // pausa llamaba a toggleMic para apagarlo, y toggleMic —que mira el estado
  // real— lo PRENDÍA: la sala escuchaba su casa toda la pausa.
  describe("⚠️ la pausa y el micrófono de quien silenciaron", () => {
    const conMicReal = (encendido: boolean) => {
      (salaFalsa.localParticipant as Record<string, unknown>).isMicrophoneEnabled = encendido;
    };

    it("silenciada por otro: la pausa NO le prende el micrófono, ni al entrar ni al salir", () => {
      lkState = { ...defaultLkState, connect: lkState.connect, disconnect: lkState.disconnect, isMicOn: true, isCamOn: false };
      conMicReal(false); // lo silenció la supervisora; `isMicOn` todavía dice true
      render(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirApagarPorPausa(); });
      expect(lkState.toggleMic).not.toHaveBeenCalled();
      act(() => { pedirReanudarTrasPausa(); });
      expect(lkState.toggleMic).not.toHaveBeenCalled();
    });

    it("si hay una interrupción durante la pausa, la orden de volver deja el micrófono apagado", () => {
      conMicReal(true);
      const { rerender } = render(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirApagarPorPausa(); });
      expect(lkState.toggleMic).toHaveBeenCalledOnce();
      conMicReal(false);
      lkState = { ...lkState, isMicOn: false, micTrasInterrupcion: true };
      rerender(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirReanudarTrasPausa(); });
      expect(lkState.toggleMic).toHaveBeenCalledOnce();
      expect(lkState.activarMicTrasInterrupcion).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Activar micrófono" }));
      expect(lkState.activarMicTrasInterrupcion).toHaveBeenCalledOnce();
    });

    it("con el micrófono prendido de verdad, la pausa lo apaga y al volver lo devuelve", () => {
      lkState = { ...defaultLkState, connect: lkState.connect, disconnect: lkState.disconnect, isMicOn: true, isCamOn: false };
      conMicReal(true);
      render(<LiveKitCallView {...defaultProps} />);
      act(() => { pedirApagarPorPausa(); });
      expect(lkState.toggleMic).toHaveBeenCalledTimes(1);
      conMicReal(false); // la pausa lo apagó
      act(() => { pedirReanudarTrasPausa(); });
      expect(lkState.toggleMic).toHaveBeenCalledTimes(2);
    });
  });
});
