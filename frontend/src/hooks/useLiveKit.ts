import { afirmarRelojesDeLiveKit, repetirConRelojFirme } from "@/lib/relojesFirmes";
import { useState, useCallback, useRef, useEffect, useLayoutEffect } from "react";
import {
  Room,
  RoomEvent,
  Track,
  LocalAudioTrack,
  LocalVideoTrack,
  ConnectionState,
  DisconnectReason,
  Participant,
  VideoPresets,
  ConnectionQuality,
  RoomOptions,
  TrackEvent,
} from "livekit-client";
import type { ScreenShareCaptureOptions } from "livekit-client";
import {
  anotarQueEntro, anotarSalaSoltada, esOtraPestana, olvidarSalaSoltada, otraPestanaEntroA, quienTieneLaSala, salaSoltada,
  type QuienTieneLaSala,
} from "@/lib/sesionDuplicada";
import { escritorio } from "@/lib/escritorio";
import { pausarVideoConAppEscondida } from "@/lib/videoEscondido";
import { MEDIR_REGIONES_CADA, medirRegiones } from "@/lib/pingRegiones";
import { camaraAlVolverDe, ESPERA_SIN_FIN_MS, esperaDeReentrada, fueUnaCaida, MAX_REENTRADAS, type VueltaDeCaida } from "@/lib/conexionSala";
import { faseSegunSueno, vigiaDelSueno } from "@/lib/equipoDormido";
import { DEBIL_INICIAL, MIRAR_DEBIL_CADA_MS, llamadaCaida, siguienteDebil } from "@/lib/internetDebil";
import { registrarCorteParaElAviso } from "@/lib/caidasSeguidas";
import {
  reproducirAudiosPausados, reanudarAudioConGesto, dejarDeEsperarGesto, registrarDesbloqueo,
  decidirSiRepararElMicro, MEMORIA_VIGILANTE_VACIA, type MemoriaDelVigilante,
} from "@/lib/audioDeLaLlamada";
import { ProcesadorDeFondo, fondoPrecalentado, precalentarFondo, soportaProcesadorDeFondo, topeParaPonerFondo } from "@/lib/fondoFino/procesador";
import { toast } from "sonner";
// Los avisos de la llamada van por traducir(): se arman en eventos de LiveKit y
// callbacks, no en el JSX, y los lee la persona en su propio idioma.
import { traducir } from "@/lib/i18n";
import { claveDeRecuadro, participantesEstables } from "@/lib/participantesEstables";
import { alCambiarModoLiviano, livianoPorTrabas, marcarLivianoPorTrabas, modoLivianoActivo } from "@/lib/appLiviana";
import { FORZADO_INICIAL, siguienteForzado, type EstadoForzado } from "@/lib/equipoForzado";
import { anotarTransporte, leerTransporte, MIRAR_TRANSPORTE_CADA_MS, porRedBloqueada, PRIMERA_MIRADA_MS, transporteDeLaLlamada, type Transporte } from "@/lib/redBloqueada";
import { esPantallaCompleta, puedeCompartirPantalla, motivoDeFalloAlCompartir } from "@/lib/compartirPantalla";
import { reservarCowork, type ReservaCowork } from "@/lib/reservaCowork";
import { equipoDeEstaPestana } from "@/lib/coworkLatido";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/integrations/supabase/client";
import { avisarSalidaDeLlamada, mostrarAvisoDeSala, ID_AVISO_ME_SILENCIARON } from "@/lib/avisosDeLlamada";
import type { BackgroundEffect } from "@/lib/fondoDeLlamada";
import {
  esBlur, radioDeBlur, isTemplateBackground, isCustomBackground, perfilDeCamaraConFondo,
  resolverImagenDeFondo, leerFondoGuardado, guardarFondo,
} from "@/lib/fondoDeLlamada";
import type { ImagenDeFondo } from "@/lib/fondoDeLlamada";
import { NoiseSuppresionTrackProcessor, supportsNoiseSuppression, loadNCPreference, saveNCPreference, type InfoNC } from "@/lib/noise-suppression-processor";
import { crearInterruptorDeMicro, esSalaDeCowork } from "@/lib/microAlInstante";
import { esTelefono } from "@/lib/telefonoEnLlamada";
import { estadoDeNC, type EstadoNC } from "@/lib/estadoNC";
import { clasificarFalloDePantalla, pantallaSinPermiso, type FalloDePantalla } from "@/lib/fallosDePantalla";
export type { FalloDePantalla } from "@/lib/fallosDePantalla";
import { PRUEBA_VIGENTE_MS, elegirPerfilDePantalla, esSalaDelHub, opcionesDePantalla, pantallaDeTrabajoCowork } from "@/lib/perfilDePantalla";
import { medirRed, salaConPrueba, tocaProbar, PRUEBA_CADA_MS, REINTENTO_TRAS_FALLO_MS, type PruebaDeRed } from "@/lib/pruebaDeRed";
import { esperarParaRecapturar, mantenerAudioMovil, reintentarAudioMovil } from "@/lib/audioMovil";
import { marcarConexionEnCurso, marcarLlamadaActiva, quitarLlamadaActiva, protegerLlamadaDeRecarga } from "@/lib/llamadaActiva";
import {
  armarMuestra, borrarLlamadaEnCurso, leerMemoria, leerReporte, marcarLlamadaEnCurso, medirRetraso, medirTrabas, type Traba, recargaConLlamada,
  type DestinoDeTelemetria, type LecturaDePista, type MemoriaDelEquipo, type MuestraDeLlamada,
} from "@/lib/saludDeLlamada";
import { armarAudio, leerAudioRecibido, leerMicrofono, type AudioDeLaMuestra, type ContadoresDeAudio } from "@/lib/audioDeLlamada";
import { AHORRO_INICIAL, PANTALLA_AHORRO, ahorroPorPrueba, siguienteAhorro, type EstadoAhorro } from "@/lib/modoAhorro";
import { MEDIR_PRIORIDAD_VOZ_MS, PRIORIDAD_VOZ_INICIAL, siguientePrioridadVoz } from "@/lib/prioridadDeVoz";
import {
  CAMARA_INICIAL, PUBLICACION_DE_CAMARA, camaraEnHD, copiarTopes, elegirPerfilDeCamara, escribirTopes, siguientePerfilDeCamara, topesDeCowork, topesLivianos,
  type EstadoCamara, type PerfilDeCamara, type SenalesDeSubida, type TopeDeCodificacion,
} from "@/lib/perfilDeCamara";
import { ajustarSuscripciones, esSupervisorEnLaSala, soloAudioDeLosCompaneros } from "@/lib/videoAjeno";
import { anotarVoz } from "@/lib/vozPropia";
import { esIdentidadDeInvitado, jsonSeguro, mensajeDeError } from "@/lib/invitadoDeAfuera";
import {
  REINTENTOS_ANTES_DE_AVISAR, VIGILANTE_CAMARA_INICIAL, VIGILAR_CAMARA_MS, causaDeFalloDeCamara, decidirRepararCamara,
  REINTENTO_LENTO_MS, type CausaFalloCamara, type EstadoVigilanteCamara,
} from "@/lib/falloDeCamara";
import { SOSPECHAS_ANTES_DE_PROBAR, cuadrosEnviados, cuadrosQuietos, daImagen } from "@/lib/imagenDeCamara";

// La recarga a mitad de llamada se revisa UNA vez por página (al primer connect,
// cuando ya hay sesión para anotarla). Ver saludDeLlamada.ts.
let recargaRevisada = false;
// Una muestra por minuto mientras dura la llamada (saludDeLlamada.ts).
const MUESTRA_CADA_MS = 60_000;

/** Cancela tanto el aviso de red como el reloj de respaldo. */
function soltarEsperaDeRed(ref: { current: (() => void) | null }): void {
  const cancelar = ref.current;
  ref.current = null;
  cancelar?.();
}

/** Suelta las escuchas de «la persona volvió» de un equipo que se durmió. */
function soltarEsperaDeLaPersona(ref: { current: (() => void) | null }): void {
  const soltar = ref.current;
  ref.current = null;
  soltar?.();
}

export type ConnectionQualityLevel = "excellent" | "good" | "poor" | "lost" | "unknown";

export interface LKParticipant {
  sid: string;
  identity: string;
  name: string;
  isSpeaking: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  /** El estado REAL de la cámara, sin el freno de dibujado del efecto de fondo.
   *  `isCameraOff` gobierna qué se dibuja; esto es lo que se puede REPORTAR.
   *  Un detalle de render no puede hacerle creer al supervisor que alguien
   *  apagó la cámara. */
  isCameraOffReal?: boolean;
  isScreenSharing: boolean;
  /** Este tile muestra la PANTALLA compartida, no a la persona.
   *
   *  Cuando alguien comparte con la cámara prendida se emiten DOS tiles de la
   *  misma persona. Sin distinguirlos, lo que es de la PERSONA —la calidad de
   *  conexión— se dibuja dos veces. */
  esTileDePantalla?: boolean;
  isLocal: boolean;
  handRaised: boolean;
  reactions: string[];
  connectionQuality: ConnectionQualityLevel;
  hasVideoTrack: boolean;
  /** Un compañero cuyo video esta conexión NO recibe a propósito (la sala de
   *  Cowork del participante, lib/videoAjeno.ts): se dibuja con su nombre y
   *  el rótulo «solo audio», nunca como un recuadro de video vacío. */
  videoOculto?: boolean;
}

export interface LKChatMessage {
  id: string;
  sender: string;
  senderName: string;
  content: string;
  timestamp: number;
  /** Archivo compartido en el chat de la llamada. Viaja por LiveKit (byte
   *  stream), de persona a persona: no se sube a ningún lado y sirve igual para
   *  los invitados sin cuenta. `url` es local (blob:); en el historial que se le
   *  pasa a quien entra tarde va SIN url: el archivo no se reenvía. */
  archivo?: { nombre: string; tipo: string; tamano: number; url?: string };
}

/** Tema del byte stream de archivos del chat de la llamada. */
export const TEMA_ARCHIVO_CHAT = "maven-chat-archivo";
/** Tope de un archivo en el chat de la llamada: va por la conexión de la
 *  llamada, y uno muy grande le roba ancho de banda al video de todos. */
export const MAX_ARCHIVO_CHAT_MB = 25;

interface DataMessage {
  type: "chat" | "hand" | "reaction" | "moderation" | "chat-history" | "aviso";
  payload: any;
}

export interface ConnectOptions {
  initialMicOn?: boolean;
  initialCamOn?: boolean;
  audioDeviceId?: string;
  videoDeviceId?: string;
  audioOutputDeviceId?: string;
  backgroundEffect?: BackgroundEffect;
  /** If provided, used instead of calling the generic livekit-token edge function */
  tokenProvider?: () => Promise<{ token: string; url: string }>;
  /** Sala de Cowork del participante: no recibir el video de los compañeros,
   *  solo su audio (lib/videoAjeno.ts). Solo vale en una sala de trabajo de
   *  Cowork y sin admin; en cualquier otra llamada no hace nada. */
  sinVideoAjeno?: boolean;
  /** Adónde mandar los cortes y la salud de la llamada cuando NO hay sesión
   *  (invitado de afuera, por la edge meet-guest). Sin esto van a las tablas
   *  del equipo, que exigen sesión. Ver saludDeLlamada.ts. */
  telemetria?: DestinoDeTelemetria;
  /** La persona apretó «Usar esta pestaña / ventana»: entra aunque esta pestaña
   *  haya soltado la sala a otro lado (lib/sesionDuplicada.ts, salaSoltada).
   *  Sin esto, una pestaña que soltó la sala no la vuelve a tomar sola. */
  tomarLaSala?: boolean;
  /** Se vuelve de un corte: `initialCamOn` dice si la cámara estaba prendida. Si
   *  no prende a la primera, el vigilante insiste; y una pausa marcada mientras
   *  se entra la cancela (`camaraAlVolver`). */
  volviendo?: boolean;
}

function getDeviceConstraint(deviceId?: string) {
  return deviceId ? ({ deviceId: { ideal: deviceId } } as any) : undefined;
}

// Perfil de cámara cuando hay fondo borroso/virtual activo. El fondo corre
// segmentación con ML + varias pasadas de GPU por cuadro. Hasta el 17/11/2026
// CUALQUIER fondo bajaba la cámara a 540p@15; desde ahí (Alvaro: «caras en HD
// con el blur en las máquinas fuertes») los equipos de 8+ núcleos siguen en
// 720p@30 y solo los flojos y los celulares bajan a 540p@15. La regla vive en
// `perfilDeCamaraConFondo` (lib/fondoDeLlamada.ts). Sin fondo, la cámara usa el
// perfil normal (720p, o 1080p en Meet).
function getVideoConstraint(deviceId?: string, backgroundSafeProfile = false) {
  const constraint: Record<string, any> = {};
  if (deviceId) constraint.deviceId = { ideal: deviceId };
  if (backgroundSafeProfile) {
    const perfil = perfilDeCamaraConFondo();
    constraint.width = perfil.width;
    constraint.height = perfil.height;
    constraint.frameRate = perfil.frameRate;
  }
  return Object.keys(constraint).length ? (constraint as any) : undefined;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function formatLiveKitConnectionError(err: any, livekitUrl?: string) {
  const rawMessage = String(err?.message || err || "Connection failed");
  const host = livekitUrl ? livekitUrl.replace(/^wss?:\/\//, "").replace(/\/$/, "") : "LiveKit";

  if (/Abort handler called|serverUnreachable|websocket.*closed|ERR_CONNECTION_TIMED_OUT|timeout|timed out/i.test(rawMessage)) {
    return traducir("shared.call.connectFailed", { host });
  }

  return rawMessage;
}

// ── Audio feedback helper (shared AudioContext to avoid exhaustion) ──
let sharedAudioCtx: AudioContext | null = null;
function getAudioContext(): AudioContext | null {
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioContext();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playTone(frequency: number, duration: number, volume = 0.15) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.value = volume;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // AudioContext not available — fail silently
  }
}

function playJoinSound() {
  playTone(880, 0.15, 0.12);
  setTimeout(() => playTone(1100, 0.12, 0.1), 160);
}

function playLeaveSound() {
  playTone(600, 0.15, 0.1);
  setTimeout(() => playTone(440, 0.18, 0.08), 170);
}

// En qué salas avisamos que entró o salió alguien. Decisión de Jhon (27/08):
// SÍ en las reuniones de Meet, donde saber que llegó la otra persona es útil;
// NO en Cowork ni en las llamadas del chat, donde el coordinador entra y sale de
// las salas todo el día y la campanita era ruido constante para los chatters.
function avisaEntradasYSalidas(roomName: string | undefined): boolean {
  return !!roomName && roomName.startsWith("meet_");
}

function playHandRaisedSound() {
  playTone(880, 0.2, 0.25);
  setTimeout(() => playTone(1174.66, 0.18, 0.2), 200);
}

function playChatMessageSound() {
  playTone(660, 0.12, 0.2);
  setTimeout(() => playTone(880, 0.1, 0.15), 80);
}

// ── Map livekit ConnectionQuality to our level ───────────────────
function mapConnectionQuality(q: ConnectionQuality): ConnectionQualityLevel {
  switch (q) {
    case ConnectionQuality.Excellent:
      return "excellent";
    case ConnectionQuality.Good:
      return "good";
    case ConnectionQuality.Poor:
      return "poor";
    case ConnectionQuality.Lost:
      return "lost";
    default:
      return "unknown";
  }
}

// ── Chat message cap to prevent unbounded memory growth ──────────
const MAX_CHAT_MESSAGES = 500;

// El id del aviso permanente "Dejaron de escucharte" (el que lleva el botón
// «Reparar»). Uno solo para crearlo, cerrarlo y reemplazarlo al repararlo.
const ID_AVISO_MIC_SIN_SALIDA = "mic-sin-salida";

// ── Background processor timeouts (reduced for responsiveness) ───
const BACKGROUND_ATTACH_TIMEOUT_MS = 6000;
const BACKGROUND_SWITCH_TIMEOUT_MS = 8000;
const BACKGROUND_FAILURE_COOLDOWN_MS = 10000;

// ── Sync interval — Google Meet polls ~3-5s for participant state ─
const PARTICIPANT_SYNC_INTERVAL_MS = 3000;
// Prevent burst camera-refresh operations from stacking expensive media reconfigurations.
const VIDEO_SWITCH_MIN_INTERVAL_MS = 420;

async function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      task,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}-timeout`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Schedules a callback to run when the browser is idle.
 * Falls back to setTimeout(cb, delay) if requestIdleCallback is unavailable.
 */
function scheduleWhenIdle(cb: () => void, delay = 100) {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(cb, { timeout: delay + 500 });
  } else {
    setTimeout(cb, delay);
  }
}

// ── Production Room configuration (Google Meet-inspired) ─────────
const ROOM_OPTIONS: RoomOptions = {
  // La calidad que se pide de cada video sale del tamaño en que se ve. Sin
  // «screen», LiveKit cuenta los píxeles de una pantalla retina (Mac) a la
  // MITAD: pedía la capa de 720p de una pantalla compartida y la estiraba al
  // doble, y se veía pixeleada (Alvaro, 18/11/2026). Las cámaras de quien no
  // habla siguen topadas en la capa media (360p) por calidadPorVoz.ts.
  //
  // 19/11/2026 (simulacro v2: el video se congelaba en vez de bajar de calidad).
  // Estas tres cosas son las que dejan al servidor DEGRADAR en vez de congelar,
  // y no se apagan: simulcast con tres capas (abajo, en publishDefaults) para
  // que a quien recibe con internet flojo se le pase a una capa más chica;
  // dynacast para que quien publica no gaste subida en capas que nadie mira; y
  // adaptiveStream para que un recuadro chico o escondido no pida la capa alta.
  // En salas de 8 a 16 se medían 180p en todos: eso es adaptiveStream por el
  // tamaño del recuadro, no calidadPorVoz.ts (que nunca pide la capa baja).
  // Lo que congelaba era la preferencia de degradación de la cámara en HD: ver
  // PUBLICACION_DE_CAMARA en lib/perfilDeCamara.ts.
  adaptiveStream: { pixelDensity: "screen" },
  dynacast: true,
  // Keep local tracks alive when unpublished — avoids getUserMedia re-calls
  // during quick toggling which causes visible camera flashes
  stopLocalTrackOnUnpublish: false,
  videoCaptureDefaults: {
    // 720p (antes 1080p): capturar la cámara a 1080p + simulcast recargaba la
    // CPU y hacía congelar el video en llamadas normales (reportado con Grace y
    // Jackeline). 720p es estándar para videollamadas y no toca la nitidez del
    // screen share (usa sus propios presets, no videoCaptureDefaults).
    resolution: VideoPresets.h720.resolution,
    facingMode: "user",
  },
  audioCaptureDefaults: {
    autoGainControl: true,
    echoCancellation: true,
    noiseSuppression: true,
    channelCount: 1,
    sampleRate: 48000,
  },
  publishDefaults: {
    dtx: true,          // Discontinuous transmission — saves bandwidth on silence
    red: true,          // Redundant encoding — better packet loss resilience
    simulcast: true,    // SFU-style adaptive quality layers
    videoSimulcastLayers: [
      VideoPresets.h180,
      VideoPresets.h360,
      VideoPresets.h720,
    ],
    // VP8 (antes VP9): VP9 con simulcast es mucho más pesado de codificar y en
    // navegadores es históricamente inestable → cuadros congelados. VP8 es el
    // códec más confiable para simulcast y bastante más liviano de CPU; la capa
    // adaptativa (adaptiveStream + dynacast) compensa el bitrate un poco mayor.
    videoCodec: "vp8",
  },
  // NO desconectar al pasar la pestaña a segundo plano / congelarse (cambiar de ventana o app):
  // esto tiraba a los participantes cuando se iban a hacer otra cosa. El cierre REAL de la
  // pestaña ya lo maneja el pagehide de LiveKitCallView y el pagehide de CoworkParticipantView;
  // ante un corte de red, la reconnectPolicy de abajo reconecta de forma transparente.
  disconnectOnPageLeave: false,
  // Reconnection resilience — Google Meet reconnects transparently
  reconnectPolicy: {
    nextRetryDelayInMs: (context) => {
      // Exponential backoff: 300ms, 600ms, 1.2s, 2.4s, capped at 5s
      // Attempt up to 7 times (~20s total before giving up)
      if (context.retryCount >= 7) return null; // give up
      return Math.min(300 * Math.pow(2, context.retryCount), 5000);
    },
  },
};

// CÁMARA EN HD FUERA DE COWORK (Alvaro, 17/11/2026: «la cámara se ve de muy
// baja calidad» en Meet por link y en las llamadas de Maven; eligió «calidad
// alta en Meet»). Ahí la cámara se captura a 1080p y la capa de arriba va a
// 1080p@30 (3 Mbps); las de abajo, 360p y 720p, para quien la mire chica o con
// internet flojo (adaptiveStream + dynacast). Cowork sigue en 720p y liviano:
// son muchas cámaras a la vez y ahí es donde se trababa (Grace y Jackeline).
function opcionesDeSala(sala: string | null | undefined): RoomOptions {
  if (!camaraEnHD(sala)) return ROOM_OPTIONS;
  return {
    ...ROOM_OPTIONS,
    videoCaptureDefaults: { ...ROOM_OPTIONS.videoCaptureDefaults, resolution: VideoPresets.h1080.resolution },
    publishDefaults: {
      ...ROOM_OPTIONS.publishDefaults,
      videoEncoding: VideoPresets.h1080.encoding,
      videoSimulcastLayers: [VideoPresets.h360, VideoPresets.h720],
    },
  };
}

// ── Cómo se publica la PANTALLA COMPARTIDA ────────────────────────
//
// MEDIDO en una llamada real (18/09/2026, Jhon ↔ Juan Pachas, getStats sobre la
// llamada viva): la pantalla llegaba a 2,5 CUADROS POR SEGUNDO gastando 20 kbps
// de un presupuesto de 2.500, con CERO paquetes perdidos y 79 ms de ping. O sea:
// la red estaba limpia y el que no daba abasto era quien comparte. En la misma
// llamada, el 26% del audio tuvo que ser inventado por el corrector de pérdidas
// — la voz se cortaba a ráfagas, cada vez que su máquina se saturaba.
//
// El perfil con que se publica la pantalla compartida (normal o liviano, según
// el internet de quien comparte) vive en lib/perfilDePantalla.ts.

/**
 * Los tiles que dibuja una persona. Quien comparte pantalla SIEMPRE tiene dos:
 * su pantalla y su persona. Antes solo si tenía la cámara encendida: con la
 * cámara apagada quedaba un solo tile (la pantalla), ese se iba al escenario y
 * la persona desaparecía de la lista lateral —Jhon (08/09): "habemos 4
 * participantes pero no sale uno… parece como si no estuviera". Con la cámara
 * apagada el tile de persona muestra su avatar, igual que a cualquier otro.
 */
export function tilesDeParticipante(base: LKParticipant, pantallaViva: boolean, camaraViva: boolean): LKParticipant[] {
  if (!base.isScreenSharing) return [base];
  return [
    { ...base, sid: `${base.sid}-screen`, isCameraOff: true, esTileDePantalla: true, hasVideoTrack: pantallaViva },
    { ...base, isScreenSharing: false, hasVideoTrack: camaraViva },
  ];
}

export function useLiveKit() {
  const roomRef = useRef<Room | null>(null);
  const reservaRef = useRef<ReservaCowork | null>(null);
  const bgProcessorRef = useRef<any>(null);
  const bgAttachedTrackRef = useRef<any>(null);
  const preloadedBackgroundsRef = useRef<Set<string>>(new Set());
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [participants, setParticipants] = useState<LKParticipant[]>([]);
  const [chatMessages, setChatMessages] = useState<LKChatMessage[]>([]);
  // Espejo en ref: el listener de LiveKit se registra una sola vez y capturaria
  // el arreglo vacio del primer render. Sin esto, al entrar alguien se le
  // mandaria un historial siempre vacio.
  const chatMessagesRef = useRef<LKChatMessage[]>([]);
  useEffect(() => { chatMessagesRef.current = chatMessages; }, [chatMessages]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [isMicOn, setIsMicOn] = useState(true);
  // El botón del micrófono cambia al tocar (lib/microAlInstante.ts, 28/11/2026):
  // mientras LiveKit termina, `micEnCamino` lo marca como «en camino».
  const [micEnCamino, setMicEnCamino] = useState(false);
  const [micTrasInterrupcion, setMicTrasInterrupcion] = useState(false);
  // Cada interrupción invalida un posible «Activar» que aún espera a iOS.
  const silencioMovilRef = useRef<symbol | null>(null);
  // El micrófono que se prepara CALLADO al entrar (publicado y silenciado) y su
  // cancelación de ruido: el primer «prender» espera a que terminen en vez de
  // publicar otra pista encima.
  const micPreparadoRef = useRef<Promise<void> | null>(null);
  const ncPreparadoRef = useRef<Promise<void> | null>(null);
  // Para la salud de cada minuto (llamada_salud.datos): cuánto tardó cada
  // «prender el micrófono» desde el toque, y cuánto tardó la entrada a la sala.
  const tiemposMicRef = useRef<number[]>([]);
  const tiempoEntrarRef = useRef<number | null>(null);
  // Quién hace de verdad cada cosa (se fijan más abajo, cuando existen
  // `reapplyNC` y compañía; por ref para no depender del orden).
  const aplicarMicRef = useRef<(prender: boolean) => Promise<void>>(async () => {});
  const alFallarMicRef = useRef<(err: unknown) => void>(() => {});
  const prepararMicroCalladoRef = useRef<(room: Room, audioDeviceId?: string) => Promise<void>>(async () => {});
  const prepararMicroCallado = (room: Room, audioDeviceId?: string) => prepararMicroCalladoRef.current(room, audioDeviceId);
  const [interruptorMic] = useState(() => crearInterruptorDeMicro({
    real: () => !!roomRef.current?.localParticipant.isMicrophoneEnabled,
    aplicar: (prender) => aplicarMicRef.current(prender),
    mostrar: (prendido, enCamino) => { setIsMicOn(prendido); setMicEnCamino(enCamino); },
    alFallar: (err) => alFallarMicRef.current(err),
    alMedirPrendido: (ms) => { if (tiemposMicRef.current.length < 20) tiemposMicRef.current.push(ms); },
  }));
  const interruptorMicRef = useRef(interruptorMic);
  const [isCamOn, setIsCamOn] = useState(true);
  // CÁMARA QUE SE CAE O NO PRENDE (19/11/2026, lib/falloDeCamara.ts): la causa
  // para el cartel, si la persona la quiere prendida, y el vigilante.
  const [falloDeCamara, setFalloDeCamara] = useState<CausaFalloCamara | null>(null);
  const falloDeCamaraRef = useRef<CausaFalloCamara | null>(null);
  falloDeCamaraRef.current = falloDeCamara;
  const quiereCamaraRef = useRef(false);
  // Cómo estaban cámara y micrófono al cortarse la sala, hasta terminar de volver.
  const vueltaRef = useRef<VueltaDeCaida | null>(null);
  const isMicOnRef = useRef(isMicOn);
  isMicOnRef.current = isMicOn;
  const vigilanteCamaraRef = useRef<EstadoVigilanteCamara>(VIGILANTE_CAMARA_INICIAL);
  const ultimoErrorCamaraRef = useRef<unknown>(null);
  const falloCamaraParaSaludRef = useRef<CausaFalloCamara | null>(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  // «Preparando…» desde el toque hasta que la pantalla sale o se cancela
  // (Alvaro, 03/12/2026: «se tarda un rato, parece como si se hubiera trabado»).
  const [preparandoPantalla, setPreparandoPantalla] = useState(false);
  const preparandoPantallaRef = useRef(false);
  // Quién apaga la cancelación de ruido si el filtro deja de funcionar andando
  // (se fija más abajo, cuando existe `apagarNCPorFallo`; acá va por ref para
  // que los tres lugares que crean el procesador no dependan del orden).
  const alFallarNCRef = useRef<(motivo: string) => void>(() => {});
  // El micrófono CRUDO: si el sistema lo silencia (otro programa lo tomó, cambió
  // el dispositivo, empezó una captura de audio del sistema al compartir
  // pantalla) el track queda `muted` y nadie te oye, con la publicación en
  // verde. Antes no se avisaba; ahora sí, para que la persona apague y prenda.
  const micVigiladoRef = useRef<MediaStreamTrack | null>(null);
  // Volver a pedir el micrófono al sistema. Se guarda en un ref porque el
  // vigilante se declara antes que `reapplyNC` y que las preferencias.
  const repararMicroRef = useRef<(automatica?: boolean) => Promise<void>>(async () => {});
  // Cuándo quedó callado este micrófono (Date.now()); 0 = está hablando. Lo
  // sella tanto silenciarse uno mismo como que lo silencie un supervisor.
  const meSilencieYoRef = useRef(0);
  // El vigilante del saliente. Se declara acá arriba —con los demás refs— para
  // que el intervalo de `connect` lo pueda llamar sin usarlo antes de definirlo.
  const vigilarSalidaDelMicroRef = useRef<(alVolver?: boolean) => void>(() => {});
  const dejarDeVigilarMicroRef = useRef<(() => void) | null>(null);
  const vigilarMicro = useCallback((room: Room) => {
    if (roomRef.current !== room) return;
    const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
      (p) => p.source === Track.Source.Microphone,
    );
    // ⚠️ LA PISTA CRUDA, NO LA PROCESADA. Con la cancelación de ruido puesta
    // —que viene PRENDIDA por defecto— `mediaStreamTrack` devuelve la salida del
    // filtro, y esa la fabricamos nosotros: nunca emite `mute` ni `ended`. O sea
    // que este vigilante, tal como se escribió el 11/09, estaba sordo en la
    // configuración normal. Los eventos del sistema llegan a la pista de entrada.
    const conProcesador = micPub?.track as unknown as { _mediaStreamTrack?: MediaStreamTrack } | undefined;
    const t = conProcesador?._mediaStreamTrack ?? micPub?.track?.mediaStreamTrack;
    if (!t || micVigiladoRef.current === t) return;
    dejarDeVigilarMicroRef.current?.();
    micVigiladoRef.current = t;
    const alSilenciar = () => {
      toast.warning(traducir("shared.call.micStopped"), {
        id: "mic-mudo",
        description: traducir("shared.call.micStoppedDesc"),
        duration: 12000,
      });
    };
    const alReanudar = () => toast.dismiss("mic-mudo");
    const alTerminar = () => {
      toast.error(traducir("shared.call.micDisconnected"), {
        id: "mic-mudo",
        description: traducir("shared.call.micDisconnectedDesc"),
        duration: 15000,
      });
    };
    t.addEventListener("mute", alSilenciar);
    t.addEventListener("unmute", alReanudar);
    t.addEventListener("ended", alTerminar);
    // ── Y EL AVISO QUE DE VERDAD IMPORTA ────────────────────────────────────
    //
    // Cuando la pista cruda queda silenciada por el sistema, LiveKit espera 5 s
    // y PAUSA EL ENVÍO: le pone `null` al emisor, así que deja de mandar un solo
    // paquete. Pero no toca `isMuted`, y el botón del micrófono se dibuja con
    // eso: queda VERDE mientras nadie la oye. Es exactamente lo que describió
    // Andrea. Y apagar y prender el micro NO lo cura (con la publicación viva,
    // LiveKit solo hace `unmute()` y deja el emisor vacío); lo único que lo cura
    // es volver a pedir el dispositivo, que es lo que hace el botón de acá.
    const pista = micPub?.track as LocalAudioTrack | undefined;
    const sePuedeReparar = () => roomRef.current === room && micVigiladoRef.current === t &&
      room.localParticipant.isMicrophoneEnabled && !micPub?.isMuted && !pista?.isMuted;
    const alPausarEnvio = () => {
      if (!sePuedeReparar()) return;
      toast.error(traducir("shared.call.notHeard"), {
        id: ID_AVISO_MIC_SIN_SALIDA,
        description: traducir("shared.call.notHeardDesc"),
        duration: Infinity,
        action: {
          label: traducir("shared.call.repair"),
          onClick: () => { if (sePuedeReparar()) void repararMicroRef.current(); },
        },
      });
    };
    const alReanudarEnvio = () => toast.dismiss(ID_AVISO_MIC_SIN_SALIDA);
    pista?.on(TrackEvent.UpstreamPaused, alPausarEnvio);
    pista?.on(TrackEvent.UpstreamResumed, alReanudarEnvio);
    dejarDeVigilarMicroRef.current = () => {
      t.removeEventListener?.("mute", alSilenciar);
      t.removeEventListener?.("unmute", alReanudar);
      t.removeEventListener?.("ended", alTerminar);
      pista?.off?.(TrackEvent.UpstreamPaused, alPausarEnvio);
      pista?.off?.(TrackEvent.UpstreamResumed, alReanudarEnvio);
      micVigiladoRef.current = null;
      toast.dismiss("mic-mudo");
      toast.dismiss(ID_AVISO_MIC_SIN_SALIDA);
    };
  }, []);
  // El fondo al que el hook tuvo que caerse por su cuenta (hoy solo "none",
  // cuando la imagen ya no existe). La UI dibuja su propio estado, así que sin
  // esto el botón se quedaba encendido sobre una cámara sin fondo.
  const [fondoCorregido, setFondoCorregido] = useState<BackgroundEffect | null>(null);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isReconnecting, setIsReconnecting] = useState(false);
  // El equipo se durmió (lib/equipoDormido.ts): no se vuelve solo a la sala, se
  // espera a la persona. La vista lo usa para el cartel y para el reloj.
  const [equipoDormido, setEquipoDormido] = useState(false);
  // «Tu internet está débil» (lib/internetDebil.ts): solo un aviso, no apaga nada.
  const [internetDebil, setInternetDebil] = useState(false);

  // ── Re-entrada automática tras una caída (ver conexionSala.ts) ───────────
  // La decisión del 29/09 dejó, tras la caída, un cartel con un botón manual
  // para volver. La queja del equipo (14/10: «estás hablando y se cae») es que
  // ese botón lo aprieta un humano. Ahora, si fueUnaCaida(razón) —ni salir a
  // propósito, ni otra pestaña, ni expulsión—, se vuelve a entrar solo con
  // token nuevo: hasta 10 intentos en unos 2 minutos (conexionSala.ts,
  // ESPERAS_DE_REENTRADA_MS), en el acto si vuelve la red. El cartel sigue
  // existiendo: se ve durante el intento y se queda, con su botón, solo si
  // todos fallan.
  const ultimaConexionRef = useRef<{ roomName: string; participantName: string; isAdmin: boolean; options: ConnectOptions } | null>(null);
  const reentradasRef = useRef(0);
  // Un único dueño del aviso de red y del reloj de la reentrada pendiente.
  const esperaDeRedRef = useRef<(() => void) | null>(null);
  // Las escuchas de «la persona volvió» tras dormirse el equipo, y quién las pone.
  const esperaDeLaPersonaRef = useRef<(() => void) | null>(null);
  const esperarALaPersonaRef = useRef<(razon?: DisconnectReason | null) => void>(() => {});
  const programarReentradaRef = useRef<(razon?: DisconnectReason | null) => void>(() => {});

  // Telemetría de cortes (tabla llamada_cortes): cada parpadeo y cada caída
  // queda con su motivo, para saber si el cuello es el servidor, la red o la
  // app. Fuego y olvido, con catch: la telemetría jamás rompe una llamada.
  // El tipo angosto es porque la tabla es más nueva que los tipos generados
  // de Supabase (mismo idioma que ClienteQueEscribe en admin-user-actions).
  type InsertaCorte = (tabla: "llamada_cortes") => {
    insert: (fila: { sala: string | null; fase: string; motivo: string | null; contexto: Record<string, unknown> | null }) =>
      PromiseLike<{ error: { message: string } | null }>;
  };
  // La última muestra de salud (saludDeLlamada.ts) viaja con cada corte: así el
  // corte dice si en ese momento el computador no daba, el internet no subía o
  // la pestaña estaba dormida.
  const ultimaMuestraRef = useRef<MuestraDeLlamada | null>(null);
  const pararMuestreoRef = useRef<(() => void) | null>(null);
  // El destino de la telemetría de la ÚLTIMA conexión (invitado de afuera: por
  // meet-guest). No se borra al colgar: el corte de la salida llega después.
  const telemetriaRef = useRef<DestinoDeTelemetria | null>(null);
  const anotarCorte = useCallback((fase: string, sala?: string | null, razon?: DisconnectReason | number | null, extra?: Record<string, unknown>) => {
    try {
      const motivo = razon == null
        ? null
        : ((DisconnectReason as unknown as Record<number, string>)[razon as number] ?? String(razon));
      // Un corte con el equipo recién despierto no es una caída de la llamada:
      // va con su propia fase, que las métricas de caídas no cuentan.
      const sueno = vigiaDelSueno().durmioHacePoco();
      const contexto = {
        ...(ultimaMuestraRef.current ?? {}), vis_ahora: document.visibilityState, en_linea: navigator.onLine,
        ...(sueno ? { dormido_s: Math.round(sueno.ms / 1000) } : {}), ...(extra ?? {}),
      };
      const fila = { sala: sala ?? null, fase: faseSegunSueno(fase, !!sueno), motivo, contexto };
      if (telemetriaRef.current) {
        telemetriaRef.current.corte(fila);
        return;
      }
      // «Tu internet se está cortando seguido» (lib/caidasSeguidas.ts): la cuenta
      // la lleva el navegador, así sirve aunque el insert de abajo no llegue.
      // Al invitado de afuera (rama de arriba) no: la guía pide cuenta de Maven.
      registrarCorteParaElAviso(fila.fase);
      void (supabase.from as unknown as InsertaCorte)("llamada_cortes")
        .insert(fila)
        .then(({ error }) => { if (error) console.warn("[llamada_cortes]", error.message); });
    } catch { /* sin telemetría, pero con llamada */ }
  }, []);

  type InsertaSalud = (tabla: "llamada_salud") => {
    insert: (fila: { sala: string; datos: MuestraDeLlamada & MemoriaDelEquipo & { ahorro: boolean; liviano?: boolean; nc: EstadoNC; nc_info?: Partial<InfoNC> & { ruido_usuario: "si" | "no" }; prueba?: PruebaDeRed; perfil_cam: PerfilDeCamara; transporte: Transporte | null; trabas?: Traba[]; audio?: AudioDeLaMuestra; cam_fallo?: CausaFalloCamara; mic_ms?: number[]; entrar_ms?: number } }) =>
      PromiseLike<{ error: { message: string } | null }>;
  };
  // Si el componente se desmonta sin colgar, el reloj de muestras no queda vivo.
  useEffect(() => () => { pararMuestreoRef.current?.(); }, []);
  // El modo ahorro de la llamada vigente (lo lee también toggleScreenShare para
  // elegir el perfil de la pantalla).
  const ahorroRef = useRef<EstadoAhorro>(AHORRO_INICIAL);
  // Modo liviano por trabas (lib/equipoForzado.ts, 30/11/2026).
  const forzadoRef = useRef<EstadoForzado>(FORZADO_INICIAL);
  const prioridadVozRef = useRef(PRIORIDAD_VOZ_INICIAL);
  // La última prueba de velocidad real (lib/pruebaDeRed.ts) y cuándo toca la
  // próxima. Viven por pestaña, no por conexión: una re-entrada tras una caída o
  // un cambio de sala dentro de la media hora no vuelve a medir.
  const ultimaPruebaRef = useRef<{ resultado: PruebaDeRed; at: number } | null>(null);
  const proximaPruebaRef = useRef<number | null>(null);
  const pruebaEnCursoRef = useRef(false);
  // El perfil de la CÁMARA (lib/perfilDeCamara.ts) de la llamada vigente y quién
  // lo aplica sobre el emisor de la cámara. Lo fija iniciarMuestreo en cada
  // conexión; lo llama también la publicación de la cámara (LocalTrackPublished).
  const perfilCamaraRef = useRef<EstadoCamara>(CAMARA_INICIAL);
  const aplicarCamaraRef = useRef<(() => Promise<void>) | null>(null);
  /** Lo último que se sabe del internet de subida de esta persona. */
  const senalesDeSubida = useCallback((muestra: MuestraDeLlamada | null): SenalesDeSubida => {
    const prueba = ultimaPruebaRef.current;
    return {
      prueba: prueba ? { subida_mbps: prueba.resultado.subida_mbps, edadMs: Date.now() - prueba.at } : null,
      ahorroActivo: ahorroRef.current.activo,
      limiteCam: muestra?.limite_cam ?? null,
      limitePant: muestra?.limite_pant ?? null,
      equipoFlojo: modoLivianoActivo(),
    };
  }, []);
  // Sala de Cowork del participante: solo el audio de los compañeros, no su
  // video (lib/videoAjeno.ts). Lo fija connect() para la conexión vigente.
  const soloAudioRef = useRef(false);
  /** Corre la prueba de velocidad con la sesión de la persona. Nunca tira. */
  const correrPruebaDeRed = useCallback(async (signal: AbortSignal): Promise<PruebaDeRed | null> => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token || signal.aborted) return null;
      return await medirRed({
        url: `${SUPABASE_URL}/functions/v1/prueba-de-red`,
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}` },
        signal,
      });
    } catch {
      return null;
    }
  }, []);

  /** Mide la llamada una vez por minuto (y una a los 15 s de entrar). */
  const iniciarMuestreo = useCallback((room: Room) => {
    pararMuestreoRef.current?.();
    const retraso = medirRetraso();
    const trabas = medirTrabas();
    let detenido = false;
    let muestreando = false;
    let pruebaDeLaSala: AbortController | null = null;
    const sigueVigente = () => !detenido && roomRef.current === room && room.state === ConnectionState.Connected;
    const cancelarPrueba = () => pruebaDeLaSala?.abort();
    const alCambiarConexion = (estado: ConnectionState) => { if (estado !== ConnectionState.Connected) cancelarPrueba(); };
    const alOcultar = () => { if (document.visibilityState !== "visible") cancelarPrueba(); };
    room.on(RoomEvent.ConnectionStateChanged, alCambiarConexion);
    window.addEventListener("offline", cancelarPrueba);
    document.addEventListener("visibilitychange", alOcultar);
    // El audio del minuto (lib/audioDeLlamada.ts): lo acumulado en la muestra anterior.
    let contadoresAudio: ContadoresDeAudio | null = null;
    // Modo ahorro (lib/modoAhorro.ts): con la subida lenta, cámara en calidad
    // media y pantalla a 5 cuadros por segundo, solo para esta persona.
    ahorroRef.current = AHORRO_INICIAL;
    prioridadVozRef.current = PRIORIDAD_VOZ_INICIAL;
    let ahorroAvisado = false;
    // La prueba de velocidad real, solo en las salas de Cowork.
    const conPrueba = salaConPrueba(room.name);
    const originales = new WeakMap<RTCRtpSender, Array<{ maxFramerate?: number; maxBitrate?: number }>>();
    // La CÁMARA ya no se toca aquí: la maneja su perfil (lib/perfilDeCamara.ts),
    // que cuenta el modo ahorro como una de sus señales. Antes el ahorro apagaba
    // la capa de 720p con setPublishingQuality, pero dynacast la volvía a prender
    // en cuanto alguien la pedía, y la de 360p que quedaba no tenía tope.
    let aplicandoAhorro = false;
    const aplicarAhorro = async () => {
      if (!sigueVigente() || aplicandoAhorro) return;
      aplicandoAhorro = true;
      try {
        const activo = ahorroRef.current.activo || prioridadVozRef.current.activa;
        const sender = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.sender;
        if (!sender) return;
        const params = sender.getParameters();
        if (!params.encodings?.length) return;
        const topesActuales = params.encodings.map(copiarTopes);
        if (activo) {
          if (!originales.has(sender)) {
            originales.set(sender, params.encodings.map((e) => ({ maxFramerate: e.maxFramerate, maxBitrate: e.maxBitrate })));
          }
          for (const e of params.encodings) {
            e.maxFramerate = Math.min(e.maxFramerate ?? 30, PANTALLA_AHORRO.maxFramerate);
            e.maxBitrate = Math.min(e.maxBitrate ?? PANTALLA_AHORRO.maxBitrate, PANTALLA_AHORRO.maxBitrate);
          }
        } else {
          const antes = originales.get(sender);
          if (!antes) return;
          params.encodings.forEach((e, i) => {
            if (antes[i]?.maxFramerate === undefined) delete e.maxFramerate; else e.maxFramerate = antes[i].maxFramerate;
            if (antes[i]?.maxBitrate === undefined) delete e.maxBitrate; else e.maxBitrate = antes[i].maxBitrate;
          });
        }
        if (params.encodings.some((e, i) =>
          e.maxFramerate !== topesActuales[i].maxFramerate || e.maxBitrate !== topesActuales[i].maxBitrate,
        )) await sender.setParameters(params);
        if (!activo) originales.delete(sender);
      } catch { /* ajustar la calidad jamás rompe la llamada */ }
      finally { aplicandoAhorro = false; }
    };
    // La cámara según el internet de subida (lib/perfilDeCamara.ts). Se aplica EN
    // VIVO sobre el emisor (sender.setParameters), sin volver a publicar: en
    // liviano se topan las capas (arriba 360p@15 y 350 kbps); al volver al normal
    // se dejan exactamente como estaban. Si no hay nada distinto, no se llama.
    perfilCamaraRef.current = CAMARA_INICIAL;
    const originalesCam = new WeakMap<RTCRtpSender, TopeDeCodificacion[]>();
    // El HD es el perfil inicial; la subida limitada de forma sostenida o
    // un transporte restringido aplican el tope liviano durante la llamada.
    const camaraLiviana = () => prioridadVozRef.current.activa
      || (perfilCamaraRef.current.perfil === "liviano" && !camaraEnHD(room.name))
      || porRedBloqueada();
    let aplicandoCamara = false;
    const aplicarCamara = async () => {
      if (!sigueVigente() || aplicandoCamara) return;
      aplicandoCamara = true;
      try {
        const pista = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
        const sender = pista?.sender;
        if (!pista || !sender) return;
        const params = sender.getParameters();
        if (!params.encodings?.length) return;
        const liviano = camaraLiviana();
        // En Cowork también el normal va topado: todo en vivo, a 10 fps
        // (perfilDeCamara.ts, CAMARA_COWORK). Fuera de Cowork, el normal es el de siempre.
        if (liviano || conPrueba) {
          let antes = originalesCam.get(sender);
          if (!antes) {
            antes = params.encodings.map(copiarTopes);
            originalesCam.set(sender, antes);
          }
          // El alto REAL de lo que entra al codificador (720 normalmente, 540 con
          // fondo virtual): de ahí sale cuánto achicar cada capa.
          const ajustes = pista.mediaStreamTrack?.getSettings?.();
          const ladoCorto = ajustes?.width && ajustes?.height
            ? Math.min(ajustes.width, ajustes.height)
            : pista.dimensions ? Math.min(pista.dimensions.width, pista.dimensions.height) : null;
          const topes = liviano ? topesLivianos(antes, ladoCorto, conPrueba) : topesDeCowork(antes);
          if (!escribirTopes(params.encodings, topes)) return;
        } else {
          const antes = originalesCam.get(sender);
          if (!antes) return;
          if (!escribirTopes(params.encodings, antes)) {
            originalesCam.delete(sender);
            return;
          }
        }
        await sender.setParameters(params);
        if (!liviano && !conPrueba) originalesCam.delete(sender);
      } catch { /* ajustar la calidad jamás rompe la llamada */ }
      finally { aplicandoCamara = false; }
    };
    aplicarCamaraRef.current = aplicarCamara;
    const leer = async (fuente: Track.Source): Promise<LecturaDePista | null> => {
      const pista = room.localParticipant.getTrackPublication(fuente)?.track;
      if (!pista) return null;
      const reporte = await pista.getRTCStatsReport().catch(() => undefined);
      return reporte ? leerReporte(reporte.values() as Iterable<Record<string, unknown>>) : null;
    };
    let vueltaRegiones = 0;
    const tomar = async () => {
      if (!sigueVigente() || muestreando) return;
      muestreando = true;
      try {
        const [cam, pant, mic] = await Promise.all([
          leer(Track.Source.Camera), leer(Track.Source.ScreenShare), leer(Track.Source.Microphone),
        ]);
        const muestra = armarMuestra({
          vis: document.visibilityState,
          calidad: mapConnectionQuality(room.localParticipant.connectionQuality),
          cam, pant, mic, lag_ms: retraso.leer(),
        });
        const trabasDelMinuto = trabas.leer();
        // Si la página se traba seguido, la llamada entra sola en modo liviano.
        forzadoRef.current = siguienteForzado(forzadoRef.current, { lag_ms: muestra.lag_ms, trabas: trabasDelMinuto.length });
        marcarLivianoPorTrabas(forzadoRef.current.activo);
        // El sonido (18/11/2026): si la escuchan y si ella escucha bien.
        let audio: AudioDeLaMuestra | undefined;
        try {
          const micPub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
          const micReporte = micPub?.track ? await micPub.track.getRTCStatsReport().catch(() => undefined) : undefined;
          const recibido: Record<string, { ocultas: number; recibidas: number }> = {};
          for (const p of room.remoteParticipants.values()) {
            for (const pub of p.audioTrackPublications.values()) {
              const receptor = pub.track?.receiver;
              if (!receptor) continue;
              const r = await receptor.getStats().catch(() => undefined);
              const l = r ? leerAudioRecibido(r.values() as Iterable<Record<string, unknown>>) : null;
              if (l) recibido[pub.trackSid] = l;
            }
          }
          const armado = armarAudio({
            abierto: !!micPub?.track && !micPub.isMuted,
            crudoMudo: micVigiladoRef.current?.muted === true || micVigiladoRef.current?.readyState === "ended",
            mic: micReporte ? leerMicrofono(micReporte.values() as Iterable<Record<string, unknown>>) : null,
            recibido,
            antes: contadoresAudio,
          });
          contadoresAudio = armado.contadores;
          audio = armado.audio;
        } catch { /* sin audio en la muestra, pero con llamada */ }
        if (!sigueVigente()) return;
        ultimaMuestraRef.current = muestra;
        marcarLlamadaEnCurso(room.name); // la marca de «sigue viva» se renueva
        // Si la cancelación de ruido está corriendo de verdad (lib/estadoNC.ts).
        const nc = leerEstadoNC(room);
        setEstadoNC(nc);
        // Qué filtro corre y por qué no DeepFilterNet (19/11/2026: para medir la regla por equipo).
        const ncInfo = leerInfoNC(room);
        // La prueba de velocidad (al entrar y cada 30 min). Las estadísticas de
        // arriba ya se leyeron, así que la prueba no ensucia esta muestra; el
        // resultado viaja en ella. Pestaña oculta o llamada reconectando: no.
        let prueba: PruebaDeRed | undefined;
        // No disputar ancho de banda a la voz si ya hay congestión.
        if (conPrueba && !prioridadVozRef.current.activa && navigator.onLine !== false && tocaProbar({
          proximaMs: proximaPruebaRef.current,
          ahora: Date.now(),
          visible: document.visibilityState === "visible",
          conectada: room.state === ConnectionState.Connected,
          enCurso: pruebaEnCursoRef.current,
        })) {
          pruebaEnCursoRef.current = true;
          const control = new AbortController();
          pruebaDeLaSala = control;
          try {
            const r = await correrPruebaDeRed(control.signal);
            if (control.signal.aborted || !sigueVigente()) return;
            if (r && (r.subida_mbps !== null || r.bajada_mbps !== null)) {
              prueba = r;
              ultimaPruebaRef.current = { resultado: r, at: Date.now() };
              proximaPruebaRef.current = Date.now() + PRUEBA_CADA_MS;
            } else {
              proximaPruebaRef.current = Date.now() + REINTENTO_TRAS_FALLO_MS;
            }
          } finally {
            pruebaEnCursoRef.current = false;
            if (pruebaDeLaSala === control) pruebaDeLaSala = null;
          }
        }
        if (!sigueVigente()) return;
        const estabaEnAhorro = ahorroRef.current.activo;
        // La prueba de velocidad vale una hora: mientras diga que la subida es
        // floja, el ahorro sigue (no se apaga porque la llamada ya use poco).
        const ultima = ultimaPruebaRef.current;
        const pruebaVigente = ultima && Date.now() - ultima.at <= PRUEBA_VIGENTE_MS ? ultima.resultado : null;
        ahorroRef.current = ahorroPorPrueba(siguienteAhorro(ahorroRef.current, muestra), pruebaVigente?.subida_mbps ?? null);
        const ahorro = ahorroRef.current;
        // Prendido se vuelve a aplicar cada minuto: LiveKit puede reponer capas.
        if (ahorro.activo || estabaEnAhorro) void aplicarAhorro();
        if (ahorro.activo && !estabaEnAhorro && !ahorroAvisado) {
          ahorroAvisado = true;
          toast(traducir("shared.call.ahorroTitulo"), { description: traducir("shared.call.ahorroDesc"), duration: 10_000 });
        }
        // La cámara se vuelve a decidir con cada muestra: aquí mismo acaban de
        // llegar la prueba de velocidad (si tocaba) y el modo ahorro. Bajar es
        // inmediato; volver al normal pide 5 minutos sin señales malas. Liviana
        // se vuelve a aplicar cada minuto (no cuesta nada si ya está puesta).
        const perfilCamAntes = perfilCamaraRef.current.perfil;
        perfilCamaraRef.current = siguientePerfilDeCamara(perfilCamaraRef.current, senalesDeSubida(muestra));
        const perfilCam = perfilCamaraRef.current.perfil;
        if (perfilCam !== perfilCamAntes) console.info(`[LiveKit] cámara: perfil ${perfilCam}`);
        if (conPrueba || perfilCam === "liviano" || perfilCamAntes === "liviano" || porRedBloqueada()) void aplicarCamara();
        const memoria = await leerMemoria();
        // Cada 10 minutos: qué tan lejos queda cada servidor de llamadas (lib/pingRegiones.ts).
        if (!sigueVigente()) return;
        let regiones: Record<string, number | null> | null = null;
        if (vueltaRegiones++ % MEDIR_REGIONES_CADA === 0 && !prioridadVozRef.current.activa
          && navigator.onLine !== false && document.visibilityState === "visible") {
          // Usa la misma cancelación que la prueba de velocidad. No dejar
          // consultas de otra sala al salir, cambiar de red o reconectar.
          const control = new AbortController();
          pruebaDeLaSala = control;
          try {
            const medidas = await medirRegiones(undefined, control.signal);
            if (!control.signal.aborted) regiones = medidas;
          } finally {
            if (pruebaDeLaSala === control) pruebaDeLaSala = null;
          }
        }
        if (!sigueVigente()) return;
        const perfilCamEfectivo: PerfilDeCamara = camaraLiviana() ? "liviano" : "normal";
        const filaDeSalud = { sala: room.name, datos: { ...muestra, ...memoria, ahorro: ahorro.activo || prioridadVozRef.current.activa, nc, nc_info: { ...(ncInfo ?? {}), ruido_usuario: ncUsuarioRef.current ? "si" as const : "no" as const }, perfil_cam: perfilCamEfectivo, liviano: modoLivianoActivo(), transporte: transporteDeLaLlamada(), ...(prueba ? { prueba } : {}), ...(trabasDelMinuto.length ? { trabas: trabasDelMinuto } : {}), ...(audio ? { audio } : {}), ...(regiones ? { regiones } : {}), ...(falloCamaraParaSaludRef.current ? { cam_fallo: falloCamaraParaSaludRef.current } : {}), ...(tiemposMicRef.current.length ? { mic_ms: tiemposMicRef.current.slice(0, 20) } : {}), ...(tiempoEntrarRef.current != null ? { entrar_ms: tiempoEntrarRef.current } : {}) } };
        falloCamaraParaSaludRef.current = null;
        // Los tiempos viajan UNA vez: en la muestra del minuto en que pasaron.
        tiemposMicRef.current = [];
        tiempoEntrarRef.current = null;
        if (telemetriaRef.current) telemetriaRef.current.salud(filaDeSalud);
        else void (supabase.from as unknown as InsertaSalud)("llamada_salud")
          .insert(filaDeSalud)
          .then(({ error }) => { if (error) console.warn("[llamada_salud]", error.message); });
      } catch { /* medir jamás rompe la llamada */ }
      finally { muestreando = false; }
    };
    // En todas las salas, adaptar el video en segundos sin aumentar
    // las muestras que se guardan en el servidor ni iniciar una prueba de red.
    let midiendoVoz = false;
    const adaptarPorVoz = async () => {
      if (!sigueVigente() || midiendoVoz) return;
      midiendoVoz = true;
      try {
        const fuentes = [Track.Source.Camera, Track.Source.ScreenShare].filter((fuente) => {
          const publicacion = room.localParticipant.getTrackPublication(fuente);
          return publicacion?.track && !publicacion.isMuted;
        });
        if (!fuentes.length && !prioridadVozRef.current.activa) return;
        const resultados = await Promise.all([...fuentes, Track.Source.Microphone].map(leer));
        if (!sigueVigente()) return;
        const antes = prioridadVozRef.current;
        const lecturas = resultados.filter((pista): pista is LecturaDePista => pista !== null);
        prioridadVozRef.current = siguientePrioridadVoz(antes, lecturas, Date.now());
        const camara = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track?.sender;
        const pantalla = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.sender;
        const activa = prioridadVozRef.current.activa;
        if (activa && !antes.activa) cancelarPrueba();
        // Cowork mantiene sus propios topes normales. Al recuperarse se
        // vuelven a aplicar una sola vez y se conserva el ahorro si sigue activo.
        if (conPrueba && !activa && !antes.activa) return;
        await Promise.all([
          activa || (camara && originalesCam.has(camara)) ? aplicarCamara() : undefined,
          activa || (pantalla && originales.has(pantalla)) ? aplicarAhorro() : undefined,
        ]);
      } catch { /* la llamada continúa si faltan estadísticas */ }
      finally { midiendoVoz = false; }
    };
    const vigiaVoz = repetirConRelojFirme(() => { void adaptarPorVoz(); }, MEDIR_PRIORIDAD_VOZ_MS);
    const primera = window.setTimeout(() => { void tomar(); }, 15_000);
    const cada = window.setInterval(() => { void tomar(); }, MUESTRA_CADA_MS);
    // «Tu internet está débil» (lib/internetDebil.ts). Cada 2 s se mira si la
    // llamada está caída de verdad (reconectando o en LOST). El codificador
    // limitado por ancho de banda y el bajón a POOR ya NO cuentan (18 y
    // 19/11/2026: hacían saltar el aviso a cada rato). Solo un aviso: no se
    // apaga nada.
    let debil = DEBIL_INICIAL;
    setInternetDebil(false);
    const vigiaDebil = window.setInterval(() => {
      void (async () => {
        try {
          if (roomRef.current !== room) return;
          const mala = llamadaCaida(room.state, room.localParticipant.connectionQuality);
          debil = siguienteDebil(debil, mala, Date.now());
          setInternetDebil(debil.mostrando);
        } catch { /* avisar jamás rompe la llamada */ }
      })();
    }, MIRAR_DEBIL_CADA_MS);
    // Por dónde viaja la llamada (lib/redBloqueada.ts): UDP o TCP. Si pasa a
    // TCP, la cámara propia se topa en el acto (aplicarCamara) y la vista pide
    // las ajenas en la capa media. Se lee del emisor del micrófono (o de la
    // cámara, o de lo primero que se reciba): todos comparten el transporte.
    anotarTransporte(null);
    const mirarTransporte = async () => {
      try {
        if (roomRef.current !== room || room.state !== ConnectionState.Connected) return;
        let reporte: RTCStatsReport | undefined;
        for (const fuente of [Track.Source.Microphone, Track.Source.Camera]) {
          const pista = room.localParticipant.getTrackPublication(fuente)?.track;
          reporte = pista ? await pista.getRTCStatsReport().catch(() => undefined) : undefined;
          if (reporte) break;
        }
        if (!reporte) {
          for (const p of room.remoteParticipants.values()) {
            const receptor = [...p.trackPublications.values()].find((pub) => pub.track?.receiver)?.track?.receiver;
            if (receptor) { reporte = await receptor.getStats().catch(() => undefined); break; }
          }
        }
        if (!reporte || roomRef.current !== room) return;
        const t: Transporte | null = leerTransporte(reporte.values() as Iterable<Record<string, unknown>>);
        if (t === null) return;
        if (anotarTransporte(t)) {
          console.info(`[LiveKit] transporte ${t}`);
          void aplicarCamara();
        }
      } catch { /* mirar jamás rompe la llamada */ }
    };
    const primeraMirada = window.setTimeout(() => { void mirarTransporte(); }, PRIMERA_MIRADA_MS);
    const vigiaTransporte = window.setInterval(() => { void mirarTransporte(); }, MIRAR_TRANSPORTE_CADA_MS);
    pararMuestreoRef.current = () => {
      detenido = true;
      cancelarPrueba();
      room.off(RoomEvent.ConnectionStateChanged, alCambiarConexion);
      window.removeEventListener("offline", cancelarPrueba);
      document.removeEventListener("visibilitychange", alOcultar);
      window.clearTimeout(primera);
      window.clearInterval(cada);
      vigiaVoz();
      prioridadVozRef.current = PRIORIDAD_VOZ_INICIAL;
      window.clearTimeout(primeraMirada);
      window.clearInterval(vigiaTransporte);
      anotarTransporte(null);
      window.clearInterval(vigiaDebil);
      setInternetDebil(false);
      retraso.parar();
      trabas.parar();
      if (aplicarCamaraRef.current === aplicarCamara) aplicarCamaraRef.current = null;
      pararMuestreoRef.current = null;
    };
  }, [senalesDeSubida, correrPruebaDeRed]);
  // Nos sacaron porque esta misma cuenta entró desde otra pestaña o equipo.
  // Va aparte de `error` a propósito: no se rompió nada, y sobre todo NO se
  // reintenta — reintentar es lo que arma la pelea infinita entre las dos.
  const [otraPestanaTomoLaSesion, setOtraPestanaTomoLaSesion] = useState(false);
  // Y desde dónde sigue la persona (la app, otra ventana, otra pestaña): elige
  // el texto del cartel. Ver lib/sesionDuplicada.ts.
  const [quienTieneLaSalaAhora, setQuienTieneLaSala] = useState<QuienTieneLaSala | null>(null);
  // POR QUÉ nos soltó la sala la última vez. Sin esto no se distingue una caída
  // (red, servidor: hay que volver solos) de una salida a propósito (salió,
  // cambió de sala, la sacó el supervisor: NO se vuelve). Ver lib/conexionSala.
  const [razonDeSalida, setRazonDeSalida] = useState<DisconnectReason | null>(null);
  // Número del intento de conexión VIGENTE. `disconnect()` lo invalida. Sin esto,
  // un intento que todavía esperaba el token cuando se pidió otro creaba igual su
  // sala: quedaban DOS conexiones, y la huérfana publicaba el micrófono sin que
  // nadie pudiera silenciarla (el botón actuaba sobre la otra).
  const intentoRef = useRef(0);
  const handRaisedMap = useRef<Record<string, boolean>>({});
  const preferredDevicesRef = useRef<{
    audioDeviceId?: string;
    videoDeviceId?: string;
    audioOutputDeviceId?: string;
  }>({});
  const backgroundEffectRef = useRef<BackgroundEffect>("none");
  const bgLastAppliedEffectRef = useRef<BackgroundEffect>("none");
  const bgRequestedEffectRef = useRef<BackgroundEffect>("none");
  const bgApplyOpRef = useRef(0);
  const bgApplyQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const bgQueueInFlightRef = useRef(false);
  const bgFailureCooldownUntilRef = useRef(0);
  const bgReapplyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectingRef = useRef(false);
  const audioResumeCleanupRef = useRef<(() => void) | null>(null);
  /** Da de baja el desbloqueo de audio de esta Room (ver lib/audioDeLaLlamada). */
  const bajaDesbloqueoAudioRef = useRef<(() => void) | null>(null);
  // Track whether the initial background has been applied for this session
  const bgInitialApplyDoneRef = useRef(false);
  // Prevent automatic background restoration after reload/failure (user can re-enable manually)
  const skipAutoBackgroundRestoreRef = useRef(false);
  // Hide local camera tile while a background effect is being prepared for the current track.
  const holdLocalVideoUntilBackgroundRef = useRef(false);
  // Vigilante del freno de dibujado. Se pone en true desde una docena de
  // lugares y se apaga desde otros tantos; alcanza con que UN camino no lo
  // apague para que la vista local se quede en negro para siempre. En vez de
  // auditar los doce, se le pone vencimiento: si lleva mas de 6 s frenado, el
  // fondo ya no va a llegar y es mejor mostrar el video sin efecto que no
  // mostrar nada.
  const holdDesdeRef = useRef<number | null>(null);
  // Se rellena mas abajo, cuando `refreshParticipants` ya existe. Con una ref y
  // no con la funcion directa para no depender del orden de declaracion — eso
  // ya nos tumbo la pagina dos veces.
  const refreshParticipantsRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!holdLocalVideoUntilBackgroundRef.current) { holdDesdeRef.current = null; return; }
      if (holdDesdeRef.current === null) { holdDesdeRef.current = Date.now(); return; }
      if (Date.now() - holdDesdeRef.current > 6000) {
        holdLocalVideoUntilBackgroundRef.current = false;
        holdDesdeRef.current = null;
        refreshParticipantsRef.current?.();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);
  // ── Noise cancellation ──────────────────────────────────────────
  // Prendida por defecto para todos; desde el 19/11/2026 cada persona la puede
  // apagar con el interruptor del menú del micrófono (se guarda por navegador en
  // "maven.ruido"). `ncUsuarioRef` es lo que eligió la persona, `ncEnabledRef`
  // si se arma (lo que eligió y que el navegador la soporte) y `estadoNC` si de
  // verdad está corriendo (lib/estadoNC.ts): eso va en cada muestra de la
  // llamada y lo muestra Argos › Llamadas.
  const [estadoNC, setEstadoNC] = useState<EstadoNC>("sin_micro");
  const [ncActivada, setNcActivada] = useState<boolean>(() => loadNCPreference());
  const ncUsuarioRef = useRef<boolean>(ncActivada);
  const ncProcessorRef = useRef<NoiseSuppresionTrackProcessor | null>(null);
  const ncEnabledRef = useRef(false);
  // El aviso de «se apagó por fallo» sale UNA vez por llamada: como ahora se
  // reintenta en cada micrófono nuevo, sin esto un navegador que no puede
  // armarla avisaría en cada desmuteo.
  const ncFalloAvisadoRef = useRef(false);
  /** Lo que de verdad pasa con la cancelación de ruido del micrófono de esta sala. */
  const leerEstadoNC = useCallback((room: Room | null): EstadoNC => {
    const micPub = room
      ? Array.from(room.localParticipant.audioTrackPublications.values()).find((p) => p.source === Track.Source.Microphone)
      : undefined;
    const t = micPub?.track as (LocalAudioTrack & { getProcessor?: () => unknown }) | undefined;
    const proc = t?.getProcessor?.() as { motor?: "deepfilter+puerta" | "rnnoise+puerta" | "puerta" | null } | undefined;
    return estadoDeNC({ soportada: supportsNoiseSuppression(), hayMicro: !!t, motor: proc?.motor ?? null, deseada: ncUsuarioRef.current });
  }, []);
  /** Qué filtro corre y por qué (lib/noise-suppression-processor.ts › InfoNC), o null sin procesador. */
  const leerInfoNC = useCallback((room: Room | null): InfoNC | null => {
    const micPub = room
      ? Array.from(room.localParticipant.audioTrackPublications.values()).find((p) => p.source === Track.Source.Microphone)
      : undefined;
    const t = micPub?.track as (LocalAudioTrack & { getProcessor?: () => unknown }) | undefined;
    const proc = t?.getProcessor?.() as { info?: InfoNC | null } | undefined;
    return proc?.info ?? null;
  }, []);
  const refrescarEstadoNC = useCallback(() => {
    setEstadoNC(leerEstadoNC(roomRef.current));
  }, [leerEstadoNC]);

  const buildParticipant = useCallback((p: Participant, isLocal: boolean): LKParticipant => {
    const audioTrack = Array.from(p.audioTrackPublications.values()).find(
      (t) => t.source === Track.Source.Microphone
    );
    const videoTrack = Array.from(p.videoTrackPublications.values()).find(
      (t) => t.source === Track.Source.Camera
    );
    const screenTrack = Array.from(p.videoTrackPublications.values()).find(
      (t) => t.source === Track.Source.ScreenShare
    );

    const localParticipant = p as any;
    const micMuted = isLocal
      ? (typeof localParticipant.isMicrophoneEnabled === "boolean" ? !localParticipant.isMicrophoneEnabled : (audioTrack ? audioTrack.isMuted : true))
      : (audioTrack ? audioTrack.isMuted || !audioTrack.isSubscribed : true);

    const shouldHoldLocalVideo =
      isLocal && holdLocalVideoUntilBackgroundRef.current && backgroundEffectRef.current !== "none";

    // El estado REAL de la camara, sin el freno de dibujado.
    const camOffReal = isLocal
      ? (typeof localParticipant.isCameraEnabled === "boolean" ? !localParticipant.isCameraEnabled : (videoTrack ? videoTrack.isMuted : true))
      : (videoTrack ? videoTrack.isMuted || !videoTrack.isSubscribed : true);

    // `shouldHoldLocalVideo` es un freno de DIBUJADO: no mostrar el video crudo
    // antes de aplicar el fondo. Se propaga a `camOff` para que la vista local
    // no parpadee... y ahi estaba el problema: ese mismo `camOff` es el que
    // viaja al supervisor. Si el freno queda pegado —el fondo no termina de
    // aplicarse, la camara se reinicia, lo que sea— el supervisor ve "camara
    // apagada" y el supervisor de encuadre le reclama a alguien que se esta
    // viendo perfectamente. Le paso a Jhon probando, con su cara en pantalla.
    //
    // Se separan: `camOff` sigue gobernando el dibujado, `camOffReal` es lo que
    // se reporta. Un detalle de render no puede acusar a nadie.
    const camOff = shouldHoldLocalVideo ? true : camOffReal;

    const isScreenSharing = !!screenTrack && !screenTrack.isMuted;
    const hasCameraTrack = !!videoTrack?.track && !videoTrack.isMuted;
    const hasScreenTrack = !!screenTrack?.track && !screenTrack.isMuted;

    return {
      isCameraOffReal: camOffReal,
      sid: p.sid,
      identity: p.identity,
      name: p.name || p.identity,
      isSpeaking: p.isSpeaking,
      isMuted: micMuted,
      isCameraOff: camOff,
      isScreenSharing,
      isLocal,
      handRaised: handRaisedMap.current[p.identity] || false,
      reactions: [],
      connectionQuality: mapConnectionQuality(p.connectionQuality),
      hasVideoTrack: isScreenSharing ? hasScreenTrack : hasCameraTrack,
    };
  }, []);

  // ── Debounced participant refresh ──────────────────────────────
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearSyncInterval = useCallback(() => {
    if (syncIntervalRef.current) {
      clearInterval(syncIntervalRef.current);
      syncIntervalRef.current = null;
    }
  }, []);

  const clearBackgroundReapplyTimer = useCallback(() => {
    if (bgReapplyTimerRef.current) {
      clearTimeout(bgReapplyTimerRef.current);
      bgReapplyTimerRef.current = null;
    }
  }, []);

  const refreshParticipants = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;

    const result: LKParticipant[] = [];
    const local = buildParticipant(room.localParticipant, true);

    const tilesDe = (p: Participant, base: LKParticipant) => {
      const pubs = Array.from(p.videoTrackPublications.values());
      const screenPub = pubs.find((t) => t.source === Track.Source.ScreenShare);
      const camPub = pubs.find((t) => t.source === Track.Source.Camera);
      // PANTALLA QUE NO ME DEJAN VER (Alvaro, 18/11/2026: «muchas pantallas del
      // Hub se ven negras»). En el Hub la pantalla de un supervisor solo la ven
      // los admins (setTrackSubscriptionPermissions); a los demás LiveKit les
      // anuncia la publicación pero no les manda nada, y el recuadro quedaba
      // NEGRO. Sin permiso no se arma recuadro de pantalla: solo la persona.
      if (pantallaSinPermiso(screenPub)) return [{ ...base, isScreenSharing: false, hasVideoTrack: !!camPub?.track && !camPub.isMuted }];
      return tilesDeParticipante(base, !!screenPub?.track && !screenPub.isMuted, !!camPub?.track && !camPub.isMuted);
    };
    result.push(...tilesDe(room.localParticipant, local));
    room.remoteParticipants.forEach((p) => {
      // Un compañero cuyo video NO se recibe a propósito (lib/videoAjeno.ts): UN
      // solo recuadro con su nombre, sin el de su pantalla. Sin esto, quien
      // comparte pantalla seguía «compartiendo» (la publicación existe), se
      // armaba su recuadro de pantalla y la vista lo ponía en grande… vacío.
      if (soloAudioRef.current && !esSupervisorEnLaSala(p)) {
        result.push({ ...buildParticipant(p, false), isScreenSharing: false, isCameraOff: true, hasVideoTrack: false, videoOculto: true });
        return;
      }
      result.push(...tilesDe(p, buildParticipant(p, false)));
    });

    // Sin cambios, la misma lista: React no redibuja la llamada entera cada 3 s
    // ni con cada evento (lib/participantesEstables.ts).
    setParticipants((antes) => participantesEstables<LKParticipant>(antes, result, claveDeRecuadro));
  }, [buildParticipant]);
  refreshParticipantsRef.current = refreshParticipants;

  const debouncedRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => refreshParticipants(), 50);
  }, [refreshParticipants]);

  const camToggleInFlightRef = useRef(false);
  const videoSwitchInFlightRef = useRef(false);
  const pendingVideoSwitchDeviceIdRef = useRef<string | null>(null);
  const lastVideoSwitchAtRef = useRef(0);

  const getLocalCameraPublication = useCallback((room: Room) => {
    return Array.from(room.localParticipant.videoTrackPublications.values()).find(
      (publication) => publication.source === Track.Source.Camera,
    );
  }, []);

  const hasActiveCameraPublication = useCallback((room: Room) => {
    const cameraPublication = getLocalCameraPublication(room);
    return !!cameraPublication?.track && !cameraPublication.isMuted;
  }, [getLocalCameraPublication]);

  const getLocalCameraTrack = useCallback((room: Room) => {
    return (getLocalCameraPublication(room)?.track as any) || null;
  }, [getLocalCameraPublication]);

  const waitForCameraPublication = useCallback(
    async (room: Room, delays: number[]) => {
      let isCameraReady = hasActiveCameraPublication(room);

      for (const delayMs of delays) {
        if (isCameraReady) break;
        await wait(delayMs);
        isCameraReady = hasActiveCameraPublication(room);
        refreshParticipants();
      }

      return isCameraReady;
    },
    [hasActiveCameraPublication, refreshParticipants],
  );

  const disposeBackgroundProcessor = useCallback(async () => {
    bgApplyOpRef.current += 1;
    const processor = bgProcessorRef.current;
    bgProcessorRef.current = null;
    bgAttachedTrackRef.current = null;
    bgLastAppliedEffectRef.current = "none";

    if (!processor) return; // Fast path: nothing to dispose

    if (processor.destroy) {
      try {
        await withTimeout(Promise.resolve(processor.destroy()), 1500, "bg-destroy");
      } catch {
        // no-op
      }
    }
  }, []);

  const enableCameraWithRecovery = useCallback(
    async (room: Room, preferredVideoDeviceId?: string, sigueVigente?: () => boolean) => {
      // Una respuesta tardía del sistema no puede reiniciar la cámara o
      // quitarle el fondo a la nueva llamada.
      const vigente = () => roomRef.current === room && (sigueVigente?.() ?? true);
      if (!vigente()) return false;
      const useBackgroundSafeProfile = backgroundEffectRef.current !== "none";
      const videoConstraint = getVideoConstraint(preferredVideoDeviceId, useBackgroundSafeProfile);
      ultimoErrorCamaraRef.current = null;

      // Attempt 1: preferred device + profile-aware constraints
      try {
        await room.localParticipant.setCameraEnabled(true, videoConstraint, PUBLICACION_DE_CAMARA);
        if (!vigente()) return false;
        const isReady = await waitForCameraPublication(room, [80, 150, 300]);
        if (!vigente()) return false;
        if (isReady) {
          refreshParticipants();
          return true;
        }
      } catch (err) {
        if (!vigente()) return false;
        ultimoErrorCamaraRef.current = err;
        console.warn("[LiveKit] Camera enable attempt 1 failed:", err);
      }

      // Attempt 2: hard reset camera + processor, then enable using fallback constraints
      try {
        if (!vigente()) return false;
        await disposeBackgroundProcessor();
        if (!vigente()) return false;
        await room.localParticipant.setCameraEnabled(false);
        // De cero de verdad (16/12/2026): con la cámara ya publicada, LiveKit solo
        // la «desmutea» y repite el pedido de antes —misma cámara, misma medida—,
        // sin mirar lo que se le pasa acá. Sin publicación, la pide de nuevo.
        const vieja = room.localParticipant.getTrackPublication?.(Track.Source.Camera)?.track;
        if (vieja) {
          try { await withTimeout(Promise.resolve(room.localParticipant.unpublishTrack(vieja, true)), 2_000, "cam-soltar"); }
          catch { /* se pide igual */ }
        }
        await wait(80);
        if (!vigente()) return false;
        await room.localParticipant.setCameraEnabled(true, getVideoConstraint(undefined, useBackgroundSafeProfile), PUBLICACION_DE_CAMARA);
        if (!vigente()) return false;
        const isReady = await waitForCameraPublication(room, [100, 200, 400]);
        if (!vigente()) return false;
        if (isReady) {
          refreshParticipants();
          return true;
        }
      } catch (err) {
        if (!vigente()) return false;
        ultimoErrorCamaraRef.current = err;
        console.warn("[LiveKit] Camera enable attempt 2 failed:", err);
      }

      // All attempts failed. La causa queda anotada (la salud de la llamada la
      // sube en el próximo minuto); el cartel lo decide quien llamó.
      falloCamaraParaSaludRef.current = causaDeFalloDeCamara(ultimoErrorCamaraRef.current);
      try { await room.localParticipant.setCameraEnabled(false); } catch {}
      if (!vigente()) return false;
      setIsCamOn(false);
      refreshParticipants();
      return false;
    },
    [refreshParticipants, waitForCameraPublication, disposeBackgroundProcessor],
  );

  const applyBackgroundEffectToCurrentCamera = useCallback(async (effect: BackgroundEffect) => {
    const room = roomRef.current;
    if (!room) return false;

    if (effect !== "none" && !soportaProcesadorDeFondo()) {
      console.warn("[LiveKit] Background processors are not supported in this browser.");
      return false;
    }

    if (effect !== "none" && Date.now() < bgFailureCooldownUntilRef.current) {
      return false;
    }

    const opId = ++bgApplyOpRef.current;
    const cameraPublication = Array.from(room.localParticipant.videoTrackPublications.values()).find(
      (publication) => publication.source === Track.Source.Camera,
    );
    const camTrack = cameraPublication?.track as any;

    if (!camTrack) {
      if (effect === "none") {
        bgLastAppliedEffectRef.current = "none";
        await disposeBackgroundProcessor();
        return true;
      }
      return false;
    }

    const effectAlreadyApplied = effect === bgLastAppliedEffectRef.current;
    const needsProcessorAttach = effect !== "none" && bgAttachedTrackRef.current !== camTrack;

    if (effectAlreadyApplied && !needsProcessorAttach) {
      return true;
    }

    try {
      if (effect === "none") {
        const existingProcessor = bgProcessorRef.current;
        if (existingProcessor?.switchTo) {
          await withTimeout(
            Promise.resolve(existingProcessor.switchTo({ mode: "disabled" })),
            BACKGROUND_SWITCH_TIMEOUT_MS,
            "bg-disable",
          );
        }

        bgLastAppliedEffectRef.current = "none";
        refreshParticipants();
        return true;
      }

      // Lazy-create the processor — the constructor loads the ML model
      let processor = bgProcessorRef.current;
      if (!processor) {
        processor = ProcesadorDeFondo({ mode: "disabled" });
        bgProcessorRef.current = processor;
      }

      if (bgAttachedTrackRef.current !== camTrack) {
        // La primera vez el detector baja ~9,4 MB: se avisa y se le da tiempo
        // (lib/fondoFino/procesador.ts, «La primera vez»).
        if (!fondoPrecalentado()) {
          void precalentarFondo();
          toast.info(traducir("shared.call.bgPreparando"), { id: "fondo-preparando", duration: 8000 });
        }
        await withTimeout(
          Promise.resolve(camTrack.setProcessor(processor, true)),
          topeParaPonerFondo(BACKGROUND_ATTACH_TIMEOUT_MS),
          "bg-attach",
        );
        bgAttachedTrackRef.current = camTrack;
      }

      if (opId !== bgApplyOpRef.current) return false;

      if (esBlur(effect)) {
        // Dos niveles (09/09/2026): el radio sale de `radioDeBlur`, un solo
        // lugar compartido con la vista previa del lobby. Antes estaba
        // hardcodeado acá Y allá, así que cualquier cambio hacía que el lobby
        // mintiera respecto a la llamada.
        await withTimeout(
          Promise.resolve(processor.switchTo({ mode: "background-blur", blurRadius: radioDeBlur(effect) })),
          BACKGROUND_SWITCH_TIMEOUT_MS,
          "bg-blur",
        );
      } else if (isTemplateBackground(effect) || isCustomBackground(effect)) {
        // Un solo resolvedor para plantillas y para las imágenes propias: las
        // propias viven en IndexedDB y su URL se recrea por documento.
        // ⚠️ CON TIMEOUT: es el único await de este camino que sale del
        // navegador, y este camino corre DENTRO de connect(). Un pedido de
        // IndexedDB que no dispara ni onsuccess ni onerror (pasa en WebKit)
        // dejaría connect() sin terminar: sin desbloqueo de audio, sin sync de
        // participantes y con `connectingRef` trabado en true para siempre.
        const imagen = await withTimeout(
          resolverImagenDeFondo(effect, window.location.origin),
          BACKGROUND_SWITCH_TIMEOUT_MS,
          "bg-resolver",
        ).catch((): ImagenDeFondo => ({ falta: false }));

        // ⚠️ Re-chequeo OBLIGATORIO tras el await: si mientras se resolvía la
        // persona eligió otro fondo, seguir acá pisaría su elección nueva (y la
        // rama de abajo hasta le borraría la preferencia).
        if (opId !== bgApplyOpRef.current) return false;

        const processorUrl = "url" in imagen ? imagen.url : null;

        if (!processorUrl) {
          // Dos casos MUY distintos:
          //  · `falta` → la imagen ya no existe (plantilla renombrada, fondo
          //    propio borrado en otra pestaña). Se cae a "sin efecto" y se
          //    limpia lo guardado.
          //  · si no → no se pudo averiguar (almacenamiento con un hipo). NO se
          //    toca la preferencia: borrarla por un fallo pasajero es
          //    exactamente el problema que este cambio vino a resolver.
          // En los dos casos hay que AVISAR: sin aviso la persona cree que
          // tiene fondo y está publicando su habitación real.
          const desaparecio = "falta" in imagen && imagen.falta === true;
          console.warn("[LiveKit] No se pudo poner el fondo:", effect, desaparecio ? "(ya no existe)" : "(no se pudo leer)");
          // La UI se corrige en LOS DOS casos: lo que la persona necesita saber
          // es que AHORA no tiene fondo, y el interruptor encendido sobre una
          // cámara sin fondo es el error que más caro sale acá.
          // Lo que se decide distinto es la PREFERENCIA GUARDADA: solo se borra
          // si la imagen de verdad no está.
          setFondoCorregido("none");
          if (desaparecio) {
            guardarFondo("none");
            backgroundEffectRef.current = "none";
            bgRequestedEffectRef.current = "none";
            toast.error(traducir("shared.call.bgGone"), {
              description: traducir("shared.call.bgGoneDesc"),
              id: "fondo-perdido",
            });
          } else {
            toast.error(traducir("shared.call.bgFailed"), {
              description: traducir("shared.call.bgFailedDesc"),
              id: "fondo-perdido",
            });
          }
          bgLastAppliedEffectRef.current = "none";
          if (processor.switchTo) {
            await withTimeout(
              Promise.resolve(processor.switchTo({ mode: "disabled" })),
              BACKGROUND_SWITCH_TIMEOUT_MS,
              "bg-disable",
            ).catch(() => { /* ya está en disabled o murió; da igual */ });
          }
          refreshParticipants();
          return true;
        }

        if (!preloadedBackgroundsRef.current.has(processorUrl)) {
          // Con tope: esto corre dentro de connect(), y una foto que no termina
          // de bajar (ni carga ni error) trababa la entrada entera a la llamada.
          await withTimeout(new Promise<void>((resolve, reject) => {
            const image = new Image();
            image.src = processorUrl;
            image.onload = () => resolve();
            image.onerror = () => reject(new Error("bg-image-load-failed"));
          }), BACKGROUND_SWITCH_TIMEOUT_MS, "bg-precarga");
          preloadedBackgroundsRef.current.add(processorUrl);
        }

        if (opId !== bgApplyOpRef.current) return false;

        await withTimeout(
          Promise.resolve(
            processor.switchTo({
              mode: "virtual-background",
              imagePath: processorUrl,
            }),
          ),
          BACKGROUND_SWITCH_TIMEOUT_MS,
          "bg-imagen",
        );
      } else {
        return false;
      }

      if (opId !== bgApplyOpRef.current) return false;

      bgFailureCooldownUntilRef.current = 0;
      bgLastAppliedEffectRef.current = effect;
      refreshParticipants();
      setTimeout(() => refreshParticipants(), 140);
      return true;
    } catch (err) {
      console.error("Background processor error:", err);

      if (opId !== bgApplyOpRef.current) return false;

      bgFailureCooldownUntilRef.current = Date.now() + BACKGROUND_FAILURE_COOLDOWN_MS;

      // Clean up processor from the track
      try {
        await withTimeout(Promise.resolve(camTrack.stopProcessor?.()), 1200, "bg-stop");
      } catch {
        // no-op
      }

      bgAttachedTrackRef.current = null;
      bgLastAppliedEffectRef.current = "none";
      await disposeBackgroundProcessor();

      // Critical stability guard: never force camera restart when background ML fails.
      // Keep camera stream alive and disable only automatic background re-apply.
      skipAutoBackgroundRestoreRef.current = effect !== "none";

      // Y AVISAR. Este camino apaga los reintentos automáticos, así que la
      // cámara se queda publicando sin fondo hasta que la persona toque algo.
      // Sin esto el botón quedaba encendido sobre la habitación real: mismo
      // problema que el fondo que ya no existe, distinta causa. La preferencia
      // NO se borra —el fondo sigue siendo válido, falló el procesador—, solo
      // se corrige lo que la interfaz muestra.
      if (effect !== "none") {
        setFondoCorregido("none");
        toast.error(traducir("shared.call.bgApplyFailed"), {
          description: traducir("shared.call.bgFailedDesc"),
          id: "fondo-fallo",
        });
      }
      refreshParticipants();

      return false;
    }
  }, [disposeBackgroundProcessor, refreshParticipants]);

  const queueBackgroundEffectApply = useCallback((effect: BackgroundEffect) => {
    bgRequestedEffectRef.current = effect;

    if (bgQueueInFlightRef.current) {
      return bgApplyQueueRef.current;
    }

    bgQueueInFlightRef.current = true;
    bgApplyQueueRef.current = (async () => {
      try {
        // Coalesced loop: process only the latest requested effect.
        // This avoids an ever-growing promise chain under rapid camera refreshes.
        let iterations = 0;
        while (iterations++ < 6) {
          const room = roomRef.current;
          if (!room) return false;

          const nextEffect = bgRequestedEffectRef.current;
          const cameraPublication = Array.from(room.localParticipant.videoTrackPublications.values()).find(
            (publication) => publication.source === Track.Source.Camera,
          );
          const camTrack = cameraPublication?.track as any;
          const camReady = !!camTrack || room.localParticipant.isCameraEnabled;

          if (!camReady) {
            bgLastAppliedEffectRef.current = "none";
            return nextEffect === "none";
          }

          const processorAttached = !!camTrack && bgAttachedTrackRef.current === camTrack;
          if (nextEffect === bgLastAppliedEffectRef.current && (nextEffect === "none" || processorAttached)) {
            return true;
          }

          const applied = await applyBackgroundEffectToCurrentCamera(nextEffect);
          if (bgRequestedEffectRef.current === nextEffect) {
            return applied;
          }
        }

        return false;
      } finally {
        bgQueueInFlightRef.current = false;
      }
    })();

    return bgApplyQueueRef.current;
  }, [applyBackgroundEffectToCurrentCamera]);

  /**
   * Non-blocking background apply: schedules via requestIdleCallback
   * so the ML model initialization doesn't freeze the main thread on page load.
   * This is the key fix for the "page not responding" freeze on reload.
   */
  const scheduleBackgroundApply = useCallback((room: Room) => {
    if (backgroundEffectRef.current === "none") return;
    if (skipAutoBackgroundRestoreRef.current) return;
    if (bgInitialApplyDoneRef.current) return;
    bgInitialApplyDoneRef.current = true;

    scheduleWhenIdle(() => {
      // Double-check room is still valid after idle delay
      if (roomRef.current !== room) return;
      if (backgroundEffectRef.current === "none") return;
      if (skipAutoBackgroundRestoreRef.current) return;

      const hasTrack = Array.from(room.localParticipant.videoTrackPublications.values()).some(
        (p) => p.source === Track.Source.Camera && p.track,
      );

      if (hasTrack) {
        queueBackgroundEffectApply(backgroundEffectRef.current);
      } else {
        // Camera track not ready yet — wait and retry once
        wait(400).then(() => {
          if (roomRef.current !== room || backgroundEffectRef.current === "none") return;
          if (skipAutoBackgroundRestoreRef.current) return;
          queueBackgroundEffectApply(backgroundEffectRef.current);
        });
      }
    }, 800); // Give the page 800ms to render before starting ML
  }, [queueBackgroundEffectApply]);

  const scheduleDeferredBackgroundReapply = useCallback((room: Room, delayMs = 320) => {
    if (backgroundEffectRef.current === "none") return;
    if (skipAutoBackgroundRestoreRef.current) return;

    clearBackgroundReapplyTimer();
    const expectedEffect = backgroundEffectRef.current;

    bgReapplyTimerRef.current = setTimeout(() => {
      bgReapplyTimerRef.current = null;
      scheduleWhenIdle(() => {
        if (roomRef.current !== room) return;
        if (skipAutoBackgroundRestoreRef.current) return;
        if (backgroundEffectRef.current !== expectedEffect) return;
        void queueBackgroundEffectApply(expectedEffect);
      }, 250);
    }, delayMs);
  }, [clearBackgroundReapplyTimer, queueBackgroundEffectApply]);

  const applyConfiguredBackgroundIfNeeded = useCallback(async (room: Room) => {
    if (backgroundEffectRef.current === "none") {
      bgLastAppliedEffectRef.current = "none";
      return true;
    }

    if (skipAutoBackgroundRestoreRef.current) {
      return false;
    }

    // Fast-check: if track is already available, skip polling entirely
    const hasTrack = Array.from(room.localParticipant.videoTrackPublications.values()).some(
      (p) => p.source === Track.Source.Camera && p.track,
    );
    if (!hasTrack) {
      const cameraReady = await waitForCameraPublication(room, [40, 80, 150]);
      if (!cameraReady) return false;
    }

    return queueBackgroundEffectApply(backgroundEffectRef.current);
  }, [queueBackgroundEffectApply, waitForCameraPublication]);

  const applyBackgroundBeforeLocalVideoVisible = useCallback(async (room: Room) => {
    if (backgroundEffectRef.current === "none") {
      holdLocalVideoUntilBackgroundRef.current = false;
      refreshParticipants();
      return true;
    }

    if (skipAutoBackgroundRestoreRef.current) {
      holdLocalVideoUntilBackgroundRef.current = false;
      refreshParticipants();
      return false;
    }

    holdLocalVideoUntilBackgroundRef.current = true;
    refreshParticipants();

    try {
      return await applyConfiguredBackgroundIfNeeded(room);
    } finally {
      holdLocalVideoUntilBackgroundRef.current = false;
      refreshParticipants();
    }
  }, [applyConfiguredBackgroundIfNeeded, refreshParticipants]);

  // ── Cleanup audio resume listeners ─────────────────────────────
  const cleanupAudioResumeListeners = useCallback(() => {
    dejarDeVigilarMicroRef.current?.();
    dejarDeVigilarMicroRef.current = null;
    if (audioResumeCleanupRef.current) {
      audioResumeCleanupRef.current();
      audioResumeCleanupRef.current = null;
    }
    // La espera de gesto vive en la libreria (cubre TODOS los documentos, no
    // solo el principal), asi que se corta desde aca tambien.
    dejarDeEsperarGesto();
    bajaDesbloqueoAudioRef.current?.();
    bajaDesbloqueoAudioRef.current = null;
  }, []);

  // ── Kick all audio elements (used after connect and reconnect) ─
  const kickAudioPlayback = useCallback((room: Room) => {
    room.startAudio().then(() => {
      console.info("[LiveKit] Audio context started successfully");
      // Antes: `document.querySelectorAll("audio[data-lk-audio]")`. Dos huecos.
      // (a) La llamada se muda a la ventana flotante del sistema, que es OTRO
      //     documento: los elementos quedaban fuera de alcance justo cuando la
      //     persona trabaja en otra cosa. (b) El sink los marcaba con otro
      //     atributo, asi que ni en el documento principal los encontraba.
      reproducirAudiosPausados();
    }).catch(() => {});
  }, []);

  const silenciarPorInterrupcion = useCallback((room: Room) => {
    if (roomRef.current !== room) return;
    silencioMovilRef.current = Symbol();
    setMicTrasInterrupcion(true);
    // Cortar el envío ya, incluso si LiveKit todavía está negociando la pista.
    for (const pub of room.localParticipant.audioTrackPublications.values()) {
      if (pub.source === Track.Source.Microphone && pub.track?.mediaStreamTrack) {
        pub.track.mediaStreamTrack.enabled = false;
      }
    }
    if (interruptorMicRef.current.querido()) void interruptorMicRef.current.poner(false);
  }, []);

  const sostenerVoz = useCallback((room: Room) => mantenerAudioMovil(() => {
    if (roomRef.current !== room || room.state !== ConnectionState.Connected) return;
    kickAudioPlayback(room);
    if (!silencioMovilRef.current) vigilarSalidaDelMicroRef.current(true);
  }, () => silenciarPorInterrupcion(room)), [kickAudioPlayback, silenciarPorInterrupcion]);

  // La actualización puede esperar hasta el fin de la transmisión. El Hub
  // abierto en reposo sigue permitiendo recargas. Una caída tampoco debe
  // dejar un hueco para recargar entre la desconexión y la reentrada.
  useLayoutEffect(() => {
    const enHub = esSalaDelHub(roomRef.current?.name);
    const enUso = isMicOn || isCamOn || isScreenSharing || activeSpeaker !== null;
    if (isReconnecting || (enHub && connectionState === ConnectionState.Connected && enUso)) {
      return protegerLlamadaDeRecarga();
    }
  }, [connectionState, isReconnecting, isMicOn, isCamOn, isScreenSharing, activeSpeaker]);

  // El Hub queda conectado todo el día. Solo reserva la sesión de voz al
  // hablar con otros supervisores. «Hablar» a las salas tiene su propia pista.
  useEffect(() => {
    const room = roomRef.current;
    if (room && esSalaDelHub(room.name) && connectionState === ConnectionState.Connected &&
        isMicOn && !micEnCamino && room.localParticipant.isMicrophoneEnabled) return sostenerVoz(room);
  }, [connectionState, isMicOn, micEnCamino, sostenerVoz]);

  // ── Connect ────────────────────────────────────────────────────
  const connect = useCallback(async (
    roomName: string,
    participantName: string,
    isAdmin = false,
    options: ConnectOptions = {},
  ) => {
    // Sala nueva: se entra como se entra (la cámara la prende la persona); el
    // vigilante de cámara arranca de cero.
    quiereCamaraRef.current = false;
    vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
    setFalloDeCamara(null);
    // Empieza un intento nuevo: la marca de "me la tomaron" ya no aplica.
    setOtraPestanaTomoLaSesion(false);
    setQuienTieneLaSala(null);
    setRazonDeSalida(null);
    // LA SALA LA TIENE OTRO LADO (lib/sesionDuplicada.ts): a esta pestaña (o a la
    // app) la sacaron por identidad duplicada y ni una recarga —F5, la recarga
    // sola por versión nueva, la pestaña descartada— la hace volver sola: entrar
    // le quitaría la llamada a la app, que se la volvería a quitar. Se queda como
    // la dejó el corte: fuera, con el cartel, y solo el botón (`tomarLaSala`) la
    // vuelve a tomar. Nada de esto toca el reloj de Cowork: queda «reemplazada»,
    // que no late (coworkLatido.ts) ni cuenta como caída.
    if (options.tomarLaSala) {
      olvidarSalaSoltada(roomName);
    } else {
      const quien = salaSoltada(roomName);
      if (quien) {
        console.info(`[LiveKit] La sala ${roomName} la tiene otro lado (${quien}): no se entra sola`);
        setOtraPestanaTomoLaSesion(true);
        setQuienTieneLaSala(quien);
        setRazonDeSalida(DisconnectReason.DUPLICATE_IDENTITY);
        setConnectionState(ConnectionState.Disconnected);
        return;
      }
    }
    // Guard against concurrent connect calls
    if (connectingRef.current) {
      console.warn("[LiveKit] Connect already in progress, ignoring duplicate call");
      return;
    }
    connectingRef.current = true;
    if (!options.volviendo) {
      silencioMovilRef.current = null;
      setMicTrasInterrupcion(false);
    }
    if (!options.volviendo) vueltaRef.current = null;
    else vueltaRef.current ??= { camara: options.initialCamOn === true, micro: options.initialMicOn === true, desde: Date.now() };
    // Para que la pestaña a la que esta le quite la sala sepa que fue otra
    // pestaña de este navegador y no la app (lib/sesionDuplicada.ts).
    anotarQueEntro(roomName);
    // La re-entrada automática recuerda estos argumentos, y un connect nuevo
    // (manual o automático) cancela cualquier reintento que esté esperando.
    soltarEsperaDeRed(esperaDeRedRef);
    soltarEsperaDeLaPersona(esperaDeLaPersonaRef);
    setEquipoDormido(false);
    // El vigía del sueño arranca con la primera llamada: tiene que estar mirando
    // ANTES de que el equipo se duerma para darse cuenta al despertar.
    vigiaDelSueno();
    // Sin `tomarLaSala`: una re-entrada AUTOMÁTICA nunca entra «a propósito».
    ultimaConexionRef.current = { roomName, participantName, isAdmin, options: { ...options, tomarLaSala: false, volviendo: false } };
    telemetriaRef.current = options.telemetria ?? null;
    const intento = ++intentoRef.current;
    let salaConectada = false;
    let inicioInterrumpido = false;
    const vigente = () => !inicioInterrumpido && intento === intentoRef.current;
    // Mientras ENTRA también es una llamada: una recarga ahora (un deploy, o el
    // mínimo de versión de pwa.ts) la cortaría igual. Se suelta en el finally; si
    // conectó, la sala ya quedó marcada con marcarLlamadaActiva.
    const soltarConexionEnCurso = marcarConexionEnCurso(roomName);
    // ¿La llamada anterior murió con la página (recarga o pestaña descartada)?
    if (!recargaRevisada) {
      recargaRevisada = true;
      const previa = recargaConLlamada();
      if (previa && previa.hace_s <= 180) {
        anotarCorte("recarga", previa.sala, null, { nav: previa.nav, descartada: previa.descartada, hace_s: previa.hace_s });
      }
    }

    let livekitUrlForError: string | undefined;
    let reserva: ReservaCowork | null = null;

    // Una caída no es una salida. Puede no haber red para liberar la
    // reserva. Revalidar el mismo intento permite volver sin pisar un traslado.
    const anterior = options.volviendo && !options.tomarLaSala && reservaRef.current?.sala === roomName
      ? reservaRef.current : null;
    try {
      if (anterior) anterior.pausar();
      else {
        reservaRef.current?.soltar();
        reservaRef.current = null;
      }
      if (roomRef.current) {
        const anteriorSala = roomRef.current;
        roomRef.current = null;
        quitarLlamadaActiva(anteriorSala.name, anteriorSala);
        void anteriorSala.disconnect(true);
      }
      clearSyncInterval();
      clearBackgroundReapplyTimer();
      cleanupAudioResumeListeners();
      bgQueueInFlightRef.current = false;
      bgApplyQueueRef.current = Promise.resolve(true);
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }

      // Desde aquí se mide cuánto tarda en entrar (va a llamada_salud.entrar_ms).
      const entrarDesde = Date.now();
      preferredDevicesRef.current = {
        audioDeviceId: options.audioDeviceId,
        videoDeviceId: options.videoDeviceId,
        audioOutputDeviceId: options.audioOutputDeviceId,
      };
      // Si quien llama no dice nada (Cowork en sus cuatro caminos, el invitado
      // de Meet), vale lo último que la persona eligió. Antes caía a "none" y de
      // ahí el reporte "el fondo que escoge no se guarda": en Cowork no había
      // NINGUNA forma de que volviera.
      // En el teléfono no hay fondos (lib/telefonoEnLlamada.ts, 28/11/2026).
      backgroundEffectRef.current = esTelefono() ? "none" : (options.backgroundEffect || leerFondoGuardado());
      bgInitialApplyDoneRef.current = false;
      // ⚠️ Acá antes se apagaba el fondo PARA SIEMPRE cuando la navegación era
      // una recarga (se miraba `performance` para saber si el documento venía
      // de un F5).
      // Con el fondo ahora guardado eso dejaba el interruptor mintiendo — la UI
      // decía "difuminado" y el video salía limpio, el mismo bug que ya tuvo el
      // botón de cancelación de ruido.
      //
      // Se saca, y esto es POR QUÉ es seguro (no por el requestIdleCallback:
      // `scheduleBackgroundApply` solo se llama en la rama donde el efecto ya es
      // "none", así que ahí retorna en su primera línea): el modelo ML se carga
      // ÚNICAMENTE dentro del bloque `if (shouldEnableCam)` de más abajo, y las
      // superficies que se conectan encima del arranque de la página —los cuatro
      // montajes de Cowork y el invitado de Meet— pasan TODAS
      // `initialCamOn: false`. La única que entra con cámara es la videollamada,
      // y ahí el connect sale de un clic en "Unirse", mucho después del load.
      // Si algún día alguna de esas superficies arranca con la cámara prendida,
      // hay que volver a diferir el fondo acá.
      skipAutoBackgroundRestoreRef.current = false;

      setError(null);
      setConnectionState(ConnectionState.Connecting);
      setParticipants([]);
      setChatMessages([]);
      setIsScreenSharing(false);
      setIsHandRaised(false);
      setActiveSpeaker(null);
      handRaisedMap.current = {};

      // El token viaja por la red ANTES de que exista sala, así que
      // reintentarlo no pelea con ninguna otra pestaña (eso solo pasa al
      // reconectar una sala viva). Sin esto, un parpadeo de red al montar
      // pintaba "Error de conexión" sin más salida que colgar — así quedó el
      // Hub del supervisor una mañana entera.
      const pedirToken = async (): Promise<{ token: string; url: string }> => {
        if (options.tokenProvider) return options.tokenProvider();
        const { data, error: fnErr } = await supabase.functions.invoke("livekit-token", {
          body: { roomName, participantName, isAdmin },
        });
        if (fnErr || !data?.token) {
          throw new Error(fnErr?.message || data?.error || "Failed to get token");
        }
        return { token: data.token, url: data.url };
      };
      const esperasToken = [700, 2000];
      let tokenData: { token: string; url: string } | null = null;
      for (let ronda = 0; tokenData === null; ronda++) {
        try {
          // Con límite (16/12/2026): un pedido que nunca contesta dejaba la entrada
          // trabada para siempre, sin error y sin reintento.
          tokenData = await withTimeout(pedirToken(), 15_000, "token");
        } catch (e) {
          if (ronda >= esperasToken.length || !vigente()) throw e;
          await new Promise((r) => setTimeout(r, esperasToken[ronda]));
          if (!vigente()) return;
        }
      }

      const livekitUrl = tokenData.url;
      livekitUrlForError = livekitUrl;
      if (!livekitUrl || typeof livekitUrl !== "string" || (!livekitUrl.startsWith("wss://") && !livekitUrl.startsWith("ws://"))) {
        throw new Error(`Invalid LiveKit URL: "${livekitUrl}". Ensure LIVEKIT_URL is configured.`);
      }

      // Mientras se esperaba el token se pidió otro intento (o salir): este ya no
      // es el vigente y NO crea sala.
      if (!vigente()) return;
      // Reserva solo después de autorizar la entrada y ANTES de conectar,
      // cuando aún podemos proteger la otra llamada sin desconectarla.
      if (options.tokenProvider && roomName.startsWith("cowork_")) {
        reserva = await reservarCowork(supabase as unknown as Parameters<typeof reservarCowork>[0],
          roomName, equipoDeEstaPestana(), options.tomarLaSala === true, anterior?.id);
        if (!vigente()) { reserva?.soltar(); return; }
        if (!reserva) {
          setIsReconnecting(false);
          setOtraPestanaTomoLaSesion(true);
          setQuienTieneLaSala("enUso");
          setRazonDeSalida(DisconnectReason.DUPLICATE_IDENTITY);
          setConnectionState(ConnectionState.Disconnected);
          return;
        }
        reservaRef.current = reserva;
      }
      // ¿Sala de Cowork del participante? Entonces solo el audio de los
      // compañeros (lib/videoAjeno.ts): se entra con autoSubscribe apagado y
      // `ajustarVideoAjeno` se suscribe a lo que sí se recibe.
      const soloAudio = soloAudioDeLosCompaneros({ sala: roomName, sinVideoAjeno: options.sinVideoAjeno, isAdmin });
      soloAudioRef.current = soloAudio;
      afirmarRelojesDeLiveKit();
      const room = new Room(opcionesDeSala(roomName));
      roomRef.current = room;
      // App de computador minimizada o en la barra: el video de los demás en
      // pausa, como en una pestaña oculta (lib/videoEscondido.ts, 18/11/2026).
      const soltarPausaDeVideo = pausarVideoConAppEscondida(room);
      room.on(RoomEvent.Disconnected, () => soltarPausaDeVideo());
      // Idempotente (solo toca lo que está distinto): se llama en cada evento que
      // puede traer una pista nueva y en el repaso de cada 3 s.
      const ajustarVideoAjeno = () => {
        if (!soloAudio || roomRef.current !== room) return;
        try { ajustarSuscripciones(room, true); } catch { /* el repaso de 3 s lo vuelve a intentar */ }
      };

      // ── Wire events ──────────────────────────────────────────
      room.on(RoomEvent.ConnectionStateChanged, (state) => {
        // Una sala que ya no es la vigente (se reemplazó por un reintento) no
        // escribe el estado de la nueva.
        if (roomRef.current !== room) return;
        setConnectionState(state);
      });

      // Cuánto duró el corte: el «parpadeo» se intenta guardar justo sin
      // internet y muchas veces no llega; el «parpadeo_ok» sí, así que lleva la
      // duración (Argos › Llamadas: «cuánto tardó en volver», 18/11/2026).
      let inicioDelCorte: number | null = null;
      room.on(RoomEvent.Reconnecting, () => {
        if (roomRef.current !== room) return;
        setIsReconnecting(true);
        inicioDelCorte = Date.now();
        anotarCorte("parpadeo", room.name);
        console.info("[LiveKit] Reconnecting...");
      });

      room.on(RoomEvent.Reconnected, () => {
        if (roomRef.current !== room) return;
        setIsReconnecting(false);
        const duracion_ms = inicioDelCorte != null ? Date.now() - inicioDelCorte : null;
        inicioDelCorte = null;
        anotarCorte("parpadeo_ok", room.name, null, duracion_ms != null ? { duracion_ms } : undefined);
        console.info("[LiveKit] Reconnected successfully");
        ajustarVideoAjeno();
        refreshParticipants();

        // Force audio re-kick after reconnection
        kickAudioPlayback(room);

        // Re-apply background if needed (non-blocking)
        if (backgroundEffectRef.current !== "none" && !skipAutoBackgroundRestoreRef.current) {
          scheduleWhenIdle(() => {
            if (roomRef.current !== room) return;
            applyConfiguredBackgroundIfNeeded(room);
          }, 300);
        }
      });

      // Participant & track events
      room.on(RoomEvent.ParticipantConnected, (p) => {
        console.info("[LiveKit] Participant connected:", p.identity, p.name);
        if (avisaEntradasYSalidas(room.name)) playJoinSound();
        ajustarVideoAjeno();
        refreshParticipants();

        // El chat de LiveKit es EFIMERO: solo llega a quien esta conectado en
        // ese momento, asi que el que entra despues ve la conversacion vacia
        // aunque haya diez mensajes. Quien ya estaba se los pasa.
        //
        // Responde UNO SOLO —el de identity mas baja entre los que ya
        // estabamos— para no mandar N copias del mismo historial. Es una regla
        // deterministica: todos calculan el mismo ganador sin coordinarse.
        const yo = room.localParticipant.identity;
        const presentes = [yo, ...Array.from(room.remoteParticipants.values())
          .map((rp) => rp.identity).filter((id) => id !== p.identity)];
        if (presentes.sort()[0] !== yo) return;

        const historia = chatMessagesRef.current;
        if (!historia.length) return;
        // Un respiro para que el que entra termine de suscribirse: si se manda
        // en el mismo instante, puede no tener el handler listo todavia.
        window.setTimeout(() => {
          try {
            room.localParticipant.publishData(
              new TextEncoder().encode(JSON.stringify({
                type: "chat-history",
                // Los archivos van sin su url local (blob: no sirve en otra
                // máquina): quien entra tarde ve que se compartió, no el archivo.
                payload: { messages: historia.slice(-MAX_CHAT_MESSAGES).map((m) =>
                  m.archivo ? { ...m, archivo: { ...m.archivo, url: undefined } } : m) },
              })),
              { reliable: true, destinationIdentities: [p.identity] },
            );
          } catch { /* si falla, el que entro simplemente ve el chat vacio */ }
        }, 800);
      });
      room.on(RoomEvent.ParticipantDisconnected, (p) => {
        console.info("[LiveKit] Participant disconnected:", p.identity, p.name);
        if (avisaEntradasYSalidas(room.name)) {
          playLeaveSound();
          // Y un aviso con la cara de quien se fue (pedido de Jhon, 05/09):
          // el sonido solo dice "alguien"; el popup dice quién.
          void avisarSalidaDeLlamada(p, room);
        }
        refreshParticipants();
      });
      room.on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
        console.info("[LiveKit] Track subscribed from:", participant.identity, "kind:", track.kind);
        debouncedRefresh();

        // Force audio playback for newly subscribed audio tracks
        if (track.kind === "audio") {
          room.startAudio().catch(() => {});
          // Si a los 200 ms sigue pausado, se espera el gesto que lo desbloquee
          // en vez de dejarlo mudo. Este es EL camino de la voz del supervisor:
          // entra sin camara, la grilla lo filtra y su audio vive solo en el
          // sink, que ningun recuperador encontraba.
          setTimeout(() => {
            reanudarAudioConGesto(`se suscribio audio de ${participant.identity}`);
          }, 200);
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, debouncedRefresh);
      // Me dieron o me quitaron el permiso de ver una pantalla (el Hub): se rearma
      // la lista para no dejar un recuadro negro (pantallaSinPermiso).
      room.on(RoomEvent.TrackSubscriptionPermissionChanged, debouncedRefresh);
      room.on(RoomEvent.TrackPublished, (_pub, participant) => {
        console.info("[LiveKit] Track published by:", participant.identity);
        ajustarVideoAjeno();
        debouncedRefresh();
      });
      room.on(RoomEvent.TrackMuted, debouncedRefresh);
      // ⚠️ `isMicOn` / `isCamOn` tienen que decir la VERDAD aunque el silencio lo
      // haya puesto OTRO (el supervisor desde el tablero). Antes solo se
      // actualizaban al tocar el botón propio, así que quedaban en "prendido"
      // con el micrófono silenciado. La pausa decidía con eso y, como toggleMic
      // mira el estado real, en vez de apagarlo lo PRENDÍA: la sala escuchaba la
      // casa de la persona durante toda la pausa.
      const sincronizarPropio = (pub: { source?: Track.Source } | undefined, participant: { isLocal?: boolean } | undefined) => {
        if (!participant?.isLocal || roomRef.current !== room) return;
        // Con un cambio del botón en camino, manda lo que la persona tocó: al
        // terminar, el interruptor (lib/microAlInstante.ts) dibuja lo real.
        if (pub?.source === Track.Source.Microphone && !interruptorMicRef.current.enCamino()) setIsMicOn(room.localParticipant.isMicrophoneEnabled);
        if (pub?.source === Track.Source.Camera) setIsCamOn(hasActiveCameraPublication(room));
      };
      room.on(RoomEvent.TrackMuted, sincronizarPropio);
      room.on(RoomEvent.TrackUnmuted, sincronizarPropio);
      // Alguien mas me silencio: avisarlo. El micro se puede volver a prender
      // cuando uno quiera — el silencio de LiveKit no lo deja bloqueado.
      room.on(RoomEvent.TrackMuted, (pub: any, participant: any) => {
        if (!participant?.isLocal) return;
        if (pub?.source !== Track.Source.Microphone) return;
        // Al perder el dispositivo, el SDK también silencia la pista. No
        // atribuírselo a otra persona. Los avisos del servidor van aparte.
        if (pub.track?.mediaStreamTrack?.readyState === "ended" || esperarParaRecapturar()) return;
        if (Date.now() - meSilencieYoRef.current < 1500) return; // fui yo
        // Me silenció OTRO (un supervisor). Se sella igual, para que el
        // `silencioLargo` de toggleMic mida cuánto lleva callado el micrófono y
        // no cuándo fue la última vez que esta persona tocó el botón.
        meSilencieYoRef.current = Date.now();
        // Con id: si enseguida llega el aviso del servidor con nombre y cara
        // ("Jhon silenció tu micrófono"), reemplaza a este en vez de apilarse.
        toast.info(traducir("shared.call.someoneMutedYou"), {
          id: ID_AVISO_ME_SILENCIARON,
          description: traducir("shared.call.canTurnBackOn"),
          duration: 8000,
        });
      });
      room.on(RoomEvent.TrackUnmuted, debouncedRefresh);
      // Ante una desconexión externa el SDK puede despublicar sin detener el
      // dispositivo. Esta sala solo libera sus propias cámaras y micrófonos.
      const capturasDeEstaSala = new Set<{ stop: () => void }>();
      room.on(RoomEvent.LocalTrackPublished, (publication) => {
        if (publication?.source === Track.Source.Microphone) vigilarMicro(room);
        if (publication?.track && (publication.source === Track.Source.Camera ||
            publication.source === Track.Source.Microphone)) capturasDeEstaSala.add(publication.track);
        // La cámara recién publicada (o republicada tras una reconexión, con un
        // emisor nuevo) sale con el perfil que le toca según lo último que se
        // sabe del internet de subida (lib/perfilDeCamara.ts).
        if (publication?.source === Track.Source.Camera) {
          if (elegirPerfilDeCamara(senalesDeSubida(ultimaMuestraRef.current)) === "liviano") {
            perfilCamaraRef.current = { perfil: "liviano", buenas: 0 };
          }
          // En Cowork, también el normal: todo en vivo a 10 fps (perfilDeCamara.ts).
          if (prioridadVozRef.current.activa || perfilCamaraRef.current.perfil === "liviano" || salaConPrueba(room.name)) void aplicarCamaraRef.current?.();
        }
        debouncedRefresh();
        // NOTE: Background is handled by scheduleBackgroundApply on connect
        // and applyConfiguredBackgroundIfNeeded on explicit toggleCam.
        // We do NOT trigger background apply here to avoid duplicate races.
      });
      room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
        // Parar de compartir desde la BARRA DE CHROME ("Dejar de compartir") no
        // pasa por nuestro botón: LiveKit despublica la pista y nadie actualizaba
        // el estado. Quedaba en "compartiendo", y el siguiente clic en el botón
        // mandaba un apagado al vacío en vez de volver a compartir — había que
        // tocarlo dos veces.
        if (publication?.source === Track.Source.ScreenShare) setIsScreenSharing(false);
        debouncedRefresh();
      });

      // Connection quality
      room.on(RoomEvent.ConnectionQualityChanged, debouncedRefresh);

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (roomRef.current !== room) return;
        setActiveSpeaker(speakers.length > 0 ? speakers[0].identity : null);
        debouncedRefresh();
      });
      // Hablar cuenta como actividad (19/11/2026): mientras el micrófono propio
      // capte voz, se anota cada segundo (lib/vozPropia.ts). Se mira cada segundo
      // porque ActiveSpeakersChanged solo avisa cuando la lista cambia.
      const relojVoz = window.setInterval(() => {
        if (roomRef.current !== room) { window.clearInterval(relojVoz); return; }
        if (room.localParticipant?.isSpeaking) anotarVoz();
      }, 1000);
      room.on(RoomEvent.Disconnected, () => window.clearInterval(relojVoz));

      // El desbloqueo de ESTA Room, para que la libreria pueda levantar el
      // contexto de audio suspendido cuando llegue el gesto. Sin esto, el
      // `play()` del elemento no produce sonido si el contexto sigue abajo.
      bajaDesbloqueoAudioRef.current?.();
      bajaDesbloqueoAudioRef.current = registrarDesbloqueo(() => room.startAudio());

      // LiveKit mide 200 ms al publicar el micrófono y avisa si no captó NADA.
      // El evento existía y nadie lo escuchaba: entrar con el micrófono muerto
      // (lo tomó otro programa, el dispositivo guardado ya no está) no producía
      // ni una señal, y la persona se enteraba cuando alguien se lo decía.
      room.on(RoomEvent.LocalAudioSilenceDetected, () => {
        toast.warning(traducir("shared.call.micSilent"), {
          id: "mic-sin-captura",
          description: traducir("shared.call.micSilentDesc"),
          duration: 12000,
        });
      });

      // ── Handle autoplay policy (resume audio context) ────────
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (!room.canPlaybackAudio) {
          // El navegador bloqueo la reproduccion. La espera del gesto la maneja
          // la libreria, que engancha los listeners en TODOS los documentos de
          // la llamada —incluida la ventana flotante del sistema, y tambien la
          // que se abra despues—. Antes se enganchaban solo al documento
          // principal: la persona podia hacer mil clics dentro de la ventana
          // flotante y ninguno llegaba, asi que el audio no volvia nunca.
          reanudarAudioConGesto("el navegador bloqueo la reproduccion");
        }
      });

      // ── Archivos del chat (byte streams de LiveKit) ─────────────
      // Llegan de persona a persona por la conexión de la llamada. Se arma un
      // blob local; nada se guarda en el servidor.
      try {
        room.registerByteStreamHandler(TEMA_ARCHIVO_CHAT, (reader, quien) => {
          void (async () => {
            try {
              const partes = await reader.readAll();
              const info = reader.info;
              const blob = new Blob(partes as BlobPart[], { type: info.mimeType || "application/octet-stream" });
              const remoto = room.remoteParticipants.get(quien.identity);
              setChatMessages((prev) => {
                const nuevos = [...prev, {
                  id: info.id,
                  sender: quien.identity,
                  senderName: remoto?.name || quien.identity,
                  content: "",
                  timestamp: info.timestamp || Date.now(),
                  archivo: { nombre: info.name, tipo: info.mimeType, tamano: blob.size, url: URL.createObjectURL(blob) },
                }];
                return nuevos.length > MAX_CHAT_MESSAGES ? nuevos.slice(nuevos.length - MAX_CHAT_MESSAGES) : nuevos;
              });
              setUnreadChatCount((c) => c + 1);
              playChatMessageSound();
            } catch (e) {
              console.warn("[LiveKit] archivo del chat no llegó:", e);
            }
          })();
        });
      } catch { /* ya registrado en esta sala */ }

      // ── Data messages ────────────────────────────────────────
      room.on(RoomEvent.DataReceived, (payload, participant) => {
        try {
          const msg: DataMessage = JSON.parse(new TextDecoder().decode(payload));
          if (msg.type === "chat") {
            setChatMessages((prev) => {
              const newMessages = [
                ...prev,
                {
                  // El id viaja con el mensaje; el respaldo es solo para
                  // clientes viejos que todavia no lo mandan.
                  id: msg.payload.id ?? `${Date.now()}-${participant?.identity}`,
                  sender: participant?.identity || "unknown",
                  senderName: participant?.name || participant?.identity || "Unknown",
                  content: msg.payload.text,
                  timestamp: msg.payload.ts ?? Date.now(),
                },
              ];
              if (newMessages.length > MAX_CHAT_MESSAGES) {
                return newMessages.slice(newMessages.length - MAX_CHAT_MESSAGES);
              }
              return newMessages;
            });
            setUnreadChatCount((c) => c + 1);
            playChatMessageSound();
          } else if (msg.type === "chat-history") {
            // 02/12/2026: el historial solo se acepta de alguien de Maven. Un
            // invitado de afuera podía mandar uno armado y «plantar» mensajes
            // a nombre de otros.
            if (!participant || esIdentidadDeInvitado(participant.identity)) return;
            // Alguien que ya estaba me pasa lo que se dijo antes de que entrara.
            // Se fusiona por id y se ordena por hora: si llegan dos historiales
            // (o uno mientras entran mensajes nuevos), no se duplica nada.
            const historia: LKChatMessage[] = Array.isArray(msg.payload?.messages)
              ? msg.payload.messages : [];
            if (!historia.length) return;
            setChatMessages((prev) => {
              const porId = new Map(prev.map((m) => [m.id, m]));
              for (const m of historia) if (m?.id && !porId.has(m.id)) porId.set(m.id, m);
              const todos = [...porId.values()].sort((a, b) => a.timestamp - b.timestamp);
              return todos.length > MAX_CHAT_MESSAGES
                ? todos.slice(todos.length - MAX_CHAT_MESSAGES) : todos;
            });
            // NO suena ni cuenta como no leido: es lo que ya se habia dicho, no
            // algo nuevo dirigido a quien acaba de entrar.
          } else if (msg.type === "hand") {
            handRaisedMap.current[participant?.identity || ""] = msg.payload.raised;
            if (msg.payload.raised) playHandRaisedSound();
            refreshParticipants();
          } else if (msg.type === "reaction") {
            setParticipants((prev) =>
              prev.map((p) =>
                p.identity === participant?.identity
                  ? { ...p, reactions: [...p.reactions, msg.payload.emoji] }
                  : p
              )
            );
            setTimeout(() => {
              setParticipants((prev) =>
                prev.map((p) =>
                  p.identity === participant?.identity
                    ? { ...p, reactions: p.reactions.slice(1) }
                    : p
                )
              );
            }, 15000);
          }
          if (msg.type === "aviso") {
            // Avisos del SERVIDOR (silenciado, grabación): llegan sin
            // remitente. Si trae remitente lo mandó un cliente: se ignora.
            if (!participant) void mostrarAvisoDeSala(msg.payload, room.localParticipant.identity);
          }
          // El tipo "moderation" del canal de datos se ELIMINÓ: mutear y expulsar
          // los ejecuta ahora el servidor (edge livekit-moderate). Obedecer una
          // orden que llegaba por datos era opcional para el cliente, y el
          // chequeo de "eres admin" que corría acá daba verdadero para cualquier
          // participante (comparaba canPublish && canSubscribe).
        } catch {}
      });

      room.on(RoomEvent.Disconnected, (razonDeLiveKit) => {
        // LA CÁMARA SE SUELTA SIEMPRE (16/12/2026). Con `stopLocalTrackOnUnpublish:
        // false` LiveKit no la apaga cuando el corte viene de afuera (se cayó la
        // red, la sala la tomó la app): quedaba prendida y sin dueño, y en Windows
        // el otro programa —o la misma app al volver— la encontraba «ocupada».
        for (const pista of capturasDeEstaSala) { try { pista.stop(); } catch { /* ya estaba suelta */ } }
        capturasDeEstaSala.clear();
        // ⚠️ Solo la sala VIGENTE. El Disconnected de una sala vieja llega tarde
        // (después de que el reintento ya empezó) y pisaba el estado de la nueva:
        // dejaba la razón CLIENT_INITIATED y el reloj volvía a "sin cámara".
        if (roomRef.current !== room) return;
        // Si el permiso de cámara o micro sigue abierto cuando cae una sala
        // conectada, la reentrada no debe esperar a que se cierre el diálogo.
        if (salaConectada && connectingRef.current) {
          inicioInterrumpido = true;
          connectingRef.current = false;
          soltarConexionEnCurso();
        }
        // UN INTENTO DE VOLVER QUE FALLA NO ES UNA SALIDA (16/12/2026). LiveKit lo
        // avisa como CLIENT_INITIATED, igual que si la persona colgara, y el reloj
        // saltaba de «sin conexión» a «sin cámara» en cada intento (40 min así el
        // 15/12). Quien sale de verdad suelta roomRef antes y no llega hasta acá.
        const falloElReintento = razonDeLiveKit === DisconnectReason.CLIENT_INITIATED && reentradasRef.current > 0;
        const razon = falloElReintento ? undefined : razonDeLiveKit;
        // Nos la tomaron desde otro lado: se anota desde dónde (la app, otra
        // ventana, otra pestaña) y que ESTA la soltó, para que ni una recarga la
        // haga volver sola (lib/sesionDuplicada.ts). No hay re-entrada:
        // fueUnaCaida() es false para esta razón.
        if (fueUnaCaida(razon)) reserva?.pausar();
        else reserva?.soltar();
        const tomada = esOtraPestana(razon);
        const quien = tomada
          ? quienTieneLaSala({ soyLaApp: escritorio() !== null, otraPestanaEntro: otraPestanaEntroA(room.name) })
          : null;
        if (quien) anotarSalaSoltada(room.name, quien);
        setOtraPestanaTomoLaSesion(tomada);
        setQuienTieneLaSala(quien);
        setRazonDeSalida(razon ?? null);
        clearSyncInterval();
        clearBackgroundReapplyTimer();
        cleanupAudioResumeListeners();
        bgQueueInFlightRef.current = false;
        bgApplyQueueRef.current = Promise.resolve(true);
        void disposeBackgroundProcessor();
        holdLocalVideoUntilBackgroundRef.current = false;
        setConnectionState(ConnectionState.Disconnected);
        setIsReconnecting(false);
        setParticipants([]);
        setActiveSpeaker(null);
        // Se mira ANTES de anotar: anotarCorte también lo consulta (la fase).
        const durmio = fueUnaCaida(razon) ? vigiaDelSueno().durmioHacePoco() : null;
        // Qué tenía prendido, para volver igual. Si se corta otra vez antes de
        // terminar de volver, vale lo que faltaba prender.
        if (!fueUnaCaida(razon)) vueltaRef.current = null;
        else if (!falloElReintento) {
          vueltaRef.current = {
            camara: quiereCamaraRef.current || vueltaRef.current?.camara === true,
            micro: !silencioMovilRef.current && isMicOnRef.current,
            desde: Date.now(),
          };
        }
        // Con identidad duplicada va también desde dónde se soltó y quién la
        // tiene: así llamada_cortes dice cuántas son app ↔ navegador.
        // (El reintento fallido es la MISMA caída: no se anota otra vez.)
        if (!falloElReintento) anotarCorte(fueUnaCaida(razon) ? "caida" : "salida", room.name, razon,
          quien ? { cliente: escritorio() ? "app" : "navegador", quien } : undefined);
        pararMuestreoRef.current?.();
        if (!fueUnaCaida(razon)) borrarLlamadaEnCurso();
        // La caída de verdad no se queda esperando un clic: se vuelve solo. Pero
        // si el equipo se durmió, no: se espera a que la persona esté.
        if (fueUnaCaida(razon)) {
          if (durmio) esperarALaPersonaRef.current(razon);
          else programarReentradaRef.current(razon);
        }
      });

      // ── Connect & publish tracks ────────────────────────────
      if (soloAudio) await room.connect(livekitUrl, tokenData.token, { autoSubscribe: false });
      else await room.connect(livekitUrl, tokenData.token);
      if (!vigente()) { void room.disconnect(true); return; }
      // Una sala nueva emite Connected, no Reconnected. Quitar también
      // aquí el aviso de señal débil que dejó la sala anterior.
      if (room.state === ConnectionState.Connected) setIsReconnecting(false);
      tiempoEntrarRef.current = Date.now() - entrarDesde;
      // Los que ya estaban en la sala no disparan TrackPublished (LiveKit solo
      // emite con la sala conectada): se les ajusta la suscripción acá.
      if (soloAudio) {
        ajustarVideoAjeno();
        console.info("[LiveKit] sala de Cowork del participante: solo el audio de los compañeros");
      }
      // Que la página NO se recargue sola por un deploy mientras esto dure.
      salaConectada = true;
      marcarLlamadaActiva(roomName, room);
      if (!esSalaDelHub(roomName)) audioResumeCleanupRef.current = sostenerVoz(room);
      marcarLlamadaEnCurso(roomName);
      iniciarMuestreo(room);
      if (reentradasRef.current > 0) anotarCorte("reentrada_ok", roomName);
      reentradasRef.current = 0;
      room.once(RoomEvent.Disconnected, () => quitarLlamadaActiva(roomName, room));
      console.info("[LiveKit] Connected to room:", roomName, "as", room.localParticipant.identity);
      console.info("[LiveKit] Remote participants already in room:", room.remoteParticipants.size);

      const shouldEnableMic = !silencioMovilRef.current && (options.initialMicOn ?? true);
      const vuelta = options.volviendo ? vueltaRef.current : null;

      // Dar audio aunque el equipo tarde en responder al permiso. Al volver
      // solo se restituye un micro que de verdad estaba transmitiendo.
      isMicOnRef.current = false;
      setIsMicOn(false);
      kickAudioPlayback(room);
      await room.localParticipant.setMicrophoneEnabled(false);
      if (!vigente()) return;
      await room.localParticipant.setCameraEnabled(false);
      if (!vigente()) return;

      // LA INTENCIÓN de cancelación de ruido se fija ACÁ, entre o no con el
      // micro encendido. Antes solo se fijaba dentro de `if (shouldEnableMic)`:
      // quien entraba silenciado —que es SIEMPRE el caso en Cowork, y lo normal
      // en un Meet— arrancaba con la cancelación en falso, y al prender el micro
      // después `reapplyNC` no hacía nada porque miraba esa bandera. El
      // procesador en sí se engancha cuando hay un track de micro: ahora si
      // entra encendido, o en `reapplyNC` cuando lo prenda.
      // Prendida salvo que la persona la haya apagado con el interruptor
      // (loadNCPreference, por defecto sí); afuera el navegador que no la soporta.
      ncUsuarioRef.current = loadNCPreference();
      setNcActivada(ncUsuarioRef.current);
      const ncDeseado = ncUsuarioRef.current && supportsNoiseSuppression();
      ncEnabledRef.current = ncDeseado;
      ncFalloAvisadoRef.current = false;

      micPreparadoRef.current = null;
      ncPreparadoRef.current = null;
      if (!shouldEnableMic) {
        // BOTÓN AL INSTANTE (28/11/2026): quien entra callado (Meet por link,
        // invitado, Cowork, Hub) deja el micrófono PEDIDO, PUBLICADO Y
        // SILENCIADO desde ya. Prenderlo después es un `unmute()` seco: sin
        // getUserMedia, sin publicar y sin armar la cancelación de ruido en ese
        // momento. Si no hay permiso o no hay micrófono, se sigue como antes.
        const preparado = prepararMicroCallado(room, options.audioDeviceId);
        micPreparadoRef.current = preparado;
        await preparado;
        if (!vigente()) return;
      }
      if (shouldEnableMic && !silencioMovilRef.current) {
        // Un micro ausente, ocupado o denegado no cierra la sala. Se puede
        // volver a intentar con el botón sin perder la escucha o el vídeo.
        let disponible = false;
        try {
          await room.localParticipant.setMicrophoneEnabled(true, getDeviceConstraint(options.audioDeviceId));
          disponible = true;
        } catch (err) {
          if (!vigente()) return;
          alFallarMicRef.current(err);
        }
        if (!vigente()) {
          try { await room.localParticipant.setMicrophoneEnabled(false); } catch { /* sala cerrada */ }
          return;
        }
        if (silencioMovilRef.current) await room.localParticipant.setMicrophoneEnabled(false);
        if (!vigente()) return;
        if (disponible && ncDeseado && !silencioMovilRef.current) {
          try {
            await wait(80);
            if (!vigente()) return;
            const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
              (p) => p.source === Track.Source.Microphone,
            );
            const localAudioTrack = micPub?.track;
            if (localAudioTrack) {
              const processor = new NoiseSuppresionTrackProcessor((m) => alFallarNCRef.current(m));
              ncProcessorRef.current = processor;
              await (localAudioTrack as any).setProcessor(processor);
              console.info("[LiveKit] Noise cancellation applied on connect");
            }
          } catch (err) {
            // Sin filtro pero con micrófono. No se apaga la intención: el
            // próximo micrófono nuevo (desmutear, cambiar de dispositivo) lo
            // vuelve a intentar.
            console.warn("[LiveKit] NC init error:", err);
          }
        }
      }
      if (!vigente()) return;
      refrescarEstadoNC();

      // Se mira ACÁ y no al empezar: pudo marcar una pausa mientras se entraba.
      const shouldEnableCam = (options.initialCamOn ?? true) && (!vuelta || vuelta.camara);
      if (shouldEnableCam) {
        const shouldGateVideoUntilBackground = backgroundEffectRef.current !== "none" && !skipAutoBackgroundRestoreRef.current;
        if (shouldGateVideoUntilBackground) {
          bgFailureCooldownUntilRef.current = 0;
          holdLocalVideoUntilBackgroundRef.current = true;
          refreshParticipants();
        }

        const cameraEnabled = await enableCameraWithRecovery(room, options.videoDeviceId, vigente);
        if (!vigente()) {
          try { await room.localParticipant.setCameraEnabled(false); } catch { /* sala cerrada */ }
          return;
        }

        if (cameraEnabled) {
          if (shouldGateVideoUntilBackground) {
            const applied = await applyBackgroundBeforeLocalVideoVisible(room);
            if (!applied) {
              scheduleDeferredBackgroundReapply(room, 260);
            }
          } else {
            // Fallback path when no effect is active or auto-restore is skipped.
            scheduleBackgroundApply(room);
          }
        } else if (shouldGateVideoUntilBackground) {
          holdLocalVideoUntilBackgroundRef.current = false;
          refreshParticipants();
        }

        // Ya la tiene prendida: desde acá cuenta para el vigilante y para volver de un corte.
        if (!vuelta && cameraEnabled && vigente()) quiereCamaraRef.current = true;
        if (vuelta && vigente() && vueltaRef.current === vuelta) {
          if (!vuelta.camara) {
            // Marcó la pausa justo mientras la cámara prendía: se apaga.
            quiereCamaraRef.current = false;
            await room.localParticipant.setCameraEnabled(false);
          } else {
            // La tenía prendida: si no prendió, se le dice y el vigilante insiste.
            quiereCamaraRef.current = true;
            if (!cameraEnabled) setFalloDeCamara(causaDeFalloDeCamara(ultimoErrorCamaraRef.current));
          }
        }
      }
      if (!vigente()) return;
      if (vueltaRef.current === vuelta) vueltaRef.current = null;
      // Incluir las pistas que llegaron tarde, solo en la sala actual.
      setTimeout(() => { if (roomRef.current === room && vigente()) kickAudioPlayback(room); }, 1500);

      // Si la persona ya tocó el micrófono mientras se entraba, manda su toque.
      if (!interruptorMic.enCamino()) setIsMicOn(room.localParticipant.isMicrophoneEnabled);
      setIsCamOn(hasActiveCameraPublication(room));
      // Sin sonido al entrar UNO MISMO (pedido de Jhon): ya se ve que entraste.
      refreshParticipants();

      clearSyncInterval();
      syncIntervalRef.current = setInterval(() => {
        ajustarVideoAjeno();
        refreshParticipants();
        vigilarSalidaDelMicroRef.current();
      }, PARTICIPANT_SYNC_INTERVAL_MS);
    } catch (err: any) {
      if (inicioInterrumpido) return;
      if (options.volviendo) reserva?.pausar();
      else reserva?.soltar();
      // Un intento que ya no es el vigente no escribe el estado del nuevo: su
      // error tapaba una llamada que ya estaba conectada.
      if (!vigente()) throw err;
      clearSyncInterval();
      cleanupAudioResumeListeners();
      setError(formatLiveKitConnectionError(err, livekitUrlForError));
      setConnectionState(ConnectionState.Disconnected);
      console.error("LiveKit connect error:", err);
      throw err;
    } finally {
      soltarConexionEnCurso();
      // Tampoco libera el cerrojo del intento que lo reemplazó.
      if (vigente()) connectingRef.current = false;
    }
  }, [refreshParticipants, debouncedRefresh, clearSyncInterval, clearBackgroundReapplyTimer, cleanupAudioResumeListeners, hasActiveCameraPublication, enableCameraWithRecovery, disposeBackgroundProcessor, applyConfiguredBackgroundIfNeeded, applyBackgroundBeforeLocalVideoVisible, scheduleBackgroundApply, scheduleDeferredBackgroundReapply, kickAudioPlayback, sostenerVoz, vigilarMicro, anotarCorte, iniciarMuestreo, senalesDeSubida]);

  // Debajo de connect porque lo usa; por ref para que el handler de
  // Disconnected (que nace dentro de cada connect) vea siempre la versión
  // vigente sin sumar dependencias al useCallback gigante de arriba.
  //
  // Se vuelve como se estaba (Alvaro, 17/12/2026): la cámara, si la tenía
  // prendida y el corte fue corto; el micrófono NUNCA se abre si estaba callado.
  const opcionesDeVuelta = (o: ConnectOptions): ConnectOptions => ({
    ...o,
    volviendo: true,
    initialCamOn: camaraAlVolverDe(vueltaRef.current, Date.now()),
    initialMicOn: (o.initialMicOn ?? true) && (vueltaRef.current?.micro ?? false),
  });
  programarReentradaRef.current = (razon?: DisconnectReason | null) => {
    const datos = ultimaConexionRef.current;
    if (!datos) return; // salió a propósito: no hay a dónde volver
    // Disconnected y el rechazo de connect pueden avisar la MISMA caída. Una
    // sola espera evita duplicar relojes y gastar dos intentos por un corte.
    if (esperaDeRedRef.current) return;
    // Nunca se rinde (18/11/2026): a los 10 intentos se anota una vez y sigue
    // cada 30 s con «reconectando…» (ESPERA_SIN_FIN_MS).
    if (reentradasRef.current === MAX_REENTRADAS) anotarCorte("reentrada_agotada", datos.roomName, razon);
    const n = ++reentradasRef.current;
    const espera = esperaDeReentrada(n) ?? ESPERA_SIN_FIN_MS; // 2 s, 4 s… 25 s (~2 min) y luego cada 30 s
    console.info(`[LiveKit] Caída (razón ${String(razon)}): volviendo solo, intento ${n}/${MAX_REENTRADAS} en ${espera} ms`);
    setIsReconnecting(true);
    // El navegador puede perder el evento online mientras está en segundo
    // plano. Comprobar onLine es local: no pide tokens mientras no hay red.
    const revisarRedMs = 3_000;
    let sinRed = navigator.onLine === false;
    let parar: () => void;
    const cancelar = () => {
      window.removeEventListener("online", intentar);
      parar();
    };
    const intentar = () => {
      // Un tic encolado antes de salir no puede actuar sobre otra llamada.
      if (esperaDeRedRef.current !== cancelar) return;
      const d = ultimaConexionRef.current;
      if (!d) { soltarEsperaDeRed(esperaDeRedRef); return; }
      // El equipo se durmió mientras esperaba: no se vuelve solo (equipoDormido.ts).
      if (vigiaDelSueno().durmioHacePoco()) { esperarALaPersonaRef.current(razon); return; }
      if (navigator.onLine === false) {
        if (!sinRed) {
          sinRed = true;
          parar();
          parar = repetirConRelojFirme(intentar, revisarRedMs);
        }
        return;
      }
      // Si una conexión anterior aún se está cerrando, conservar la espera.
      if (connectingRef.current) return;
      soltarEsperaDeRed(esperaDeRedRef);
      const entrando = connect(d.roomName, d.participantName, d.isAdmin, opcionesDeVuelta(d.options));
      const intentoDeReentrada = intentoRef.current;
      entrando.catch(() => {
        // Cambiar de llamada o salir invalida esta promesa. Su error tardío no
        // puede volver a conectar (y cortar) la sala que la persona abrió después.
        if (intentoDeReentrada === intentoRef.current) programarReentradaRef.current(razon);
      });
    };
    // Volvió la red: no se espera el resto de la pausa, se intenta en el acto.
    esperaDeRedRef.current = cancelar;
    window.addEventListener("online", intentar);
    parar = repetirConRelojFirme(intentar, sinRed ? Math.min(espera, revisarRedMs) : espera);
  };

  // EL EQUIPO SE DURMIÓ (lib/equipoDormido.ts): no se vuelve solo. Un equipo
  // dormido que despierta un minuto (Power Nap) entraba solo a la sala, sin nadie
  // delante, y volvía a caerse: decenas de «caídas» por noche y minutos pagados
  // como caída. Ahora se vuelve cuando la persona toca el mouse, el teclado o la
  // pantalla, o vuelve a la pestaña. El cartel de la sala caída sigue con su
  // botón, y al reloj de Cowork va «dormido» (no se paga).
  esperarALaPersonaRef.current = (razon?: DisconnectReason | null) => {
    if (!ultimaConexionRef.current) return; // salió a propósito
    soltarEsperaDeRed(esperaDeRedRef);
    soltarEsperaDeLaPersona(esperaDeLaPersonaRef);
    reentradasRef.current = 0;
    setIsReconnecting(false);
    setEquipoDormido(true);
    console.info("[LiveKit] El equipo se durmió: no se vuelve solo, se espera a la persona");
    const volver = () => {
      soltarEsperaDeLaPersona(esperaDeLaPersonaRef);
      setEquipoDormido(false);
      const d = ultimaConexionRef.current;
      if (!d) return;
      const entrando = connect(d.roomName, d.participantName, d.isAdmin, opcionesDeVuelta(d.options));
      const intentoDeReentrada = intentoRef.current;
      entrando.catch(() => {
        // Cambiar de llamada o salir invalida esta promesa. Su error tardío no
        // puede volver a conectar (y cortar) la sala que la persona abrió después.
        if (intentoDeReentrada === intentoRef.current) programarReentradaRef.current(razon);
      });
    };
    const alVolverALaPestana = () => { if (document.visibilityState === "visible") volver(); };
    // Sin «focus»: al despertar, el navegador puede devolverle el foco a la
    // ventana sin que nadie la toque.
    const gestos = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"] as const;
    for (const g of gestos) window.addEventListener(g, volver, { passive: true });
    document.addEventListener("visibilitychange", alVolverALaPestana);
    esperaDeLaPersonaRef.current = () => {
      for (const g of gestos) window.removeEventListener(g, volver);
      document.removeEventListener("visibilitychange", alVolverALaPestana);
    };
  };

  // ── Disconnect ─────────────────────────────────────────────────
  const disconnect = useCallback(() => {
    reservaRef.current?.soltar();
    reservaRef.current = null;
    quiereCamaraRef.current = false;
    vueltaRef.current = null;
    vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
    // Salir a propósito también apaga la re-entrada automática.
    soltarEsperaDeRed(esperaDeRedRef);
    soltarEsperaDeLaPersona(esperaDeLaPersonaRef);
    setEquipoDormido(false);
    ultimaConexionRef.current = null;
    reentradasRef.current = 0;
    pararMuestreoRef.current?.();
    borrarLlamadaEnCurso();
    clearSyncInterval();
    clearBackgroundReapplyTimer();
    cleanupAudioResumeListeners();
    bgQueueInFlightRef.current = false;
    bgApplyQueueRef.current = Promise.resolve(true);
    void disposeBackgroundProcessor();
    try { ncProcessorRef.current?.destroy(); } catch {}
    ncProcessorRef.current = null;
    ncEnabledRef.current = false;
    setEstadoNC("sin_micro");
    intentoRef.current++;
    const saliendo = roomRef.current;
    roomRef.current = null;
    if (saliendo) {
      quitarLlamadaActiva(saliendo.name, saliendo);
      void saliendo.disconnect(true);
    }
    // Salir a propósito: el Disconnected de la sala llega después y ya no es la
    // vigente, así que la razón se deja acá. Sin esto, salir o cambiar de sala
    // se leía como una caída.
    setRazonDeSalida(DisconnectReason.CLIENT_INITIATED);
    connectingRef.current = false;
    holdLocalVideoUntilBackgroundRef.current = false;
    setParticipants([]);
    setChatMessages([]);
    setIsScreenSharing(false);
    setIsHandRaised(false);
    setIsReconnecting(false);
    setActiveSpeaker(null);
    handRaisedMap.current = {};
    setConnectionState(ConnectionState.Disconnected);
  }, [clearSyncInterval, clearBackgroundReapplyTimer, cleanupAudioResumeListeners, disposeBackgroundProcessor]);

  // ── Mic toggle ────────────────────────────────────────────────
  // Cuando el silencio lo pide otra persona, LiveKit lo aplica en el servidor y
  // acá llega el mismo evento que cuando uno se mutea solo. Se marca el momento
  // del muteo propio para poder distinguirlos: sin eso, a quien lo silencian se
  // le corta el micro sin ninguna explicacion y sigue hablando al vacio.

  // Re-aplicar el noise cancellation al track de micrófono VIGENTE.
  //
  // El procesador se engancha a UN LocalTrack. Apagar y prender el micro (o el
  // fallback de cambio de dispositivo, que hace disable/enable) crea un track
  // NUEVO — y nadie volvía a aplicar el procesador: el botón de NC quedaba
  // diciendo "activado" mientras el NC ya no existía. El botón verde mintiendo,
  // otra vez. (El camino feliz de switchActiveDevice NO lo pierde: LiveKit
  // reinicia el track por dentro y llama al restart() del procesador.)
  /** El filtro dejó de funcionar andando: se apaga para que el micrófono vuelva
   *  crudo (al parar el procesador LiveKit vuelve a publicar el track original)
   *  y se avisa. Mejor ruido que silencio: así quedó Andrea el 10/09 sin saberlo. */
  //  Como es obligatoria, la intención NO se apaga: el próximo micrófono nuevo
  //  (desmutear, cambiar de dispositivo, reparar) la vuelve a intentar.
  const apagarNCPorFallo = useCallback(async (motivo: string) => {
    const room = roomRef.current;
    console.warn("[LiveKit] cancelación de ruido apagada por fallo:", motivo);
    try {
      const micPub = Array.from(room?.localParticipant.audioTrackPublications.values() ?? []).find(
        (p) => p.source === Track.Source.Microphone,
      );
      await (micPub?.track as LocalAudioTrack | undefined)?.stopProcessor?.();
    } catch { /* el procesador ya estaba caído */ }
    ncProcessorRef.current = null;
    setEstadoNC(leerEstadoNC(room ?? null));
    if (ncFalloAvisadoRef.current) return;
    ncFalloAvisadoRef.current = true;
    toast.warning(traducir("shared.call.ncOff"), {
      id: "nc-fallo",
      description: traducir("shared.call.ncOffDesc"),
      duration: 10000,
    });
  }, [leerEstadoNC]);
  alFallarNCRef.current = apagarNCPorFallo;

  const reapplyNC = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !ncEnabledRef.current) return;
    try {
      const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
        (p) => p.source === Track.Source.Microphone,
      );
      const t = micPub?.track as LocalAudioTrack | undefined;
      if (!t) return;
      // Si el track vigente ya tiene un procesador, no hay nada que reponer.
      if (t.getProcessor?.()) return;
      // El procesador viejo quedó huérfano (su track murió): se destruye para
      // no filtrar AudioContexts.
      if (ncProcessorRef.current) { try { await ncProcessorRef.current.destroy(); } catch { /* noop */ } }
      const processor = new NoiseSuppresionTrackProcessor((m) => alFallarNCRef.current(m));
      ncProcessorRef.current = processor;
      await t.setProcessor(processor as unknown as Parameters<LocalAudioTrack["setProcessor"]>[0]);
      console.info("[LiveKit] Noise cancellation re-aplicado al track nuevo del micrófono");
    } catch (err) {
      console.warn("[LiveKit] no pude re-aplicar el noise cancellation:", err);
    } finally {
      setEstadoNC(leerEstadoNC(room));
    }
  }, [leerEstadoNC]);

  // Volver a PEDIRLE el micrófono al sistema. Es lo único que devuelve el audio
  // cuando LiveKit ya vació el emisor: con la publicación viva, prender el micro
  // solo hace `unmute()` y ni siquiera vuelve a mirar el dispositivo.
  // El mismo consejo que da `repararMicro` cuando falla, para los dos caminos
  // de `toggleMic` que hasta hoy solo escribían en la consola.
  // ⚠️ ID PROPIO, no el de `repararMicro`. sonner REEMPLAZA el toast cuando el
  // id coincide, y al reemplazarlo pierde la `action`. Con el id compartido,
  // este aviso de 15 s pisaba el toast permanente que lleva el botón «Reparar»
  // — o sea que tocar el botón del micro te borraba la única cura a mano.
  const avisarMicroIrrecuperable = useCallback(() => {
    toast.error(traducir("shared.call.micWontStart"), {
      id: "mic-no-enciende",
      description: traducir("shared.call.micWontStartDesc"),
      duration: 15000,
    });
  }, []);

  const repararMicro = useCallback(async (automatica = false) => {
    const room = roomRef.current;
    if (!room) return;
    const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
      (p) => p.source === Track.Source.Microphone,
    );
    const t = micPub?.track as LocalAudioTrack | undefined;
    if (!t) return;
    const cancelar = () => !!silencioMovilRef.current || (automatica && esperarParaRecapturar()) || roomRef.current !== room ||
      room.state !== ConnectionState.Connected || !room.localParticipant.isMicrophoneEnabled ||
      interruptorMicRef.current.enCamino() || micPub?.track !== t || micPub.isMuted || t.isMuted;
    if (cancelar()) return;
    if (!automatica) reintentarAudioMovil();
    // ⚠️ La reparación AUTOMÁTICA no puede usar el id del aviso permanente.
    // sonner fusiona por id y le pisaría la `duration: Infinity` al único aviso
    // que lleva el botón «Reparar»: se autodestruiría a los 15 s sin que nadie
    // lo haya tocado, y la persona quedaría muda y sin botón. Eso era aceptable
    // cuando repararMicro solo corría por un clic; ahora lo dispara el vigilante.
    const avisoId = automatica ? "mic-reparando-solo" : ID_AVISO_MIC_SIN_SALIDA;
    try {
      toast.loading(traducir("shared.call.micReconnecting"), { id: avisoId });
      // ⚠️ Soltar el procesador ANTES de re-pedir el micrófono. LiveKit llama a
      // `processor.restart()` DENTRO de `setMediaStreamTrack`, antes del
      // `replaceTrack`: si la cadena de cancelación de ruido falla ahí, aborta
      // la re-adquisición entera y deja a la persona muda. Volver a tener el
      // micrófono es lo único irrenunciable; el filtro lo repone `reapplyNC`.
      try { await t.stopProcessor?.(); } catch { /* no había procesador */ }
      try {
        if (cancelar()) { toast.dismiss(avisoId); return; }
        await t.restartTrack(getDeviceConstraint(preferredDevicesRef.current.audioDeviceId));
      } finally {
        // En un `finally`: si el restart falla, el procesador ya fue soltado
        // arriba y sin esto la persona se quedaba sin cancelación de ruido el
        // resto del episodio, sin que nadie se lo dijera.
        await reapplyNC();
      }
      if (cancelar()) { toast.dismiss(avisoId); return; }
      micVigiladoRef.current = null;        // la pista cruda cambió: hay que volver a vigilarla
      vigilarMicro(room);
      toast.success(traducir("shared.call.micReconnected"), { id: avisoId, duration: 6000, action: undefined });
    } catch (err) {
      console.error("[LiveKit] no pude reparar el micrófono:", err);
      toast.error(traducir("shared.call.micReconnectFailed"), {
        id: avisoId,
        description: traducir("shared.call.micReconnectFailedDesc"),
        duration: 15000,
      });
    }
  }, [reapplyNC, vigilarMicro]);
  repararMicroRef.current = repararMicro;

  // ── EL VIGILANTE DEL SALIENTE ───────────────────────────────────────────────
  //
  // El audio ENTRANTE tenía desde el 14/09 un vigilante que corre cada 3 s y se
  // repara solo (RoomAudioSink). El SALIENTE no tenía ninguno: se arregló con
  // avisos que dependen de que LiveKit emita un evento Y de que una persona
  // toque un botón. Los dos supuestos fallan justo en el caso que importa —hay
  // caminos que no emiten ningún evento, y el aviso se dibuja en la ventana de
  // Maven, que es la que quien comparte pantalla dejó atrás—. Por eso la gente
  // terminaba saliendo y volviendo a entrar a la llamada.
  //
  // Esto cuelga del intervalo de 3 s que ya existía, a propósito: no agrega un
  // temporizador nuevo ni seis sitios más donde haya que acordarse de limpiarlo.
  // La DECISIÓN (cuándo está roto, cada cuánto se puede reintentar, cuántas
  // veces) vive en `lib/audioDeLaLlamada.ts` como función pura y con pruebas:
  // su modo de fallo peligroso no es no reparar, es reparar EN BUCLE, y eso hay
  // que poder probarlo sin una llamada de verdad. Acá queda solo el cableado.
  const memoriaVigilanteRef = useRef<MemoriaDelVigilante>(MEMORIA_VIGILANTE_VACIA);
  vigilarSalidaDelMicroRef.current = (alVolver = false) => {
    if (silencioMovilRef.current || esperarParaRecapturar() || interruptorMicRef.current.enCamino()) return;
    const room = roomRef.current;
    const micPub = room
      ? Array.from(room.localParticipant.audioTrackPublications.values()).find(
          (p) => p.source === Track.Source.Microphone,
        )
      : undefined;
    const t = micPub?.track as LocalAudioTrack | undefined;
    // La pista CRUDA: con un procesador puesto, `mediaStreamTrack` es la salida
    // del filtro, que la fabricamos nosotros y nunca se marca `muted`.
    const cruda = (t as unknown as { _mediaStreamTrack?: MediaStreamTrack } | undefined)?._mediaStreamTrack
      ?? t?.mediaStreamTrack;
    // Si el teléfono solo pausó el envío, reutilizar la pista sin pedir otro
    // micro. Nunca desmutear a la persona ni una publicación silenciada.
    if (alVolver && room?.localParticipant.isMicrophoneEnabled && t?.isUpstreamPaused &&
        !micPub?.isMuted && !t.isMuted && cruda?.readyState === "live" && cruda.enabled && !cruda.muted) {
      void t.resumeUpstream().catch(() => { /* el vigilante vuelve a comprobar */ });
      return;
    }
    const { reparar, memoria } = decidirSiRepararElMicro(
      {
        conectado: !!room && room.state === ConnectionState.Connected,
        micEncendido: !!room?.localParticipant.isMicrophoneEnabled && !micPub?.isMuted && !t?.isMuted,
        hayPista: !!t,
        upstreamPausado: !!t?.isUpstreamPaused,
        estadoDeLaPista: cruda?.readyState ?? null,
        silenciadaPorElSistema: !!cruda?.muted,
      },
      memoriaVigilanteRef.current,
      Date.now(),
    );
    memoriaVigilanteRef.current = memoria;
    if (!reparar) return;
    console.warn("[LiveKit] el micrófono no está saliendo al aire; reparando solo (intento", memoria.reparaciones, ")");
    const miSello = memoria.reparandoDesde;
    void repararMicroRef.current(true).finally(() => {
      // Se marca terminada SOLO si sigue siendo la mía: si esta reparación se
      // colgó, venció a los 30 s y arrancó otra, limpiar a ciegas le borraría
      // la marca a la nueva. Si la promesa NUNCA se asienta, `reparandoDesde`
      // vence solo dentro de la función pura: el vigilante no queda muerto.
      if (memoriaVigilanteRef.current.reparandoDesde === miSello) {
        memoriaVigilanteRef.current = { ...memoriaVigilanteRef.current, reparandoDesde: 0 };
      }
    });
  };

  // Lo que hace DE VERDAD el botón del micrófono. Lo llama el interruptor
  // (lib/microAlInstante.ts), uno a la vez y con lo último que se pidió: el
  // botón ya cambió de color antes de que esto empiece.
  const aplicarMic = useCallback(async (shouldEnable: boolean) => {
    const room = roomRef.current;
    if (!room) throw new Error("sin sala");
    // El micrófono que se estaba preparando al entrar: se espera (nunca tira)
    // para no publicar una segunda pista encima de la que viene en camino.
    if (micPreparadoRef.current) await micPreparadoRef.current;
    if (roomRef.current !== room) throw new Error("la sala cambió");
    // Apagar y prender es lo PRIMERO que hace cualquiera cuando no lo oyen, y
    // hasta hoy no servía de nada: con la publicación viva LiveKit solo llama
    // `unmute()` e ignora las restricciones, así que si el emisor estaba vacío
    // seguía vacío — y el botón volvía a verde. Si la pista necesita que se la
    // vuelvan a pedir al sistema, se la pedimos antes de prender.
    if (shouldEnable) {
      if (silencioMovilRef.current) return;
      reintentarAudioMovil();
      const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
        (p) => p.source === Track.Source.Microphone,
      );
      const t = micPub?.track as LocalAudioTrack | undefined;
      // ⚠️ ACÁ ESTABA `needsReAcquisition`, Y ERA UNA TRAMPA. Esa propiedad de
      // LiveKit incluye `!enabled` (LocalTrack.ts:402) y silenciar el micro
      // pone `enabled = false` (LocalTrack.ts:394): o sea que DESPUÉS DE
      // CUALQUIER SILENCIO era siempre verdadera. Lo que se escribió el 14/09
      // para un caso raro terminó siendo el camino de TODOS los desmuteos, y
      // cada uno mataba la pista y pedía el micrófono al sistema de nuevo.
      //
      // Eso importa porque `restartTrack` PARA la pista vieja ANTES de pedir
      // la nueva (LocalTrack.ts:353-360): si ese pedido falla —el dispositivo
      // lo tomó otro programa, que es justo lo que pasa al compartir pantalla
      // con audio— queda una pista MUERTA en el emisor. Y ese estado no emite
      // `mute`, ni `ended`, ni `UpstreamPaused`, que son los eventos que
      // vigilamos: nadie te oye y no hay un solo aviso. Es lo que reportó
      // Mónica el 18/09 («debíamos salir e ingresar de nuevo»).
      //
      // Ahora se mira la pista CRUDA y solo se vuelve a pedir el dispositivo
      // si está rota DE VERDAD. Un desmuteo normal vuelve a ser un `unmute()`
      // seco, sin getUserMedia y sin riesgo. El caso `ended` lo cubre LiveKit
      // por su cuenta dentro de `unmute()` (LocalAudioTrack.ts:68-82).
      const cruda = (t as unknown as { _mediaStreamTrack?: MediaStreamTrack } | undefined)?._mediaStreamTrack
        ?? t?.mediaStreamTrack;
      const rotaDeVerdad = !!cruda && (cruda.readyState !== "live" || cruda.muted);
      // ⚠️ Y ADEMÁS tras un silencio LARGO. Sacar el re-pedido del todo perdía
      // una cura accidental que hoy funciona todos los días: la pausa de
      // Cowork apaga el micro y lo prende 20-30 min después, y en el medio la
      // máquina pudo dormirse o el sistema re-rutear el dispositivo. Eso deja
      // la pista `live` y sin `muted` pero entregando silencio, que no lo
      // detecta nadie. El churn que causaba el bug eran los silencios CORTOS
      // —desmutear cada pocos segundos—, y esos quedan fuera.
      //
      // SOLO EN COWORK (Alvaro, 28/11/2026). Fuera de Cowork esto re-pedía el
      // micrófono y rearmaba la cancelación de ruido en casi cada desmuteo
      // (en un Meet uno pasa más de un minuto callado todo el tiempo): era lo
      // que hacía lento el botón. La cura era para la pausa de Cowork; afuera
      // queda solo la pista rota de verdad.
      const silencioLargo = esSalaDeCowork(room.name)
        && meSilencieYoRef.current > 0
        && Date.now() - meSilencieYoRef.current > 60_000;
      if (t && (rotaDeVerdad || silencioLargo)) {
        try { await t.restartTrack(getDeviceConstraint(preferredDevicesRef.current.audioDeviceId)); }
        catch (err) {
          // Antes esto era un console.warn a secas y la persona no veía NADA.
          console.warn("[LiveKit] no pude re-pedir el micrófono al prenderlo:", err);
          avisarMicroIrrecuperable();
        }
      }
    }
    if (roomRef.current !== room || (shouldEnable && silencioMovilRef.current)) return;
    if (!shouldEnable) meSilencieYoRef.current = Date.now();
    await room.localParticipant.setMicrophoneEnabled(
      shouldEnable,
      shouldEnable ? getDeviceConstraint(preferredDevicesRef.current.audioDeviceId) : undefined,
    );
    if (shouldEnable && silencioMovilRef.current) {
      await room.localParticipant.setMicrophoneEnabled(false);
      return;
    }
    // Encender el micro crea un track nuevo → el NC hay que volver a ponerlo.
    // Si se está armando el de la entrada, se espera a ese (no se arma otro).
    if (shouldEnable) {
      if (ncPreparadoRef.current) await ncPreparadoRef.current;
      await reapplyNC();
      vigilarMicro(room);
    }
    // Ensure remote audio playback is unblocked (browsers require a user gesture).
    // toggleMic is always invoked by a user gesture, so this is the right moment.
    if (!room.canPlaybackAudio) {
      room.startAudio().catch(() => {});
    }
    // Encendido: la marca deja de tener sentido hasta el próximo silencio.
    if (shouldEnable) meSilencieYoRef.current = 0;
    refreshParticipants();
    setTimeout(() => refreshParticipants(), 180);
  }, [refreshParticipants, reapplyNC, vigilarMicro, avisarMicroIrrecuperable]);
  aplicarMicRef.current = aplicarMic;
  // Falló: el interruptor ya devolvió el botón a lo real. Sin el aviso, tocar el
  // micro y que no pase nada era indistinguible de que la app estuviera colgada.
  alFallarMicRef.current = (err: unknown) => {
    console.error("Mic toggle error:", err);
    avisarMicroIrrecuperable();
    refreshParticipants();
  };

  // El botón: cambia al tocar y los toques seguidos se juntan (queda lo último).
  const toggleMic = useCallback(async () => {
    if (!roomRef.current) return;
    await interruptorMic.alternar();
  }, [interruptorMic]);
  const activarMicTrasInterrupcion = useCallback(async () => {
    const room = roomRef.current;
    const bloqueo = silencioMovilRef.current;
    if (!room || !bloqueo || interruptorMic.enCamino()) return;
    if (!await reintentarAudioMovil()) return;
    if (roomRef.current !== room || silencioMovilRef.current !== bloqueo ||
        room.state !== ConnectionState.Connected || interruptorMic.enCamino()) return;
    // Si falló silenciar la publicación, no comunicar un éxito ficticio.
    if (room.localParticipant.isMicrophoneEnabled) await interruptorMic.poner(false);
    if (roomRef.current !== room || silencioMovilRef.current !== bloqueo || room.localParticipant.isMicrophoneEnabled) return;
    silencioMovilRef.current = null;
    await interruptorMic.poner(true);
    if (roomRef.current !== room || silencioMovilRef.current) return;
    if (room.localParticipant.isMicrophoneEnabled) setMicTrasInterrupcion(false);
    else silencioMovilRef.current = bloqueo;
  }, [interruptorMic]);
  // Lo que la persona pidió por último (o lo real si no hay nada en camino). La
  // pausa decide con esto: si alguien acaba de tocar «prender» y entra la pausa,
  // la pausa lo apaga en vez de dejarlo prendido al terminar el cambio.
  const micQuerido = useCallback(() => interruptorMic.querido(), [interruptorMic]);

  // ── El micrófono CALLADO de la entrada (28/11/2026) ──
  // Se pide, se silencia ANTES de publicar (nunca sale al aire ni un instante)
  // y se publica así. La cancelación de ruido se arma de una vez, en segundo
  // plano. Cualquier fallo (sin permiso, sin micrófono, navegador viejo) deja
  // todo como antes: el primer «prender» pide el micrófono como siempre.
  prepararMicroCalladoRef.current = async (room: Room, audioDeviceId?: string) => {
    const lp = room.localParticipant as Room["localParticipant"] & {
      createTracks?: Room["localParticipant"]["createTracks"];
      publishTrack?: Room["localParticipant"]["publishTrack"];
    };
    if (typeof lp.createTracks !== "function" || typeof lp.publishTrack !== "function") return;
    if (lp.getTrackPublication?.(Track.Source.Microphone)) return;
    let pista: LocalAudioTrack | undefined;
    try {
      const pistas = await lp.createTracks({ audio: getDeviceConstraint(audioDeviceId) ?? true });
      pista = pistas.find((t) => t.kind === "audio") as LocalAudioTrack | undefined;
      for (const otra of pistas) if (otra !== pista) otra.stop();
      if (!pista) return;
      // Sellado como silencio propio: el aviso «alguien te silenció» no salta.
      meSilencieYoRef.current = Date.now();
      await pista.mute();
      if (roomRef.current !== room || room.state === ConnectionState.Disconnected) { pista.stop(); return; }
      await lp.publishTrack(pista, { source: Track.Source.Microphone });
      vigilarMicro(room);
      console.info("[LiveKit] micrófono listo y silenciado desde la entrada");
    } catch (err) {
      console.info("[LiveKit] el micrófono no quedó listo al entrar; se pedirá al prenderlo:", err);
      try { pista?.stop(); } catch { /* noop */ }
      return;
    }
    if (ncEnabledRef.current) {
      const nc = reapplyNC().catch(() => { /* sin filtro pero con micrófono */ });
      ncPreparadoRef.current = nc;
      void nc.finally(() => { if (ncPreparadoRef.current === nc) ncPreparadoRef.current = null; });
    }
  };

  // ── Interruptor de la cancelación de ruido (vuelve el 19/11/2026) ──
  // Se aplica EN VIVO, sin salir de la llamada. Apagar = se para el procesador
  // y LiveKit vuelve a publicar el micrófono tal cual (capturado con el
  // noiseSuppression del navegador; si DeepFilterNet lo había apagado, la
  // cadena se lo devuelve al destruirse). Prender = se engancha el procesador
  // al micrófono vigente (reapplyNC). Se guarda por navegador.
  const toggleCancelacionRuido = useCallback(async () => {
    const prender = !ncUsuarioRef.current;
    ncUsuarioRef.current = prender;
    setNcActivada(prender);
    saveNCPreference(prender);
    const room = roomRef.current;
    if (!room) return;
    ncEnabledRef.current = prender && supportsNoiseSuppression();
    if (prender) {
      ncFalloAvisadoRef.current = false;
      await reapplyNC();
    } else {
      try {
        const micPub = Array.from(room.localParticipant.audioTrackPublications.values()).find(
          (p) => p.source === Track.Source.Microphone,
        );
        await (micPub?.track as LocalAudioTrack | undefined)?.stopProcessor?.();
      } catch { /* ya no había procesador */ }
      if (ncProcessorRef.current) { try { await ncProcessorRef.current.destroy(); } catch { /* noop */ } }
      ncProcessorRef.current = null;
      console.info("[LiveKit] cancelación de ruido apagada por la persona");
    }
    setEstadoNC(leerEstadoNC(room));
  }, [reapplyNC, leerEstadoNC]);

  // ── Camera toggle ─────────────────────────────────────────────
  const toggleCam = useCallback(async () => {
    const room = roomRef.current;
    if (!room || camToggleInFlightRef.current) return;

    camToggleInFlightRef.current = true;

    try {
      const currentlyEnabled = hasActiveCameraPublication(room) || room.localParticipant.isCameraEnabled;

      if (!currentlyEnabled) {
        // La persona la quiere prendida: si después se cae sola, el vigilante la repara.
        quiereCamaraRef.current = true;
        vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
        // Optimistic UI: show cam on immediately
        setIsCamOn(true);

        // DON'T dispose the processor when turning ON — we'll reuse or re-attach it
        bgAttachedTrackRef.current = null;

        const shouldGateVideoUntilBackground = backgroundEffectRef.current !== "none";
        if (shouldGateVideoUntilBackground) {
          bgFailureCooldownUntilRef.current = 0;
          holdLocalVideoUntilBackgroundRef.current = true;
          refreshParticipants();
        }

        const cameraEnabled = await enableCameraWithRecovery(room, preferredDevicesRef.current.videoDeviceId);

        if (cameraEnabled) {
          setFalloDeCamara(null);
          refreshParticipants();
          // User-driven camera ON: allow background apply attempts again.
          skipAutoBackgroundRestoreRef.current = false;

          if (shouldGateVideoUntilBackground) {
            const applied = await applyBackgroundBeforeLocalVideoVisible(room);
            if (!applied) {
              scheduleDeferredBackgroundReapply(room, 280);
            }
          }
        } else if (shouldGateVideoUntilBackground) {
          setFalloDeCamara(causaDeFalloDeCamara(ultimoErrorCamaraRef.current));
          holdLocalVideoUntilBackgroundRef.current = false;
          refreshParticipants();
        } else {
          // La tocó y no prendió: se le dice por qué (y el vigilante sigue probando).
          setFalloDeCamara(causaDeFalloDeCamara(ultimoErrorCamaraRef.current));
          setIsCamOn(false);
        }
      } else {
        // La apagó la persona (o la pausa / el momento privado): no se repara.
        quiereCamaraRef.current = false;
        setFalloDeCamara(null);
        // Optimistic UI: show cam off immediately
        setIsCamOn(false);

        // Keep processor warm (disabled mode) so repeated camera refreshes
        // don't constantly rebuild ML resources and freeze the tab.
        const processor = bgProcessorRef.current;
        const currentCamTrack = getLocalCameraTrack(room);
        if (currentCamTrack && bgAttachedTrackRef.current === currentCamTrack) {
          try {
            await withTimeout(Promise.resolve(currentCamTrack.stopProcessor?.()), 1000, "bg-stop-on-cam-off");
          } catch {}
        }

        bgAttachedTrackRef.current = null;
        bgLastAppliedEffectRef.current = "none";

        if (processor?.switchTo) {
          try {
            await withTimeout(Promise.resolve(processor.switchTo({ mode: "disabled" })), 1200, "bg-disable-on-cam-off");
          } catch {}
        }

        await room.localParticipant.setCameraEnabled(false);
      }

      const camActive = hasActiveCameraPublication(room);
      setIsCamOn(camActive);
      refreshParticipants();
    } catch (err) {
      console.error("[LiveKit] Camera toggle error:", err);
      try {
        await disposeBackgroundProcessor();
      } catch {}
      setIsCamOn(hasActiveCameraPublication(room));
      refreshParticipants();
    } finally {
      camToggleInFlightRef.current = false;
    }
  }, [refreshParticipants, hasActiveCameraPublication, enableCameraWithRecovery, getLocalCameraTrack, disposeBackgroundProcessor, applyBackgroundBeforeLocalVideoVisible, scheduleDeferredBackgroundReapply]);

  /** ¿La cámara va a volver sola al terminar este corte? Con un valor, además lo
   *  cambia: la pausa la cancela y volver de la pausa la pide otra vez. */
  const camaraAlVolver = useCallback((cambiar?: boolean): boolean => {
    const v = vueltaRef.current;
    const iba = camaraAlVolverDe(v, Date.now());
    if (v && cambiar !== undefined) v.camara = cambiar;
    return iba;
  }, []);

  // ── El vigilante de la cámara (19/11/2026, lib/falloDeCamara.ts) ──────────
  // Si la persona la tenía prendida y se cae sola (otro programa la tomó, el
  // equipo se durmió, se desconectó), se vuelve a pedir: dos vueltas para no
  // pelear con un cambio de perfil, tres intentos seguidos y después cada 30 s.
  // Si no hay caso, el cartel dice por qué. Lo que la persona apagó (o la
  // pausa, o el momento privado) no se toca: eso pasa por toggleCam.
  const reparandoCamaraRef = useRef(false);

  // PRENDIDA PERO SIN IMAGEN (16/12/2026, lib/imagenDeCamara.ts). La pista está
  // viva y publicada, pero no llega un solo cuadro: recuadro negro sin aviso.
  // Primero se saca el fondo (si es lo que se trabó, la cámara sola se ve); si la
  // cámara tampoco da imagen, se dice y se reinicia, cada 30 s como mucho.
  const imagenRef = useRef<{ cuadros: number | null; sospechas: number; ultimoArreglo: number }>({ cuadros: null, sospechas: 0, ultimoArreglo: 0 });
  const revisarImagen = useCallback(async (room: Room, cruda: MediaStreamTrack) => {
    const m = imagenRef.current;
    const bien = () => { m.sospechas = 0; setFalloDeCamara((f) => (f ? null : f)); };
    // Escondida, el navegador frena los videos: ahí no se puede probar nada.
    if (camToggleInFlightRef.current || reparandoCamaraRef.current || document.visibilityState !== "visible") {
      m.cuadros = null; m.sospechas = 0;
      return;
    }
    const pista = getLocalCameraTrack(room) as LocalVideoTrack | null;
    if (!pista) return;
    const cuadros = await cuadrosEnviados(pista.sender);
    const quieta = cruda.muted || cuadrosQuietos(m.cuadros, cuadros);
    m.cuadros = cuadros;
    if (!quieta) { bien(); return; }
    if (++m.sospechas < SOSPECHAS_ANTES_DE_PROBAR) return;
    reparandoCamaraRef.current = true;
    try {
      const sigue = () => roomRef.current === room && getLocalCameraTrack(room) === pista
        && hasActiveCameraPublication(room) && !camToggleInFlightRef.current;
      if (await daImagen(pista.mediaStreamTrack)) { if (sigue()) bien(); return; }
      if (!sigue() || document.visibilityState !== "visible") return;
      if (Date.now() - m.ultimoArreglo < REINTENTO_LENTO_MS) return;
      m.ultimoArreglo = Date.now();
      falloCamaraParaSaludRef.current = "sin_imagen";
      const conFondo = !!bgProcessorRef.current;
      console.warn("[LiveKit] la cámara está prendida pero no da imagen; la reinicio", { conFondo, muted: cruda.muted });
      camToggleInFlightRef.current = true;
      try {
        if (conFondo) {
          // El fondo no vuelve solo en esta llamada: sería trabarse otra vez.
          skipAutoBackgroundRestoreRef.current = true;
          try { await withTimeout(Promise.resolve(pista.stopProcessor?.()), 1500, "bg-stop-sin-imagen"); } catch { /* sigue abajo */ }
          await disposeBackgroundProcessor();
          setFondoCorregido("none");
          if (await daImagen(pista.mediaStreamTrack)) { refreshParticipants(); bien(); return; }
        }
        setFalloDeCamara("sin_imagen");
        await withTimeout(pista.restartTrack(getVideoConstraint(preferredDevicesRef.current.videoDeviceId)), 10_000, "cam-restart");
        if (await daImagen(pista.mediaStreamTrack)) { refreshParticipants(); bien(); }
      } finally {
        camToggleInFlightRef.current = false;
      }
    } catch (err) {
      console.warn("[LiveKit] no pude reiniciar la cámara sin imagen:", err);
    } finally {
      m.cuadros = null;
      reparandoCamaraRef.current = false;
    }
  }, [getLocalCameraTrack, hasActiveCameraPublication, disposeBackgroundProcessor, refreshParticipants]);

  useEffect(() => {
    const tic = async () => {
      const room = roomRef.current;
      const conectado = !!room && room.state === ConnectionState.Connected;
      if (!room || !conectado) { vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL; return; }
      const activa = hasActiveCameraPublication(room);
      if (activa && !camToggleInFlightRef.current) quiereCamaraRef.current = true;
      const t = getLocalCameraTrack(room) as { _mediaStreamTrack?: MediaStreamTrack; mediaStreamTrack?: MediaStreamTrack } | null;
      const cruda = t?._mediaStreamTrack ?? t?.mediaStreamTrack;
      const caida = !activa || !cruda || cruda.readyState !== "live";
      if (!caida) {
        vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
        await revisarImagen(room, cruda);
        return;
      }
      imagenRef.current = { cuadros: null, sospechas: 0, ultimoArreglo: 0 };
      const { reparar, memoria } = decidirRepararCamara(
        { conectado, quiere: quiereCamaraRef.current, ocupado: camToggleInFlightRef.current || reparandoCamaraRef.current, caida },
        vigilanteCamaraRef.current,
        Date.now(),
      );
      vigilanteCamaraRef.current = memoria;
      if (!reparar) return;
      reparandoCamaraRef.current = true;
      camToggleInFlightRef.current = true;
      try {
        console.warn("[LiveKit] la cámara se cayó sola; la vuelvo a pedir (intento", memoria.intentos, ")");
        const ok = await enableCameraWithRecovery(room, preferredDevicesRef.current.videoDeviceId);
        if (ok) {
          setIsCamOn(true);
          setFalloDeCamara(null);
          vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
          refreshParticipants();
        } else if (memoria.intentos >= REINTENTOS_ANTES_DE_AVISAR) {
          setFalloDeCamara(causaDeFalloDeCamara(ultimoErrorCamaraRef.current));
        }
      } catch (err) {
        console.warn("[LiveKit] no pude reparar la cámara:", err);
      } finally {
        reparandoCamaraRef.current = false;
        camToggleInFlightRef.current = false;
      }
    };
    const id = window.setInterval(() => { void tic(); }, VIGILAR_CAMARA_MS);
    return () => window.clearInterval(id);
  }, [hasActiveCameraPublication, getLocalCameraTrack, enableCameraWithRecovery, refreshParticipants, revisarImagen]);

  /** El botón «Reintentar» del cartel: borra la cuenta y la pide ya. */
  const reintentarCamara = useCallback(async () => {
    vigilanteCamaraRef.current = VIGILANTE_CAMARA_INICIAL;
    const room = roomRef.current;
    if (!room || camToggleInFlightRef.current) return;
    if (hasActiveCameraPublication(room)) {
      // Prendida sin imagen: se reinicia ya, sin esperar al próximo intento.
      const pista = falloDeCamaraRef.current === "sin_imagen" ? getLocalCameraTrack(room) as LocalVideoTrack | null : null;
      if (!pista) { setFalloDeCamara(null); return; }
      camToggleInFlightRef.current = true;
      try {
        await withTimeout(pista.restartTrack(getVideoConstraint(preferredDevicesRef.current.videoDeviceId)), 10_000, "cam-restart");
        if (await daImagen(pista.mediaStreamTrack)) { setFalloDeCamara(null); refreshParticipants(); }
      } catch (err) {
        console.warn("[LiveKit] no pude reiniciar la cámara:", err);
      } finally {
        camToggleInFlightRef.current = false;
      }
      return;
    }
    quiereCamaraRef.current = true;
    camToggleInFlightRef.current = true;
    try {
      const ok = await enableCameraWithRecovery(room, preferredDevicesRef.current.videoDeviceId);
      if (ok) { setIsCamOn(true); setFalloDeCamara(null); refreshParticipants(); }
      else setFalloDeCamara(causaDeFalloDeCamara(ultimoErrorCamaraRef.current));
    } finally {
      camToggleInFlightRef.current = false;
    }
  }, [hasActiveCameraPublication, getLocalCameraTrack, enableCameraWithRecovery, refreshParticipants]);

  // ── Screen share (using ref to avoid stale closure) ───────────
  const isScreenSharingRef = useRef(isScreenSharing);
  isScreenSharingRef.current = isScreenSharing;
  // En Cowork se exige la PANTALLA COMPLETA (Alvaro, 10/11): una pestaña o una
  // ventana no muestran adónde se fue la persona. Lo prende LiveKitCallView
  // solo en la sala de Cowork; en una llamada común se comparte lo que quieras.
  const exigirPantallaCompletaRef = useRef(false);
  const setExigirPantallaCompleta = useCallback((v: boolean) => { exigirPantallaCompletaRef.current = v; }, []);

  // Por qué falló la ÚLTIMA vez que se pidió la pantalla (null = no falló). El
  // Supervisor Hub lo manda en su señal para que el dueño sepa si fue el
  // permiso del computador o una falla (lib/senalDelHub.ts).
  const falloDePantallaRef = useRef<FalloDePantalla | null>(null);
  const ultimoFalloDePantalla = useCallback(() => falloDePantallaRef.current, []);

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    // Un segundo toque mientras se prepara no abre otro diálogo.
    if (preparandoPantallaRef.current) return;
    const marcarPreparando = (v: boolean) => { preparandoPantallaRef.current = v; setPreparandoPantalla(v); };
    try {
      const newState = !isScreenSharingRef.current;
      if (newState && puedeCompartirPantalla()) marcarPreparando(true);
      // `audio: true` = además del video, capturar el AUDIO de lo compartido
      // (el de la pestaña o el del sistema). Sin esto, mostrar un video o poner
      // música se veía pero no se oía.
      //
      // Depende del navegador y del sistema, y no podemos forzarlo: quien
      // comparte tiene que marcar la casilla de compartir audio en el diálogo
      // de Chrome. En macOS, Chrome solo captura el audio de una PESTAÑA, no el
      // de la pantalla completa. Si no hay audio, el video se comparte igual.
      // Los teléfonos no exponen getDisplayMedia. Se avisa ANTES de intentarlo,
      // para que el mensaje diga el motivo real en vez de un error del navegador.
      if (newState && !puedeCompartirPantalla()) {
        toast.info(traducir("shared.call.screenShareUnavailable"), {
          description: motivoDeFalloAlCompartir(null) ?? undefined,
        });
        return;
      }
      const exigir = newState && exigirPantallaCompletaRef.current;
      // EN COWORK LA PANTALLA VA SIN SONIDO (Alvaro, 18/11/2026). En la app de
      // Windows, pedir el audio de la pantalla completa trae TODO el sonido del
      // computador: la música que el chatter escucha mientras trabaja le llegaba
      // al supervisor de fondo. En Cowork la pantalla es para ver qué se hace;
      // la voz va por el micrófono. En una llamada común sí se comparte el
      // audio (mostrar un video con sonido).
      const enCowork = !!room.name && room.name.startsWith("cowork_");
      // Con la exigencia, el diálogo de Chrome abre en «Pantalla completa» y no
      // ofrece esta pestaña ni cambiar de pestaña a mitad de camino.
      const captura: ScreenShareCaptureOptions = exigir
        ? { audio: false, video: { displaySurface: "monitor" }, selfBrowserSurface: "exclude", surfaceSwitching: "exclude" }
        : { audio: newState && !enCowork };
      // El perfil (normal o liviano) se elige CADA VEZ que empieza a compartir,
      // con lo último que se sabe de su internet: la prueba de velocidad real, el
      // modo ahorro y la última muestra de la llamada (lib/perfilDePantalla.ts).
      const pruebaVigente = ultimaPruebaRef.current;
      const perfil = elegirPerfilDePantalla({
        prueba: pruebaVigente ? { subida_mbps: pruebaVigente.resultado.subida_mbps, edadMs: Date.now() - pruebaVigente.at } : null,
        ahorroActivo: ahorroRef.current.activo || prioridadVozRef.current.activa,
        limiteCam: ultimaMuestraRef.current?.limite_cam ?? null,
        limitePant: ultimaMuestraRef.current?.limite_pant ?? null,
      });
      // En Cowork, la pantalla a 5 fps (perfilDePantalla.ts, PUBLICACION_DE_PANTALLA_COWORK);
      // en el Supervisor Hub, como Meet (PUBLICACION_DE_PANTALLA_HUB).
      const pantalla = opcionesDePantalla(perfil, captura, pantallaDeTrabajoCowork(room.name), esSalaDelHub(room.name));
      if (newState) console.info(`[LiveKit] compartiendo pantalla con el perfil ${perfil}`);
      await room.localParticipant.setScreenShareEnabled(newState, pantalla.captura, pantalla.publicacion);
      if (exigir) {
        const superficie = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack?.getSettings?.().displaySurface;
        if (!esPantallaCompleta(superficie)) {
          // Eligió una pestaña o una ventana: no sirve. Se corta y se le pide de
          // nuevo; mientras tanto el reloj lo cuenta como «sin pantalla».
          await room.localParticipant.setScreenShareEnabled(false);
          setIsScreenSharing(false);
          debouncedRefresh();
          toast.error(traducir("shared.call.pantallaCompletaTitulo"), {
            description: traducir("shared.call.pantallaCompletaDesc"),
            duration: 12_000,
          });
          return;
        }
      }
      setIsScreenSharing(newState);
      if (newState) falloDePantallaRef.current = null;
      debouncedRefresh();
    } catch (err) {
      // Antes esto era un console.error a secas: quien tocaba el botón no veía
      // NADA pasar, ni siquiera un mensaje de por qué.
      console.error("Screen share error:", err);
      falloDePantallaRef.current = clasificarFalloDePantalla(err);
      const motivo = motivoDeFalloAlCompartir(err);
      if (motivo) toast.error(traducir("shared.call.screenShareFailed"), { description: motivo });
    } finally {
      marcarPreparando(false);
    }
  }, [debouncedRefresh]);

  // ── Hand raise ────────────────────────────────────────────────
  const toggleHand = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const newState = !isHandRaised;
    setIsHandRaised(newState);
    handRaisedMap.current[room.localParticipant.identity] = newState;
    const msg: DataMessage = { type: "hand", payload: { raised: newState } };
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true }
    );
    debouncedRefresh();
  }, [isHandRaised, debouncedRefresh]);

  // ── Reactions ─────────────────────────────────────────────────
  const sendReaction = useCallback((emoji: string) => {
    const room = roomRef.current;
    if (!room) return;
    const msg: DataMessage = { type: "reaction", payload: { emoji } };
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true }
    );
    setParticipants((prev) =>
      prev.map((p) =>
        p.isLocal ? { ...p, reactions: [...p.reactions, emoji] } : p
      )
    );
    setTimeout(() => {
      setParticipants((prev) =>
        prev.map((p) =>
          p.isLocal ? { ...p, reactions: p.reactions.slice(1) } : p
        )
      );
    }, 15000);
  }, []);

  // ── Chat ──────────────────────────────────────────────────────
  const sendChatMessage = useCallback((text: string) => {
    const room = roomRef.current;
    if (!room || !text.trim()) return;
    // El id y la hora los pone QUIEN ESCRIBE y viajan con el mensaje. Antes cada
    // receptor se inventaba el suyo al recibir, asi que el mismo mensaje tenia
    // un id distinto en cada pantalla — imposible fusionar historiales sin
    // duplicar todo.
    const id = `${room.localParticipant.identity}-${Date.now()}-${Math.round(performance.now())}`;
    const ts = Date.now();
    const msg: DataMessage = { type: "chat", payload: { text, id, ts } };
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true }
    );
    setChatMessages((prev) => {
      const newMessages = [
        ...prev,
        {
          id,
          sender: room.localParticipant.identity,
          senderName: room.localParticipant.name || traducir("shared.call.you"),
          content: text,
          timestamp: ts,
        },
      ];
      if (newMessages.length > MAX_CHAT_MESSAGES) {
        return newMessages.slice(newMessages.length - MAX_CHAT_MESSAGES);
      }
      return newMessages;
    });
  }, []);

  // Mandar un archivo al chat de la llamada (también lo pueden los invitados
  // sin cuenta: su token tiene canPublishData). Va por LiveKit, no se sube.
  const sendChatFile = useCallback(async (file: File, onProgress?: (p: number) => void) => {
    const room = roomRef.current;
    if (!room) throw new Error(traducir("shared.call.notInCall"));
    if (file.size > MAX_ARCHIVO_CHAT_MB * 1024 * 1024) throw new Error("too-big");
    const { id } = await room.localParticipant.sendFile(file, {
      topic: TEMA_ARCHIVO_CHAT,
      mimeType: file.type || "application/octet-stream",
      onProgress,
    });
    setChatMessages((prev) => {
      const nuevos = [...prev, {
        id,
        sender: room.localParticipant.identity,
        senderName: room.localParticipant.name || traducir("shared.call.you"),
        content: "",
        timestamp: Date.now(),
        archivo: { nombre: file.name, tipo: file.type, tamano: file.size, url: URL.createObjectURL(file) },
      }];
      return nuevos.length > MAX_CHAT_MESSAGES ? nuevos.slice(nuevos.length - MAX_CHAT_MESSAGES) : nuevos;
    });
  }, []);

  // ── Moderation ────────────────────────────────────────────────
  // ── Moderación ────────────────────────────────────────────────────────
  // ANTES esto publicaba un mensaje por el canal de datos y esperaba que el
  // cliente de la víctima se muteara o se desconectara solo: honor system. Quien
  // no quería obedecer, no obedecía. Ahora la orden la ejecuta el servidor de
  // LiveKit y la autorización la decide la base (can_moderate_livekit_room).
  const moderate = useCallback(async (action: string, payload: Record<string, unknown> = {}) => {
    const room = roomRef.current;
    if (!room?.name) throw new Error(traducir("shared.call.notInCall"));
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(
      `${SUPABASE_URL}/functions/v1/livekit-moderate`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ action, room: room.name, ...payload }),
      }
    );
    // 02/12/2026: sin tirar si la respuesta no es JSON, y el error en el idioma
    // de quien mira (el `code` de la edge), nunca «Unauthorized» ni «LiveKit …».
    const json = await jsonSeguro(res);
    if (!res.ok) throw new Error(mensajeDeError(json.code, "shared.call.actionFailed"));
    return json;
  }, []);

  const muteParticipant = useCallback(async (identity: string) => {
    await moderate("muteParticipant", { identity });
  }, [moderate]);

  const removeParticipant = useCallback(async (identity: string) => {
    await moderate("removeParticipant", { identity });
  }, [moderate]);

  const muteAllParticipants = useCallback(async () => {
    const res = await moderate("muteAll");
    return (res?.muted ?? 0) as number;
  }, [moderate]);

  // El "solo ver" de Google: le saca (o le devuelve) la capacidad de publicar.
  const setParticipantCanPublish = useCallback(async (identity: string, canPublish: boolean) => {
    await moderate("setCanPublish", { identity, canPublish });
  }, [moderate]);

  const endRoomForAll = useCallback(async () => {
    await moderate("endRoom");
  }, [moderate]);

  const setCohost = useCallback(async (identity: string, isCohost: boolean) => {
    await moderate("setCohost", { identity, isCohost });
  }, [moderate]);

  const getRoom = useCallback(() => roomRef.current, []);

  // ── Background effect ─────────────────────────────────────────
  const setBackgroundEffect = useCallback(async (effect: BackgroundEffect) => {
    backgroundEffectRef.current = effect;
    bgRequestedEffectRef.current = effect;
    // Se guarda ACÁ, no solo en la UI: así vale para las tres superficies y
    // sobrevive a cerrar la pestaña. Mismo lugar donde el micro guarda la
    // preferencia de cancelación de ruido.
    guardarFondo(effect);
    setFondoCorregido(null);
    // Manual user action always re-enables background processing path.
    skipAutoBackgroundRestoreRef.current = false;

    const room = roomRef.current;
    if (!room) return;

    const hasCamera = hasActiveCameraPublication(room) || room.localParticipant.isCameraEnabled;
    if (!hasCamera && effect !== "none") return;

    if (effect === "none") {
      holdLocalVideoUntilBackgroundRef.current = false;
      refreshParticipants();
      await queueBackgroundEffectApply(effect);
      return;
    }

    const applied = await applyBackgroundBeforeLocalVideoVisible(room);
    if (!applied) {
      scheduleDeferredBackgroundReapply(room, 240);
    }
  }, [queueBackgroundEffectApply, hasActiveCameraPublication, refreshParticipants, applyBackgroundBeforeLocalVideoVisible, scheduleDeferredBackgroundReapply]);

  // MODO LIVIANO POR TRABAS (30/11/2026): si la llamada se traba seguido, el
  // fondo virtual (lo que más procesador gasta) se quita SOLO en esta llamada;
  // lo que eligió la persona queda guardado para la próxima.
  useEffect(() => alCambiarModoLiviano(() => {
    if (!livianoPorTrabas()) return;
    const previo = backgroundEffectRef.current;
    if (!previo || previo === "none" || !roomRef.current) return;
    void setBackgroundEffect("none").then(() => guardarFondo(previo)).catch(() => {});
  }), [setBackgroundEffect]);

  // ── Cleanup on unmount ────────────────────────────────────────
  useEffect(() => {
    return () => {
      // Desmontar también es salir: antes el token o el reloj de una caída
      // podían abrir una sala nueva sin vista ni botones para cerrarla.
      ultimaConexionRef.current = null;
      intentoRef.current++;
      connectingRef.current = false;
      soltarEsperaDeRed(esperaDeRedRef);
      soltarEsperaDeLaPersona(esperaDeLaPersonaRef);
      const sala = roomRef.current;
      reservaRef.current?.soltar();
      reservaRef.current = null;
      roomRef.current = null; // los eventos tardíos de esta sala ya no son vigentes
      if (sala) quitarLlamadaActiva(sala.name, sala);
      clearSyncInterval();
      clearBackgroundReapplyTimer();
      cleanupAudioResumeListeners();
      bgQueueInFlightRef.current = false;
      bgApplyQueueRef.current = Promise.resolve(true);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      try { ncProcessorRef.current?.destroy(); } catch {}
      void disposeBackgroundProcessor();
      void sala?.disconnect(true);
    };
  }, [clearSyncInterval, clearBackgroundReapplyTimer, cleanupAudioResumeListeners, disposeBackgroundProcessor]);

  const clearUnreadChat = useCallback(() => {
    setUnreadChatCount(0);
  }, []);

  // ── Device switching (in-call) ──────────────────────────────────
  const switchAudioInput = useCallback(async (deviceId: string) => {
    const room = roomRef.current;
    if (!room) return;
    preferredDevicesRef.current.audioDeviceId = deviceId;
    try {
      // Use switchActiveDevice for seamless audio switching (no gap)
      await room.switchActiveDevice("audioinput", deviceId);
      setIsMicOn(room.localParticipant.isMicrophoneEnabled);
      refreshParticipants();
    } catch (err) {
      console.error("[LiveKit] Audio input switch error:", err);
      // Fallback: disable/re-enable
      try {
        // ⚠️ Solo se vuelve a prender si ESTABA prendido: desde el 28/11/2026
        // quien entra callado ya tiene la pista publicada (y silenciada), y
        // cambiar de micrófono no puede dejarlo al aire sin que toque el botón.
        const estabaPrendido = room.localParticipant.isMicrophoneEnabled;
        if (!estabaPrendido) {
          setIsMicOn(false);
          refreshParticipants();
          return;
        }
        await room.localParticipant.setMicrophoneEnabled(false);
        if (silencioMovilRef.current || roomRef.current !== room) return;
        await room.localParticipant.setMicrophoneEnabled(true, getDeviceConstraint(deviceId));
        if (silencioMovilRef.current) await room.localParticipant.setMicrophoneEnabled(false);
        // Este camino crea un track NUEVO → el noise cancellation se perdía acá.
        await reapplyNC();
        setIsMicOn(room.localParticipant.isMicrophoneEnabled);
        refreshParticipants();
      } catch (fallbackErr) {
        console.error("[LiveKit] Audio input fallback switch error:", fallbackErr);
      }
    }
  }, [refreshParticipants, reapplyNC]);

  const switchAudioOutput = useCallback(async (deviceId: string) => {
    const room = roomRef.current;
    if (!room) return;
    preferredDevicesRef.current.audioOutputDeviceId = deviceId;
    try {
      await room.switchActiveDevice("audiooutput", deviceId);
    } catch (err) {
      console.error("[LiveKit] Audio output switch error:", err);
    }
  }, []);

  const switchVideoInput = useCallback(async (deviceId: string) => {
    pendingVideoSwitchDeviceIdRef.current = deviceId;
    if (videoSwitchInFlightRef.current) return;

    videoSwitchInFlightRef.current = true;

    try {
      while (pendingVideoSwitchDeviceIdRef.current) {
        const nextDeviceId = pendingVideoSwitchDeviceIdRef.current;
        pendingVideoSwitchDeviceIdRef.current = null;

        const room = roomRef.current;
        if (!room) break;

        const elapsedSinceLastSwitch = Date.now() - lastVideoSwitchAtRef.current;
        if (elapsedSinceLastSwitch < VIDEO_SWITCH_MIN_INTERVAL_MS) {
          await wait(VIDEO_SWITCH_MIN_INTERVAL_MS - elapsedSinceLastSwitch);
        }
        lastVideoSwitchAtRef.current = Date.now();

        preferredDevicesRef.current.videoDeviceId = nextDeviceId;
        const hasBackgroundEffect = backgroundEffectRef.current !== "none";

        try {
          // Stop processor on current track before replacing camera source
          // to avoid orphaned ML pipelines that can freeze camera refresh.
          const currentCamTrack = getLocalCameraTrack(room);
          if (currentCamTrack && bgAttachedTrackRef.current === currentCamTrack) {
            try {
              await withTimeout(Promise.resolve(currentCamTrack.stopProcessor?.()), 1200, "bg-stop-before-video-switch");
            } catch {}
          }

          // Keep processor instance alive and only disable its mode before re-attaching.
          // Re-creating the processor on every refresh spikes CPU/GPU and can hang the page.
          const processor = bgProcessorRef.current;
          if (processor?.switchTo) {
            try {
              await withTimeout(Promise.resolve(processor.switchTo({ mode: "disabled" })), 1200, "bg-disable-before-video-switch");
            } catch {}
          }

          bgAttachedTrackRef.current = null;
          bgLastAppliedEffectRef.current = "none";

          // Device switch is user-driven, so allow background application again.
          skipAutoBackgroundRestoreRef.current = false;

          if (hasBackgroundEffect) {
            bgFailureCooldownUntilRef.current = 0;
            holdLocalVideoUntilBackgroundRef.current = true;
            refreshParticipants();
          }

          // Try seamless device switch first; fallback to deterministic restart only if needed.
          try {
            await room.switchActiveDevice("videoinput", nextDeviceId);
          } catch {
            await room.localParticipant.setCameraEnabled(false);
            await wait(70);
            await room.localParticipant.setCameraEnabled(true, getVideoConstraint(nextDeviceId, hasBackgroundEffect), PUBLICACION_DE_CAMARA);
          }

          const isReady = await waitForCameraPublication(room, [80, 150, 300]);
          if (isReady && hasBackgroundEffect) {
            const applied = await applyBackgroundBeforeLocalVideoVisible(room);
            if (!applied) {
              scheduleDeferredBackgroundReapply(room, 260);
            }
          } else if (hasBackgroundEffect) {
            holdLocalVideoUntilBackgroundRef.current = false;
            refreshParticipants();
          }

          setIsCamOn(hasActiveCameraPublication(room));
          refreshParticipants();
        } catch (err) {
          console.error("[LiveKit] Video input switch error:", err);

          // Last-resort recovery: recycle processor only after a real switch failure.
          if (backgroundEffectRef.current !== "none") {
            await disposeBackgroundProcessor();
          }

          // Fallback: full camera recovery with profile-aware constraints.
          const cameraEnabled = await enableCameraWithRecovery(room, nextDeviceId);
          if (cameraEnabled && backgroundEffectRef.current !== "none") {
            const applied = await applyBackgroundBeforeLocalVideoVisible(room);
            if (!applied) {
              scheduleDeferredBackgroundReapply(room, 300);
            }
          } else if (backgroundEffectRef.current !== "none") {
            holdLocalVideoUntilBackgroundRef.current = false;
            refreshParticipants();
          }
          setIsCamOn(hasActiveCameraPublication(room));
          refreshParticipants();
        }
      }
    } finally {
      videoSwitchInFlightRef.current = false;
      pendingVideoSwitchDeviceIdRef.current = null;
    }
  }, [refreshParticipants, waitForCameraPublication, hasActiveCameraPublication, enableCameraWithRecovery, getLocalCameraTrack, disposeBackgroundProcessor, applyBackgroundBeforeLocalVideoVisible, scheduleDeferredBackgroundReapply]);

  return {
    connectionState,
    falloDeCamara,
    reintentarCamara,
    participants,
    chatMessages,
    unreadChatCount,
    isMicOn,
    micEnCamino,
    micTrasInterrupcion,
    activarMicTrasInterrupcion,
    isCamOn,
    isScreenSharing,
    preparandoPantalla,
    isHandRaised,
    activeSpeaker,
    error,
    isReconnecting,
    equipoDormido,
    internetDebil,
    otraPestanaTomoLaSesion,
    quienTieneLaSala: quienTieneLaSalaAhora,
    razonDeSalida,
    connect,
    disconnect,
    toggleMic,
    micQuerido,
    toggleCam,
    camaraAlVolver,
    toggleScreenShare,
    ultimoFalloDePantalla,
    setExigirPantallaCompleta,
    toggleHand,
    sendReaction,
    sendChatMessage,
    sendChatFile,
    muteParticipant,
    removeParticipant,
    muteAllParticipants,
    setParticipantCanPublish,
    endRoomForAll,
    setCohost,
    getRoom,
    setBackgroundEffect,
    fondoCorregido,
    clearUnreadChat,
    switchAudioInput,
    switchAudioOutput,
    switchVideoInput,
    estadoNC,
    ncActivada,
    toggleCancelacionRuido,
  };
}
