import { getPublicBaseUrl } from "@/lib/getPublicUrl";
import { useMiniaturaNavegador } from "@/components/LlamadaEnVentanaFlotante";
import { useState, useEffect, useCallback, useMemo, useRef, type MouseEvent, type ReactNode } from "react";
import { useEnTurno } from "@/lib/turnoActivo";
import { ConnectionState, CriticalTimers, DisconnectReason, RoomEvent, Track, VideoQuality } from "livekit-client";
import { useLiveKit } from "@/hooks/useLiveKit";
import CallTopBar from "./CallTopBar";
import CallControls from "./CallControls";
import { useEscBajaUnPaso } from "./BarraMiniaturaLlamada";
import VideosEnMiniatura from "./VideosEnMiniatura";
import { EsquinaDeLaMini, PildoraDeLlamada } from "./BotonesDeLaMini";
import { useBarrasQueSeEsconden, ATRIBUTO_BARRA } from "./useBarrasQueSeEsconden";
import CallChatSidebar from "./CallChatSidebar";
import CallParticipantsSidebar from "./CallParticipantsSidebar";
import AdjustViewDialog, { type ViewSettings } from "./AdjustViewDialog";
import VideoSettingsDialog from "./VideoSettingsDialog";
import MetricsDialog from "./MetricsDialog";
import ParticipantTile from "./ParticipantTile";
import RecordingControl, { leerMiGrabacion, detenerAlSalir } from "./RecordingControl";
import RoomAudioSink from "./RoomAudioSink";
import ReactivarAudioLlamada from "./ReactivarAudioLlamada";
import { useAutoPiP } from "./useAutoPiP";
import AvisoCaidasSeguidas from "./AvisoCaidasSeguidas";
import MiPantallaCompartida from "./MiPantallaCompartida";
import ChipModoLiviano from "./ChipModoLiviano";
import MonitoreoActivo from "./MonitoreoActivo";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { suscribirOrdenesDePausa } from "@/lib/ordenesDePausa";

import { Loader2, WifiOff, Copy, ChevronLeft, ChevronRight, DoorOpen, Check, MonitorUp, LayoutGrid, VideoOff, Mic, MicOff, PhoneOff } from "lucide-react";
import { createPortal } from "react-dom";
import { CLAVES_SALA_TOMADA, olvidarSalaSoltada } from "@/lib/sesionDuplicada";
import { caidaEnCurso, conexionDeSala, marcarCaida, motivoDeSalidaForzada, olvidarCaida } from "@/lib/conexionSala";
import { esIdentidadDeInvitado } from "@/lib/invitadoDeAfuera";
import type { ConexionSala } from "@/lib/coworkTiempoRegla";
import type { DestinoDeTelemetria } from "@/lib/saludDeLlamada";
import { cn } from "@/lib/utils";
import { ajustarConEstaGente, aplicaCalidadPorVoz, calidadDeCamara } from "@/lib/calidadPorVoz";
import { toast } from "sonner";
import { useFaceWatch, faceStateLabel, type FaceWatch } from "@/hooks/useFaceWatch";
import { useFaceNudge, useScreenShareNudge } from "@/hooks/useFaceNudge";
import { useMonitorCamara } from "@/hooks/useMonitorCamara";
import { supabase } from "@/integrations/supabase/client";
import { useArgosEscaleraClip } from "@/hooks/useArgosEscaleraClip";
import { latirEnLlamada, salirDeLlamada, LATIDO_LLAMADA_MS, LATIDO_SERVIDOR_MS, latirLlamadaEnServidor, salirLlamadaEnServidor } from "@/lib/llamadaEnMaven";
import { useRegistrarLlamados } from "@/hooks/useRegistrarLlamados";
import { esBlur, alternarBlur, blurPorDefecto, efectoDeNivel, leerFondoGuardado, guardarFondo, type BackgroundEffect } from "@/lib/fondoDeLlamada";
import { precalentarFondo, soportaProcesadorDeFondo } from "@/lib/fondoFino/procesador";
import { escritorio, type EstadoMiniaturaLlamada } from "@/lib/escritorio";
import { estaEnPausa } from "@/lib/coworkPausa";
import { modoLivianoActivo } from "@/lib/appLiviana";
import { porRedBloqueada } from "@/lib/redBloqueada";
import { proximoIntentoDePantalla } from "@/lib/pantallaSolaEnLaApp";
import { useHubDelSupervisor } from "@/hooks/useHubDelSupervisor";
import { textoDePantallaDelHub, pantallasParaMosaico } from "@/lib/hubComoMeet";
import MosaicoIgual from "./MosaicoIgual";
import { useLanguage } from "@/hooks/useLanguage";
import { esTelefono } from "@/lib/telefonoEnLlamada";
import { usarAudioNativoEnMovil } from "@/lib/noise-suppression-processor";
import { mantenerPantallaEncendida } from "@/lib/pantallaEncendida";

const DEFAULT_VIEW_SETTINGS: ViewSettings = { layout: "auto", maxTiles: 49, hideNoVideo: false };

interface LiveKitCallViewProps {
  roomName: string;
  displayName: string;
  callDisplayName?: string;
  isAdmin?: boolean;
  onLeave: () => void;
  initialMicOn?: boolean;
  initialCamOn?: boolean;
  /** Arrancar compartiendo pantalla (volver de un meet grupal como se estaba).
   *  Best-effort: el navegador solo lo permite cerca del clic; si no, avisa. */
  initialScreenShareOn?: boolean;
  initialAudioDeviceId?: string;
  initialVideoDeviceId?: string;
  initialAudioOutputDeviceId?: string;
  initialBackgroundEffect?: BackgroundEffect;
  hideShareLink?: boolean;
  hideScreenShare?: boolean;
  hideLeaveButton?: boolean;
  /** Custom label for the leave button (e.g. "Regresar a la sala"). When set, the button shows icon + text */
  leaveLabel?: string;
  /** Custom icon for the leave button (defaults to PhoneOff) */
  leaveIcon?: import("lucide-react").LucideIcon;
  /** When true, skip the generic "Llamada finalizada" toast on leave */
  suppressLeaveToast?: boolean;
  compact?: boolean;
  estadoMiniatura?: EstadoMiniaturaLlamada | null;
  /** Deja que ESTA vista maneje el PiP de video del navegador.
   *
   *  Se apaga donde la llamada ya sale a la ventana flotante del sistema
   *  (Cowork, Meet, videollamada): las dos cosas registran la MISMA accion de
   *  MediaSession —"enterpictureinpicture"— y ese casillero es uno solo. La
   *  segunda registrada pisa a la primera.
   *
   *  Pero NO se apaga incondicionalmente: en Brave y Firefox la ventana del
   *  sistema no existe, y ahi este PiP de video es el UNICO respaldo. Los
   *  llamadores pasan `!docPipSupported()`. */
  autoPip?: boolean;
  /** If set, auto-leave when remote participants reach 0 for this many ms */
  autoLeaveOnEmpty?: number;
  /** Custom token provider; bypasses the default livekit-token edge function */
  getToken?: () => Promise<{ token: string; url: string }>;
  /** Fires whenever the local participant's media state changes */
  onMediaStateChange?: (state: {
    micOn: boolean; camOn: boolean; screenShareOn: boolean;
    /** Cómo está respecto de la sala. null = todavía entrando (no se sabe). */
    conexionSala: ConexionSala | null;
  }) => void;
  /**
   * Opt-in de la vigilancia de encuadre (¿se le ve la cara?). Solo se activa si
   * el contenedor pasa este callback: una llamada 1:1 del chat no lo necesita.
   * Corre sobre el video LOCAL, en el navegador de la propia persona.
   */
  onFaceStateChange?: (watch: FaceWatch) => void;
  /** Cowork: avisarle a la propia persona cuando no se le ve. Va acá y no en la
   *  página para que siga funcionando en la ventanita flotante. */
  supervisorEncuadre?: boolean;
  /** La pantalla que esta persona está compartiendo en la llamada (null si no
   *  comparte). El tablero de Cowork la reenvía a una sala sin pedir otra. */
  onLocalScreenTrack?: (track: MediaStreamTrack | null) => void;
  /** La pantalla que comparto aquí no la ve nadie de esta llamada (Argos sí la
   *  usa). El Supervisor Hub: su pantalla va solo a la sala donde habla. */
  pantallaSoloParaMi?: boolean;
  /** Con pantallaSoloParaMi: estas personas (user id) SÍ ven la pantalla. En el
   *  Supervisor Hub, los admins libres (Alvaro, 18/11/2026: «solo en el Hub»). */
  pantallaVisiblePara?: string[];
  /** La pantalla no se comparte sola ni se reclama (el grupo de Luis: Luis, Juan
   *  Pachas, Grace, Jackeline y Alvaro René — Alvaro, 18/11/2026). */
  pantallaOpcional?: boolean;
  /** La cámara no se reclama ni su ausencia se anota como falta. Si la prende,
   *  Argos trabaja como con todos (fotos, IA, «no se te ve»). */
  camaraOpcional?: boolean;
  /** Una pantalla que ya existe (la del Supervisor Hub) para publicar en ESTA
   *  llamada como pantalla compartida, sin pedir otra. null = no se publica. */
  pantallaPrestada?: MediaStreamTrack | null;
  /** No cuenta como «llamada de Maven» para callar a Argos: la sala en la que
   *  entra el supervisor no le quita la vigilancia del Hub. */
  sinLatidoDeLlamada?: boolean;
  // Silenciar TODO el audio entrante de esta llamada SOLO para mí (los demás
  // siguen hablando y escuchándose entre sí; mi micro tampoco se toca). Se hace
  // con setVolume(0) de LiveKit sobre cada participante remoto. La pista
  // recuerda ese volumen para los elementos que adjunte RoomAudioSink.
  incomingAudioMuted?: boolean;
  /** Silencio total (02/12/2026): al prenderse, apaga mi micrófono una vez (después lo puedo volver a prender). */
  apagarMicro?: boolean;
  // Aviso hacia el DUEÑO de la llamada cuando el silencio local se togglea
  // desde otro lado (el header de la ventanita flotante del provider), para
  // que sincronice su estado/persistencia. La vista no lo usa.
  onIncomingAudioMutedChange?: (muted: boolean) => void;
  // Navegador de salas (Cowork, supervisor+): flechas a los costados estilo
  // Instagram + botón con la lista completa. La vista solo DIBUJA y avisa;
  // moverse de verdad (colgar la sala anterior, entrar muteado a la nueva) es
  // del dueño, vía onSwitch.
  /** Cowork: sin "Terminar para todos" en el panel de participantes. Una sala
   *  de Cowork no se termina desde adentro de la llamada. */
  hideEndForAll?: boolean;
  roomSwitcher?: {
    rooms: Array<{ id: string; name: string }>;
    currentId: string;
    onSwitch: (id: string) => void;
  };
  /** Un control más en la barra, a la derecha del chat (la tacita del Hub). */
  controlesExtra?: ReactNode;
  /** Habilita el botón de grabar (Meet/Cowork, solo usuarios con cuenta).
   *  Sin este prop igual se muestra el punto rojo pasivo cuando la sala se
   *  está grabando — que un invitado sepa que lo graban no es opcional. */
  recording?: { source: "meet" | "cowork"; title?: string };
  /** Link que copia el botón "Copiar enlace". Sin esto se comparte
   *  /call/<sala>, que exige login — a un externo lo deja mirando la
   *  pantalla de login (feedback de Jhon 21/08). Meet pasa acá su link
   *  público /entrar/<código>. */
  shareLink?: string;
  /** Botones extra a la derecha de la barra de arriba (p. ej. «Invitar de
   *  afuera» en un Meet o una llamada del Messenger). */
  accionesBarra?: ReactNode;
  /** Llamadas del Messenger: lo que escribo en el chat de la llamada queda
   *  además en la conversación (texto y archivos). */
  guardarChat?: { texto: (texto: string) => void; archivo: (archivo: File) => void };
  /** Algo encima de la llamada (el aviso «no contestó», quién está sonando). */
  encima?: ReactNode;
  /** Sala de Cowork del PARTICIPANTE: oye a todos pero no recibe el video de
   *  sus compañeros (lib/videoAjeno.ts). Solo lo pasa CoworkParticipantView
   *  para su sala; el tablero, el Hub, los meets y las 1:1 no lo pasan. */
  sinVideoAjeno?: boolean;
  /** Adónde va la telemetría de la llamada cuando no hay sesión (invitado de
   *  afuera, por meet-guest). Ver saludDeLlamada.ts. */
  telemetria?: DestinoDeTelemetria;
  /** En la pantalla de error, solo «Reintentar». Para el invitado de afuera:
   *  «Volver» le gastaba la admisión y tenía que pedir entrada otra vez. */
  sinVolverEnError?: boolean;
  /** El Supervisor Hub de un supervisor VIGILADO (Alvaro, 18/11/2026): manda su
   *  señal al dueño (lib/senalDelHub.ts), vigila que su pantalla no llegue en
   *  negro y, si la quita a mano, no se la vuelve a compartir sola (cuenta como
   *  «sin pantalla» y el dueño se entera). Solo lo pasa el tablero de Cowork. */
  hubDelSupervisor?: { sessionId: string } | null;
  /** Ver las pantallas como en Meet (el dueño en el Hub): con dos o más, un
   *  mosaico; un clic agranda una y las caras quedan chicas al costado. */
  mosaicoDePantallas?: boolean;
  /** Quien mira es un invitado de afuera, sin sesión (02/12/2026): sin menús
   *  de moderación (silenciar a todos, sacar) ni «Copiar enlace». */
  soyInvitado?: boolean;
  /** La sala lo soltó sin que lo eligiera (02/12/2026): lo sacó el anfitrión
   *  («sacado») o terminó la reunión para todos («terminada»). La página del
   *  invitado muestra su pantalla final en vez de una llamada vacía. */
  onSalidaForzada?: (motivo: "sacado" | "terminada") => void;
}

/** ¿Este dispositivo se maneja con el dedo? Se mide una sola vez: nadie cambia
 *  de mouse a pantalla táctil en medio de una llamada. */
function usePunteroGrueso(): boolean {
  const [grueso] = useState(() => {
    try { return window.matchMedia("(pointer: coarse)").matches; } catch { return false; }
  });
  return grueso;
}

/** Gracia antes del aviso grande de «falta tu pantalla» en el Hub. */
const GRACIA_PANTALLA_HUB_MS = 8_000;

/** El cartel de la cámara que no prende, según la causa (lib/falloDeCamara). */
const TEXTO_FALLO_CAMARA = {
  ocupada: { titulo: "messenger.callView.camaraFallo.ocupadaTitulo", detalle: "messenger.callView.camaraFallo.ocupadaDetalle" },
  permiso: { titulo: "messenger.callView.camaraFallo.permisoTitulo", detalle: "messenger.callView.camaraFallo.permisoDetalle" },
  sin_camara: { titulo: "messenger.callView.camaraFallo.sinCamaraTitulo", detalle: "messenger.callView.camaraFallo.sinCamaraDetalle" },
  sin_imagen: { titulo: "messenger.callView.camaraFallo.sinImagenTitulo", detalle: "messenger.callView.camaraFallo.sinImagenDetalle" },
  otro: { titulo: "messenger.callView.camaraFallo.otroTitulo", detalle: "messenger.callView.camaraFallo.otroDetalle" },
} as const;

/** Caritas que caben en la tira de la ventanita; el resto va en «y N más». */
const CARITAS_EN_TIRA = 3;

export default function LiveKitCallView({ roomName, displayName, callDisplayName, isAdmin = false, onLeave, initialMicOn = true, initialCamOn = true, initialScreenShareOn = false, initialAudioDeviceId, initialVideoDeviceId, initialAudioOutputDeviceId, initialBackgroundEffect = "none", hideShareLink, hideScreenShare, hideLeaveButton, leaveLabel, leaveIcon, suppressLeaveToast, compact, estadoMiniatura: miniaturaApp, autoPip = true, autoLeaveOnEmpty, getToken, onMediaStateChange, onFaceStateChange, supervisorEncuadre, onLocalScreenTrack, pantallaSoloParaMi, pantallaVisiblePara, pantallaOpcional = false, camaraOpcional = false, pantallaPrestada = null, sinLatidoDeLlamada, incomingAudioMuted, apagarMicro = false, roomSwitcher, recording, shareLink: shareLinkProp, accionesBarra, guardarChat, encima, hideEndForAll, controlesExtra, sinVideoAjeno = false, telemetria, sinVolverEnError = false, hubDelSupervisor = null, mosaicoDePantallas = false, soyInvitado: soyInvitadoProp = false, onSalidaForzada }: LiveKitCallViewProps) {
  const [salasAbiertas, setSalasAbiertas] = useState(false);
  // Las flechas < > de cambiar de sala PREGUNTAN antes (Alvaro, 19/11/2026: en la
  // ventanita un clic sin querer te sacaba de la sala). Aquí queda la sala a la
  // que se quiere ir hasta que confirme o cancele.
  const [salaPorConfirmar, setSalaPorConfirmar] = useState<{ id: string; name: string } | null>(null);
  // ⚠️ `lk` es un objeto NUEVO en cada dibujo (cambia con cada participante que
  // habla). En las dependencias de un efecto va la función estable que se usa
  // (`lk.getRoom`, `lk.disconnect`…), NUNCA `lk` entero: con `lk` el efecto se
  // deshacía y rehacía en cada dibujo. En el Hub eso cambiaba los permisos de la
  // pantalla en el servidor y, con la pantalla prestada, la volvía a publicar,
  // varias veces por segundo (18/11/2026, guarda: test/videocall/llamadaSinTrabas).
  const lk = useLiveKit();
  const { t } = useLanguage();
  const miniaturaNavegador = useMiniaturaNavegador();
  const estadoMiniatura = miniaturaNavegador?.miniatura ? { miniatura: true, anclada: true } : miniaturaApp;
  const enMiniatura = estadoMiniatura?.miniatura === true;
  // Tocar la mini abre la normal (en la app) o vuelve a la pestaña (ventana
  // flotante del navegador / ventanita de Cowork). Arrastrarla, solo en la app.
  const expandirMini = useCallback(() => {
    if (miniaturaNavegador?.miniatura) miniaturaNavegador.expandir();
    else void escritorio()?.miniaturaLlamada?.("expandir")?.catch(() => {});
  }, [miniaturaNavegador]);
  const enVentanaDeLaApp = !miniaturaNavegador?.miniatura && !!miniaturaApp;
  const arrastrarMini = enVentanaDeLaApp && miniaturaApp?.miniatura ? escritorio()?.arrastrarMiniaturaLlamada : undefined;
  // Esc deja la pantalla completa de la ventana (como Zoom, 02/12/2026: nunca
  // achica la normal a mini), solo en la app que ya lo entiende.
  useEscBajaUnPaso(enVentanaDeLaApp && miniaturaApp?.modo === "completa", typeof document === "undefined" ? null : document);
  // «Mini» arriba a la derecha (solo en la ventana de la app nueva).
  const pedirMini = useCallback(() => { void escritorio()?.miniaturaLlamada?.("mini")?.catch(() => {}); }, []);
  // La mini se esconde (07/12/2026): «–» a píldora, «x» sin colgar, y «volver» a la grande.
  const pedirModo = useCallback((m: "pildora" | "ocultar" | "normal") => { void escritorio()?.miniaturaLlamada?.(m)?.catch(() => {}); }, []);
  const enPildora = enVentanaDeLaApp && miniaturaApp?.modo === "pildora";
  const [inicioLlamada] = useState(() => Date.now());

  // Silencio local del audio entrante (p.ej. el Hub de Cowork mientras el
  // coordinador está metido en una sala). setVolume(0) por participante remoto:
  // LiveKit lo aplica a todos los <audio> ya adjuntos Y lo recuerda para los
  // que se adjunten después (tiles que se montan, la red de seguridad, un
  // participante que entra más tarde — por eso además se re-aplica en los
  // eventos de entrada/suscripción mientras el silencio esté activo).
  useEffect(() => {
    const room = lk.getRoom();
    if (!room) return;
    const vol = incomingAudioMuted ? 0 : 1;
    const aplicar = () => {
      room.remoteParticipants.forEach((p) => {
        try { p.setVolume(vol); } catch { /* noop */ }
        try { p.setVolume(vol, Track.Source.ScreenShareAudio); } catch { /* noop */ }
      });
    };
    aplicar();
    if (!incomingAudioMuted) return;
    room.on(RoomEvent.ParticipantConnected, aplicar);
    room.on(RoomEvent.TrackSubscribed, aplicar);
    return () => {
      room.off(RoomEvent.ParticipantConnected, aplicar);
      room.off(RoomEvent.TrackSubscribed, aplicar);
    };
  }, [incomingAudioMuted, lk.getRoom, lk.connectionState]);
  // Silencio total: al prenderlo, el micrófono se apaga (solo en el momento de prenderlo).
  const microAlPrender = useRef(false);
  useEffect(() => {
    if (!apagarMicro) { microAlPrender.current = false; return; }
    if (microAlPrender.current) return;
    microAlPrender.current = true;
    if (lk.isMicOn) void Promise.resolve(lk.toggleMic()).catch(() => { /* ya avisa useLiveKit */ });
  }, [apagarMicro, lk.isMicOn, lk.toggleMic]);
  const [viewSettings, setViewSettings] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS);

  // ── Pausa de Cowork: apagar todo al pausar, reencender al volver ─────────
  // Pedido del jefe (08/09): que al marcar pausa "la cámara y todo se cancele".
  // La orden llega por lib/ordenesDePausa desde la página de Cowork. Se recuerda
  // qué estaba encendido para devolverlo igual. La pantalla compartida no se
  // puede reabrir sola (el navegador exige un clic): queda pendiente y se
  // muestra un botón.
  const antesDePausaRef = useRef<{ mic: boolean; cam: boolean; pantalla: boolean } | null>(null);
  const [pantallaPendiente, setPantallaPendiente] = useState<null | "pausa">(null);
  // ⚠️ VOLVIENDO DE UNA CAÍDA EL MICRÓFONO ENTRA APAGADO. La cámara vuelve sola si
  // estaba prendida y el corte fue corto (Alvaro, 17/12/2026: volvían sin darse
  // cuenta de que había quedado apagada y perdían tiempo; ver `camaraAlVolver`).
  // El micrófono no: se probó
  // restaurarlos "como estaban" y cada combinación terminaba con el micrófono
  // abierto sin que la persona lo pidiera: una pausa marcada a mitad del
  // intento, alguien que la había silenciado, un F5 que arranca creyendo que
  // estaba todo prendido, tocar el micrófono con la sala caída. Entrar apagado
  // es como se entra a Cowork, y la persona está ahí: acaba de tocar Reconectar.
  // Se declara acá arriba porque el efecto de conexión lo lee. Arranca con la
  // marca de la pestaña: un F5 en plena caída también vuelve apagado.
  const volviendoDeCaidaRef = useRef(caidaEnCurso(roomName));
  // Si el intento EN CURSO entró apagado: solo entonces se avisa "quedaron apagados".
  const intentoApagadoRef = useRef(false);
  // «Reconectar» tocado a mano: ¿la cámara estaba prendida al cortarse?
  const volverConCamaraRef = useRef(false);
  const lkRef = useRef(lk);
  lkRef.current = lk;
  useEffect(() => suscribirOrdenesDePausa((orden) => {
    const l = lkRef.current;
    // Sin sala no se toca nada: los interruptores actuarían sobre una sala que ya
    // no existe (se tomaba el micrófono 15 s), y lo que "estaba prendido" no se
    // sabe (tras un F5 arranca en true). Se vuelve de la caída con todo apagado.
    const conSala = l.connectionState === ConnectionState.Connected
      || l.connectionState === ConnectionState.Reconnecting
      || l.connectionState === ConnectionState.SignalReconnecting;
    // ⚠️ Se decide con el estado REAL del micrófono, el mismo que mira toggleMic,
    // y no con `isMicOn`: si otro la había silenciado, `isMicOn` decía
    // "prendido", la pausa llamaba a toggleMic para apagarlo y toggleMic —que sí
    // sabe que está apagado— lo PRENDÍA durante toda la pausa.
    // Y si la persona acaba de tocar el botón (cambia al instante, LiveKit
    // termina después: lib/microAlInstante.ts), vale lo que tocó.
    const micReal = (): boolean => {
      if (typeof l.micQuerido === "function") return l.micQuerido();
      const lp = l.getRoom()?.localParticipant;
      return typeof lp?.isMicrophoneEnabled === "boolean" ? lp.isMicrophoneEnabled : l.isMicOn;
    };
    if (orden === "soltar") {
      // Fin de un momento privado: nada se prende solo. Si además está en pausa,
      // manda la pausa (lo que guardó se usa al volver de ella).
      if (!estaEnPausa()) { antesDePausaRef.current = null; setPantallaPendiente(null); }
      return;
    }
    if (orden === "apagar") {
      // La cámara iba a volver sola de un corte: en pausa no se prende, y queda
      // anotada para cuando termine la pausa.
      const porVolver = l.camaraAlVolver?.(false) === true || volverConCamaraRef.current;
      volverConCamaraRef.current = false;
      if (!conSala) {
        antesDePausaRef.current = porVolver ? { mic: false, cam: true, pantalla: false } : null;
        setPantallaPendiente(null);
        return;
      }
      const mic = micReal();
      antesDePausaRef.current = { mic, cam: l.isCamOn || porVolver, pantalla: l.isScreenSharing };
      if (l.isScreenSharing) void l.toggleScreenShare();
      // Si todavía estaba volviendo, la apaga useLiveKit al terminar de entrar.
      if (l.isCamOn && !porVolver) void l.toggleCam();
      if (mic) void l.toggleMic();
      setPantallaPendiente(null);
      return;
    }
    const antes = antesDePausaRef.current;
    antesDePausaRef.current = null;
    // Volvió de la pausa con la sala todavía caída: la cámara vuelve con la sala.
    if (antes?.cam && !conSala) l.camaraAlVolver?.(true);
    if (!antes || !conSala) return;
    if (antes.cam && !l.isCamOn) void l.toggleCam();
    // Tras una interrupción del teléfono, solo la persona puede volver a hablar.
    if (antes.mic && !l.micTrasInterrupcion && !micReal()) void l.toggleMic();
    if (antes.pantalla && !l.isScreenSharing) setPantallaPendiente("pausa");
  }), []);
  useEffect(() => { if (lk.isScreenSharing) setPantallaPendiente(null); }, [lk.isScreenSharing]);

  // La pantalla no se apaga mientras dure la llamada (lib/pantallaEncendida.ts,
  // 28/11/2026). También en la ventanita flotante: la llamada sigue viva ahí.
  // Una reconexión corta no la suelta; colgar o caerse del todo, sí.
  const enLlamada = lk.connectionState === ConnectionState.Connected
    || lk.connectionState === ConnectionState.Reconnecting
    || lk.connectionState === ConnectionState.SignalReconnecting;
  useEffect(() => (enLlamada ? mantenerPantallaEncendida() : undefined), [enLlamada]);

  // PiP automático estilo Google Meet: al cambiar de pestaña/ventana, la llamada
  // aparece en la ventanita flotante del navegador (pantalla compartida o hablante).
  //
  // Se apaga donde la llamada ya sale a la VENTANA DEL SISTEMA, porque las dos
  // registran la misma acción de MediaSession y el casillero es uno solo.
  useAutoPiP(lk.getRoom, autoPip);

  // Modo compacto AUTOMÁTICO cuando el contenedor es chico (ventana angosta/baja):
  // mismos controles que Google Meet a tamaño mini. Se suma al prop `compact`.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [autoCompact, setAutoCompact] = useState(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      setAutoCompact(r.width < 640 || r.height < 480);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [lk.connectionState]);
  const effectiveCompact = compact || autoCompact || enMiniatura;
  // ¿Los controles se van a tocar con un dedo?
  //
  // El modo compacto se inventó para la ventana flotante de 340px, donde los
  // botones de 28px se usan con un mouse y están bien. En un teléfono la misma
  // fila se dibuja igual de chica pero se toca con el pulgar.
  //
  // Se pregunta por el TIPO DE PUNTERO, no por el tamaño del contenedor. Un
  // primer intento usaba `!compact && autoCompact` con el argumento de que
  // `compact` solo llega por prop desde la ventana flotante: era falso. El Hub
  // del supervisor dibuja la llamada por CallOutlet, donde el provider pasa
  // `compact={false}`, y su panel mide menos de 640px — así que en un escritorio
  // con mouse se prendían los botones grandes. Lo mismo con la sala activa y la
  // llamada 1:1 en cualquier ventana de menos de ~1216px.
  //
  // Se conserva el `!compact` para dejar intactas la ventana flotante y el PiP,
  // que aunque se abran desde una tablet son demasiado chicos para agrandar
  // nada adentro.
  const punteroGrueso = usePunteroGrueso();
  const tactil = !compact && autoCompact && punteroGrueso;
  // Las barras se esconden solas con el mouse quieto (como Zoom, 02/12/2026).
  // Nunca con el dedo (teléfono, tablet), en la mini ni en la ventanita compacta.
  const barrasVisibles = useBarrasQueSeEsconden(
    !punteroGrueso && !effectiveCompact && !esTelefono() && lk.connectionState === ConnectionState.Connected,
    rootRef,
  );
  const desvanecer = cn("shrink-0 transition-opacity duration-300", !barrasVisibles && "opacity-0");
  const [adjustViewOpen, setAdjustViewOpen] = useState(false);
  // Sube cuando la persona aprieta "Usar aquí" tras haber sido sacada por
  // otra pestaña. Está en las dependencias del efecto de conexión: subirlo
  // es LO QUE hace que se vuelva a conectar. Un reintento a pedido, nunca
  // automático — el automático es el que arma la pelea entre las pestañas.
  const [reintentoManual, setReintentoManual] = useState(0);
  // «Usar esta pestaña»: el próximo intento entra aunque esta pestaña haya
  // soltado la sala a la app u otro lado (lib/sesionDuplicada.ts). Lo consume
  // el efecto de conexión; cualquier otro intento sigue sin tomarla solo.
  const tomarLaSalaRef = useRef(false);
  const [videoSettingsOpen, setVideoSettingsOpen] = useState(false);
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);
  // Si quien monta no dice nada —Cowork en sus cuatro caminos, el invitado de
  // Meet—, vale lo último que la persona eligió.
  // ⚠️ Inicializador PEREZOSO a propósito: `initialBackgroundEffect` está en las
  // dependencias del efecto de conexión, cuyo cleanup desconecta la sala. Si
  // esto llegara por un prop que cambia después del primer render, cada lectura
  // de la preferencia reconectaría la llamada entera.
  const [bgEffect, setBgEffect] = useState<BackgroundEffect>(
    // En el teléfono no hay fondos (lib/telefonoEnLlamada.ts, 28/11/2026).
    () => (esTelefono() ? "none" : initialBackgroundEffect && initialBackgroundEffect !== "none" ? initialBackgroundEffect : leerFondoGuardado()),
  );
  // El fondo que se le pasa a `connect`, siempre el vigente.
  // ⚠️ Va por REF, igual que displayName más abajo: `bgEffect` cambia cada vez
  // que la persona toca un fondo, y lo que entra al efecto de conexión está en
  // su array de dependencias — como estado, cada cambio de fondo reconectaría
  // la sala entera. Al reconectar por otra razón (cambio de sala) se usa la
  // elección de ese momento, no la del primer render.
  // Y NO sirve pasar `initialBackgroundEffect`: su default es "none", que es
  // truthy, así que el `|| leerFondoGuardado()` del hook nunca caía y en Cowork
  // el fondo guardado no se aplicaba nunca.
  const bgInicialRef = useRef<BackgroundEffect>(bgEffect);
  bgInicialRef.current = bgEffect;
  const [audioInputId, setAudioInputId] = useState(initialAudioDeviceId);
  const [audioOutputId, setAudioOutputId] = useState(initialAudioOutputDeviceId);
  const [videoInputId, setVideoInputId] = useState(initialVideoDeviceId);
  const [pinnedSid, setPinnedSid] = useState<string | null>(null);

  const handleViewSettingsChange = useCallback((s: ViewSettings) => { setViewSettings(s); }, []);

  useEffect(() => { if (chatOpen && lk.unreadChatCount > 0) lk.clearUnreadChat(); }, [chatOpen, lk.unreadChatCount, lk.clearUnreadChat]);

  // Si el hook tuvo que caerse a "sin efecto" —la imagen guardada ya no
  // existe—, la UI tiene que seguirlo. Sin esto el botón quedaba encendido
  // sobre una cámara que estaba publicando la habitación real.
  useEffect(() => {
    if (lk.fondoCorregido && lk.fondoCorregido !== bgEffect) setBgEffect(lk.fondoCorregido);
    // `bgEffect` a propósito FUERA de las dependencias: acá solo interesa
    // reaccionar a la corrección del hook, no re-evaluar en cada cambio de
    // fondo (eso sería una pelea entre los dos estados).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lk.fondoCorregido]);

  // El último nivel de difuminado que la persona eligió, para que el botón
  // rápido lo devuelva igual. Antes apagaba "Difuminar más" y lo volvía a
  // prender como normal, sin decir nada.
  // Arranca en el nivel guardado (Fuerte si nunca eligió).
  const ultimoBlurRef = useRef<BackgroundEffect>(blurPorDefecto());
  if (esBlur(bgEffect)) ultimoBlurRef.current = bgEffect;

  // El detector del fondo baja ~9,4 MB la primera vez (lib/fondoFino/procesador.ts).
  // Se baja de antemano a quien lo va a usar —ya tiene un fondo elegido— o en la
  // app de computador (caché nueva): así el desenfoque se pone al instante.
  useEffect(() => {
    if (!soportaProcesadorDeFondo() || esTelefono()) return;
    if (leerFondoGuardado() === "none" && !escritorio()) return;
    const id = window.setTimeout(() => { void precalentarFondo(); }, 3000);
    return () => window.clearTimeout(id);
  }, []);

  const handleBgChange = useCallback((effect: BackgroundEffect) => {
    setBgEffect(effect);
    // Se guarda SIEMPRE, conectado o no: si solo lo guardara el hook, elegir
    // fondo antes de que la sala termine de conectar no dejaría rastro.
    guardarFondo(effect);
    if (lk.connectionState === ConnectionState.Connected) void lk.setBackgroundEffect(effect);
  }, [lk.connectionState, lk.setBackgroundEffect]);

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  // Por ref, como el nombre: no cambia en una misma llamada y, si estuviera en
  // las dependencias del efecto de conexión, cualquier cambio la reconectaría.
  const sinVideoAjenoRef = useRef(sinVideoAjeno);
  sinVideoAjenoRef.current = sinVideoAjeno;
  const telemetriaRef = useRef(telemetria);
  telemetriaRef.current = telemetria;

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retried = false;
    // Espera creciente para los reintentos automáticos de la conexión inicial.
    let intentosFallidos = 0;
    const ESPERAS_RECONEXION = [2000, 5000, 10000, 20000, 30000];

    // Volviendo de una caída: todo apagado (ver volviendoDeCaidaRef).
    const deCaida = volviendoDeCaidaRef.current;
    intentoApagadoRef.current = deCaida && !volverConCamaraRef.current;
    // El traslado solo vale para el primer intento de este clic.
    const tomarLaSala = tomarLaSalaRef.current;
    tomarLaSalaRef.current = false;
    let trasladoDisponible = tomarLaSala;
    const tryConnect = async () => {
      const trasladar = trasladoDisponible;
      trasladoDisponible = false;
      try {
        await lk.connect(roomName, displayNameRef.current, isAdmin, {
          tomarLaSala: trasladar,
          initialMicOn: deCaida ? false : initialMicOn,
          initialCamOn: deCaida ? volverConCamaraRef.current : initialCamOn,
          volviendo: deCaida,
          audioDeviceId: initialAudioDeviceId,
          videoDeviceId: initialVideoDeviceId,
          audioOutputDeviceId: initialAudioOutputDeviceId,
          backgroundEffect: bgInicialRef.current,
          tokenProvider: getTokenRef.current ? () => getTokenRef.current!() : undefined,
          sinVideoAjeno: sinVideoAjenoRef.current,
          telemetria: telemetriaRef.current,
        });
      } catch (err: any) {
        if (cancelled) return;
        const msg = String(err?.message || err || "");
        // Auto-retry once on race-condition aborts (StrictMode double-mount, fast remount)
        if (!retried && /Abort handler called|aborted|AbortError/i.test(msg)) {
          retried = true;
          console.warn("[LiveKit] Signal aborted, retrying once in 600ms…", msg);
          retryTimer = setTimeout(() => { if (!cancelled) void tryConnect(); }, 600);
          return;
        }
        // La conexión inicial que falla (token que no llegó, "Failed to fetch",
        // un 5xx) SE REINTENTA SOLA con espera creciente, mientras la vista siga
        // montada. El Hub del supervisor se quedaba muerto en "Error de conexión"
        // hasta que alguien tocara un botón (Alvaro, 10/2026: "siempre tenemos un
        // error de conexión — arréglalo de una vez"). Esto NO pelea con la
        // protección de pestañas: esa es un desconecte POSTERIOR (sala viva que
        // otra pestaña adopta), nunca un throw de connect().
        const espera = ESPERAS_RECONEXION[Math.min(intentosFallidos, ESPERAS_RECONEXION.length - 1)];
        intentosFallidos++;
        console.warn(`[LiveKit] Conexión inicial falló (${msg}); se reintenta en ${espera / 1000}s`);
        retryTimer = setTimeout(() => { if (!cancelled) void tryConnect(); }, espera);
      }
    };

    void tryConnect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      lk.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomName, isAdmin, initialMicOn, initialCamOn, initialAudioDeviceId, initialVideoDeviceId, initialAudioOutputDeviceId, initialBackgroundEffect, reintentoManual]);

  // Volver de un meet grupal compartiendo pantalla como antes (Jhon, 10/09). El
  // navegador solo deja pedir la pantalla cerca del clic de "Volver"; si ya
  // pasó el momento, se avisa en vez de fallar en silencio. Una sola vez.
  const pantallaInicialRef = useRef(initialScreenShareOn);
  useEffect(() => {
    if (!pantallaInicialRef.current || lk.connectionState !== ConnectionState.Connected || lk.isScreenSharing) return;
    pantallaInicialRef.current = false;
    Promise.resolve(lk.toggleScreenShare()).catch(() => toast.info(t("messenger.callView.tocaCompartir")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lk.connectionState]);

  useEffect(() => {
    // `pagehide` y NO `beforeunload` (16/12/2026): el navegador lanza
    // `beforeunload` también al BAJAR un archivo o abrir un enlace a otra app
    // (mailto:, maven://), y ahí la página no se va. Bajar algo del Drive colgaba
    // la llamada en silencio, y el reloj de Cowork seguía como «cámara apagada».
    const h = () => { lk.disconnect(); };
    window.addEventListener("pagehide", h);
    return () => window.removeEventListener("pagehide", h);
  }, [lk.disconnect]);

  // RED DE SEGURIDAD: la llamada se colgó desde acá, pero nadie tocó «Salir» y
  // la vista sigue puesta. No es una salida: se vuelve a entrar (la cámara y el
  // micrófono vuelven apagados, con su aviso, como tras una caída).
  const salioRef = useRef(false);
  const estuvoAdentroRef = useRef(false);
  useEffect(() => { salioRef.current = false; estuvoAdentroRef.current = false; }, [roomName]);
  useEffect(() => { if (lk.connectionState === ConnectionState.Connected) estuvoAdentroRef.current = true; }, [lk.connectionState, roomName]);
  useEffect(() => {
    if (lk.connectionState !== ConnectionState.Disconnected || lk.razonDeSalida !== DisconnectReason.CLIENT_INITIATED) return;
    const id = window.setTimeout(() => {
      // Solo si estaba ADENTRO. Entrando por primera vez, o volviendo de una
      // caída, ya hay quien reintenta con esperas cada vez más largas.
      if (salioRef.current || volviendoDeCaidaRef.current || !estuvoAdentroRef.current) return;
      console.warn("[LiveKit] la llamada se colgó sin que nadie saliera; vuelvo a entrar");
      volviendoDeCaidaRef.current = true;
      setReintentoManual((n) => n + 1);
    }, 3_000);
    return () => window.clearTimeout(id);
  }, [lk.connectionState, lk.razonDeSalida]);

  const handleLeave = useCallback(() => {
    // Si ESTA persona está grabando, no se va sin parar: la grabación se
    // detiene y queda guardada (Jhon, 09/09/2026: tres grabaciones quedaron
    // días "En curso" porque quien grabó se fue). El servidor la cortaría
    // igual a los 5 min sin el iniciador; esto la deja limpia al instante y
    // le avisa a quien se va.
    const mia = leerMiGrabacion(roomName);
    if (mia) {
      const ok = window.confirm(t("messenger.callView.confirmarSalirGrabando"));
      if (!ok) return;
      void detenerAlSalir(roomName, mia.id);
    }
    olvidarCaida(roomName);
    // Salir a propósito: la próxima vez que entre aquí, entra (no queda el
    // «la tiene otro lado» de un corte anterior).
    olvidarSalaSoltada(roomName);
    salioRef.current = true;
    lk.disconnect(); onLeave(); if (!suppressLeaveToast) toast.info(t("messenger.callView.llamadaFinalizada"));
  }, [lk.disconnect, onLeave, suppressLeaveToast, roomName, t]);

  // Una acción de moderación puede volver con 403 del servidor (no eres
  // anfitrión, o intentás moderar al anfitrión): mostramos el motivo. Con el
  // honor system anterior no había respuesta posible — el mensaje salía al aire
  // y nadie sabía si había pasado algo.
  const runModeration = useCallback(async (fn: () => Promise<unknown>, okMessage: string) => {
    try {
      await fn();
      toast.success(okMessage);
    } catch (e: any) {
      toast.error(e?.message || t("messenger.callView.noSePudoAplicar"));
    }
  }, [t]);

  const handleModeration = useCallback(
    (fn: (identity: string) => Promise<void>, okMessage: string) => (identity: string) => {
      void runModeration(() => fn(identity), okMessage);
    },
    [runModeration],
  );

  // 02/12/2026: un invitado de afuera (sin sesión) no ve «Silenciar para
  // todos» ni «Quitar de la llamada»: el servidor igual se lo negaría con un
  // «Unauthorized» crudo. Y en los recuadros los handlers van envueltos (aviso
  // amable si falla, nunca una promesa rechazada sin atender). Memorizados para
  // no romper el memo de ParticipantTile.
  const soyInvitado = soyInvitadoProp || esIdentidadDeInvitado(lk.getRoom()?.localParticipant?.identity);
  const silenciarDesdeRecuadro = useMemo(
    () => (soyInvitado ? undefined : handleModeration(lk.muteParticipant, t("messenger.callView.silenciado"))),
    [soyInvitado, handleModeration, lk.muteParticipant, t],
  );
  const sacarDesdeRecuadro = useMemo(
    () => (soyInvitado ? undefined : handleModeration(lk.removeParticipant, t("messenger.callView.sacado"))),
    [soyInvitado, handleModeration, lk.removeParticipant, t],
  );

  // «SALIR» COMO ZOOM (02/12/2026): el anfitrión elige entre «Finalizar
  // reunión para todos» y «Salir de la reunión»; los demás salen directo. Es
  // anfitrión quien también ve «Terminar para todos» en Participantes.
  const esAnfitrion = isAdmin && !soyInvitado && !hideEndForAll;
  const endRoomForAll = lk.endRoomForAll;
  const finalizarParaTodos = useCallback(async () => {
    try {
      await endRoomForAll();
    } catch (e) {
      toast.error((e as Error)?.message || t("messenger.callView.noSePudoAplicar"));
      return;
    }
    handleLeave();
  }, [endRoomForAll, handleLeave, t]);

  // COMPARTIR MI PANTALLA EN LA APP → LA MINI, como los controles flotantes de
  // Zoom (02/12/2026). Solo al EMPEZAR a compartir (si la persona la agranda,
  // queda agrandada) y al dejar de compartir vuelve a la normal. Cowork vive en
  // la ventana principal (sin estado de la ventana de llamada): no le pasa.
  const compartiaRef = useRef(false);
  const miniPorCompartirRef = useRef(false);
  useEffect(() => {
    const antes = compartiaRef.current;
    compartiaRef.current = lk.isScreenSharing;
    const pedir = escritorio()?.miniaturaLlamada;
    if (!enVentanaDeLaApp || !miniaturaApp?.modo || !pedir || antes === lk.isScreenSharing) return;
    if (lk.isScreenSharing) {
      miniPorCompartirRef.current = true;
      void Promise.resolve(pedir("mini")).catch(() => {});
    } else if (miniPorCompartirRef.current) {
      miniPorCompartirRef.current = false;
      void Promise.resolve(pedir("normal")).catch(() => {});
    }
  }, [lk.isScreenSharing, enVentanaDeLaApp, miniaturaApp?.modo]);

  const handleAudioInputChange = useCallback((id: string) => { setAudioInputId(id); lk.switchAudioInput?.(id); }, [lk.switchAudioInput]);
  const handleAudioOutputChange = useCallback((id: string) => { setAudioOutputId(id); lk.switchAudioOutput?.(id); }, [lk.switchAudioOutput]);
  const handleVideoInputChange = useCallback((id: string) => { setVideoInputId(id); lk.switchVideoInput?.(id); }, [lk.switchVideoInput]);

  const handlePinParticipant = useCallback((sid: string) => {
    setPinnedSid((prev) => prev === sid ? null : sid);
  }, []);

  const shareLink = useMemo(() => {
    if (shareLinkProp) return shareLinkProp;
    const params = new URLSearchParams();
    const n = (callDisplayName || roomName).trim();
    if (n) params.set("name", n);
    const qs = params.toString();
    return `${getPublicBaseUrl()}/call/${encodeURIComponent(roomName)}${qs ? `?${qs}` : ""}`;
  }, [roomName, callDisplayName, shareLinkProp]);

  // Clear pin if participant left
  useEffect(() => {
    if (pinnedSid && !lk.participants.some((p) => p.sid === pinnedSid)) {
      setPinnedSid(null);
    }
  }, [lk.participants, pinnedSid]);

  // En Cowork (y en llamadas de 4+ personas), la cámara de quien no habla llega
  // en calidad baja (lib/calidadPorVoz.ts).
  const conectada = lk.connectionState === ConnectionState.Connected;
  const getRoomLk = lk.getRoom;
  useEffect(() => {
    const room = getRoomLk();
    if (!room || !conectada || !aplicaCalidadPorVoz(room.name)) return;
    const ultimaVez = new Map<string, number>();
    const ajustar = () => {
      const ahora = Date.now();
      // Messenger/Meet: solo con 4 o más cámaras ajenas; con menos, todos nítidos.
      const ajustarYa = ajustarConEstaGente(room.name, room.remoteParticipants.size);
      room.remoteParticipants.forEach((p) => {
        if (p.isSpeaking) ultimaVez.set(p.sid, ahora);
        const pub = p.getTrackPublication(Track.Source.Camera);
        if (!pub?.isSubscribed) return;
        try {
          const calidad = ajustarYa
            ? calidadDeCamara({ fijado: p.sid === pinnedSid, hablando: p.isSpeaking, ultimaVezHablo: ultimaVez.get(p.sid), ahora })
            : VideoQuality.HIGH;
          // App en un equipo de 8 GB o menos (lib/appLiviana.ts): como mucho media.
          const conTope = modoLivianoActivo() && calidad === VideoQuality.HIGH ? VideoQuality.MEDIUM : calidad;
          // Llamada por TCP porque la red bloquea UDP (lib/redBloqueada.ts): también media.
          pub.setVideoQuality(porRedBloqueada() && conTope === VideoQuality.HIGH ? VideoQuality.MEDIUM : conTope);
        } catch { /* la calidad nunca rompe la llamada */ }
      });
    };
    ajustar();
    room.on(RoomEvent.ActiveSpeakersChanged, ajustar);
    room.on(RoomEvent.TrackSubscribed, ajustar);
    room.on(RoomEvent.ParticipantConnected, ajustar);
    const repaso = window.setInterval(ajustar, 3_000);
    return () => {
      room.off(RoomEvent.ActiveSpeakersChanged, ajustar);
      room.off(RoomEvent.TrackSubscribed, ajustar);
      room.off(RoomEvent.ParticipantConnected, ajustar);
      window.clearInterval(repaso);
    };
  }, [getRoomLk, conectada, pinnedSid]);

  // Auto-leave when remote participants reach 0 for autoLeaveOnEmpty ms
  // Only triggers after at least one remote participant has been seen (room was populated)
  const handleLeaveRef = useRef(handleLeave);
  handleLeaveRef.current = handleLeave;
  const hadRemoteParticipantRef = useRef(false);
  useEffect(() => { hadRemoteParticipantRef.current = false; }, [roomName]);
  useEffect(() => {
    if (!autoLeaveOnEmpty || lk.connectionState !== ConnectionState.Connected) return;
    const remoteCount = lk.participants.filter((p) => !p.isLocal).length;
    if (remoteCount > 0) { hadRemoteParticipantRef.current = true; return; }
    if (!hadRemoteParticipantRef.current) return;
    const timer = setTimeout(() => { handleLeaveRef.current(); }, autoLeaveOnEmpty);
    return () => clearTimeout(timer);
  }, [autoLeaveOnEmpty, lk.participants, lk.connectionState]);

  // Fire onMediaStateChange when local participant's media state changes
  const localP = lk.participants.find((p) => p.isLocal);
  const localMicOn = localP ? !localP.isMuted : false;
  const localCamOn = localP ? !localP.isCameraOff : false;
  // Para SUPERVISAR se usa el estado real: `isCameraOff` incluye el freno de
  // dibujado del efecto de fondo, y ese freno haciendose pasar por "camara
  // apagada" es lo que le reclamaba encuadre a gente que estaba en camara.
  const camaraRealOn = localP ? !(localP.isCameraOffReal ?? localP.isCameraOff) : false;
  // ⚠️ `localP.isScreenSharing` sale de la LISTA de participantes, y esa lista
  // solo se recalcula cuando algún evento la refresca. Si queda vieja —una
  // reconexión, un evento que no llegó— el valor se pega en `false` mientras la
  // persona SÍ está compartiendo, y entonces el aviso le reclama que comparta
  // algo que ya está compartiendo. Le pasó a Alexandra en producción.
  //
  // Es el mismo bug que tuvo la cámara y tiene el mismo arreglo, que acá arriba
  // ya está probado: leer el estado REAL en un tic, no confiar en la lista.
  // Cuesta nada — es mirar una propiedad de un objeto que ya está en memoria.
  const [compartiendoReal, setCompartiendoReal] = useState(false);
  // El MediaStreamTrack de la pantalla propia, para que Argos le saque un
  // pantallazo cada minuto (igual que el de la cámara). Sale del mismo tic.
  const [localScreenTrack, setLocalScreenTrack] = useState<MediaStreamTrack | null>(null);
  useEffect(() => {
    const mirar = () => {
      const room = lk.getRoom();
      const pub = room?.localParticipant?.getTrackPublication?.(Track.Source.ScreenShare);
      const activo = !!pub && !pub.isMuted && pub.track?.mediaStreamTrack?.readyState === "live";
      setCompartiendoReal((antes) => (antes === activo ? antes : activo));
      const t = activo ? ((pub?.track?.mediaStreamTrack as MediaStreamTrack | undefined) ?? null) : null;
      setLocalScreenTrack((antes) => (antes === t ? antes : t));
    };
    mirar();
    const id = window.setInterval(mirar, 1000);
    return () => window.clearInterval(id);
  }, [lk.getRoom]);
  // Marco verde de la app (desktop/src/marcoPantalla.js): se confirma cuando la
  // pantalla sale de verdad y se quita al dejar de compartir o al salir.
  useEffect(() => { escritorio()?.marcoPantalla?.(compartiendoReal); }, [compartiendoReal]);
  useEffect(() => () => { escritorio()?.marcoPantalla?.(false); }, []);
  const onLocalScreenTrackRef = useRef(onLocalScreenTrack);
  onLocalScreenTrackRef.current = onLocalScreenTrack;
  useEffect(() => { onLocalScreenTrackRef.current?.(localScreenTrack); }, [localScreenTrack]);
  useEffect(() => () => { onLocalScreenTrackRef.current?.(null); }, []);
  // UNA SOLA PANTALLA (Alvaro, 16/11/2026): en el Supervisor Hub la pantalla se
  // publica (Argos la necesita y así se pide pantalla completa) pero nadie del
  // Hub puede suscribirse a ella; solo la ve la sala donde el supervisor habla,
  // por el clon que manda el tablero. Se recalcula cuando entra alguien o cambia
  // lo que publico.
  const salaLista = lk.connectionState === ConnectionState.Connected;
  const pantallaVisibleParaRef = useRef(pantallaVisiblePara);
  pantallaVisibleParaRef.current = pantallaVisiblePara;
  const quienesVen = (pantallaVisiblePara ?? []).join(",");
  useEffect(() => {
    if (!pantallaSoloParaMi || !salaLista) return;
    const room = lk.getRoom();
    if (!room) return;
    const aplicar = () => {
      const lp = room.localParticipant;
      const todas = Array.from(lp.trackPublications.values());
      const permitidas = todas
        .filter((p) => p.source !== Track.Source.ScreenShare && p.source !== Track.Source.ScreenShareAudio)
        .map((p) => p.trackSid);
      // Los que sí la ven (los admins libres en el Hub). La identidad de LiveKit
      // empieza con el user id (a veces lleva «__pestaña» detrás).
      const venla = new Set(pantallaVisibleParaRef.current ?? []);
      lp.setTrackSubscriptionPermissions(false, Array.from(room.remoteParticipants.values()).map((rp) => (
        venla.has(rp.identity.split("__")[0])
          ? { participantIdentity: rp.identity, allowAll: true }
          : { participantIdentity: rp.identity, allowAll: false, allowedTrackSids: permitidas }
      )));
    };
    aplicar();
    const eventos = [RoomEvent.ParticipantConnected, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished] as const;
    eventos.forEach((e) => room.on(e, aplicar));
    return () => {
      eventos.forEach((e) => room.off(e, aplicar));
      try { room.localParticipant.setTrackSubscriptionPermissions(true); } catch { /* ya colgó */ }
    };
  }, [pantallaSoloParaMi, salaLista, lk.getRoom, quienesVen]);
  // PANTALLA PRESTADA (Alvaro, 18/11/2026): el supervisor que entra a la sala de
  // un chatter le muestra la pantalla que ya comparte en el Hub, sin pedir otra.
  // Se publica un CLON (el original sigue en el Hub) y se retira al apagarla, al
  // salir o si la sala se reconecta.
  useEffect(() => {
    if (!salaLista || !pantallaPrestada || pantallaPrestada.readyState === "ended") return;
    const room = lk.getRoom();
    if (!room) return;
    const clon = pantallaPrestada.clone();
    let vivo = true;
    room.localParticipant.publishTrack(clon, { source: Track.Source.ScreenShare })
      .then(() => { if (!vivo) { try { room.localParticipant.unpublishTrack(clon, true); } catch { /* ya colgó */ } } })
      .catch((e) => {
        console.error("[LiveKit] no pude mostrar la pantalla del Hub en esta sala:", e);
        try { clon.stop(); } catch { /* noop */ }
      });
    return () => {
      vivo = false;
      try { room.localParticipant.unpublishTrack(clon, true); } catch { /* ya colgó */ }
      try { clon.stop(); } catch { /* noop */ }
    };
  }, [pantallaPrestada, salaLista, lk.getRoom]);
  // La lista se sigue usando para DIBUJAR (el tile de pantalla), que es su
  // trabajo. Para decidir si se le reclama a alguien, manda el estado real.
  const localScreenShare = compartiendoReal;

  // ── LA SALA SE CAYÓ ───────────────────────────────────────────────────────
  // Antes, cuando LiveKit se rendía (~19 s de reintentos) la persona quedaba con
  // la grilla vacía, sin cartel, sin botón y sin reconexión: una caída duraba lo
  // que tardara en darse cuenta, y el reloj de Cowork la anotaba como "sin
  // cámara". Ahora se informa la conexión al reloj (que paga hasta 10 min de
  // caídas por hora) y se muestra un cartel con un botón para volver. Decisión
  // de Jhon, 29/09/2026.
  // Sobrevive a recargar la página (sessionStorage, por sala y por pestaña): si
  // no, un F5 en medio de la caída —o la recarga sola por un deploy— hacía que el
  // primer intento fallido se leyera como "primera entrada": el reloj volvía a
  // anotar "sin cámara" y aparecía la pantalla de error que saca de la sala.
  const [yaEstuvoConectada, setYaEstuvoConectada] = useState(() => caidaEnCurso(roomName));
  // Otra sala se mira por su cuenta: entrar a una sala nueva no es "caerse".
  useEffect(() => { setYaEstuvoConectada(caidaEnCurso(roomName)); }, [roomName]);
  // Irse de la sala dentro de la app (cambiar de sala, colgar desde la
  // ventanita) borra la marca. Un F5 o una recarga por deploy no corren esta
  // limpieza, así que la marca sobrevive justo en el caso para el que existe.
  useEffect(() => () => olvidarCaida(roomName), [roomName]);
  // Se marca al LLEGAR a conectada, no con cualquier render conectado: al cambiar
  // de sala hay un render con el nombre nuevo y la conexión vieja todavía viva.
  // Arranca en "desconectada": la vista que se monta YA conectada también cuenta
  // como llegada.
  const estadoAnteriorRef = useRef<ConnectionState | string>(ConnectionState.Disconnected);
  const [volvioDeCaida, setVolvioDeCaida] = useState(false);
  useEffect(() => {
    const antes = estadoAnteriorRef.current;
    estadoAnteriorRef.current = lk.connectionState;
    if (lk.connectionState !== ConnectionState.Connected || antes === ConnectionState.Connected) return;
    setYaEstuvoConectada(true);
    olvidarCaida(roomName);
    volviendoDeCaidaRef.current = false;
    volverConCamaraRef.current = false;
    if (intentoApagadoRef.current) { intentoApagadoRef.current = false; setVolvioDeCaida(true); }
  }, [lk.connectionState, roomName]);
  const conexionDeLaSala = conexionDeSala(lk.connectionState, lk.razonDeSalida, yaEstuvoConectada);
  // El equipo se durmió (lib/equipoDormido.ts): para la vista es una sala caída
  // (cartel y botón), pero al reloj de Cowork va «dormido», que no se paga.
  const conexionActual: ConexionSala | null =
    lk.equipoDormido && conexionDeLaSala === "desconectada" ? "dormido" : conexionDeLaSala;
  const salaCaida = conexionDeLaSala === "desconectada";
  // Lo sacaron o terminó la reunión (02/12/2026): se avisa UNA vez a la página.
  const motivoForzado = yaEstuvoConectada && lk.connectionState === ConnectionState.Disconnected
    ? motivoDeSalidaForzada(lk.razonDeSalida) : null;
  const onSalidaForzadaRef = useRef(onSalidaForzada);
  onSalidaForzadaRef.current = onSalidaForzada;
  useEffect(() => {
    if (!motivoForzado) return;
    olvidarCaida(roomName);
    onSalidaForzadaRef.current?.(motivoForzado);
  }, [motivoForzado, roomName]);
  const salaConectada = lk.connectionState === ConnectionState.Connected;
  // El cartel de «la sala la tiene otro lado», según desde dónde sigue.
  const textosSalaTomada = CLAVES_SALA_TOMADA[lk.quienTieneLaSala ?? "pestana"];

  useEffect(() => {
    if (!salaCaida) return;
    volviendoDeCaidaRef.current = true;
    marcarCaida(roomName);
  }, [salaCaida, roomName]);
  // El aviso de vuelta se va solo en cuanto prende la cámara o el micrófono.
  useEffect(() => { if (lk.isCamOn || lk.isMicOn) setVolvioDeCaida(false); }, [lk.isCamOn, lk.isMicOn]);
  // Con sala de verdad (conectada o en los segundos de reintento de LiveKit).
  // Fuera de eso —caída, otra pestaña, la primera entrada que falló— los avisos
  // de "prende la cámara" mandarían a arreglar lo que no está roto.
  const conSalaViva = conexionActual === "conectada" || conexionActual === "reconectando";
  // Con la sala caída los interruptores no hacen nada: actuaban sobre una sala
  // que ya no existe (se tomaba el micrófono 15 s y salía "el micrófono no
  // enciende"). Se avisa qué hacer.
  const primeroReconectar = useCallback(() => {
    toast.info(t(lkRef.current.connectionState === ConnectionState.Disconnected
      ? "messenger.callView.primeroReconecta" : "messenger.callView.esperaALaSala"));
  }, [t]);

  // ⚠️ SE VUELVE CON UN BOTÓN, NO SOLA. Esta vista la usan TODAS las llamadas de
  // Maven, y la vuelta automática abría problemas peores que la caída: una
  // laptop que perdió el wifi volvía sola horas después a la llamada, con el
  // micrófono abierto; en Cowork, el equipo abandonado le quitaba el lugar al
  // teléfono que la persona sí estaba usando. Con el botón, vuelve quien está.
  // El botón solo aparece sin un intento en curso (ver el cartel).
  const puedeReconectar = salaCaida && lk.connectionState === ConnectionState.Disconnected;
  const onMediaStateChangeRef = useRef(onMediaStateChange);
  onMediaStateChangeRef.current = onMediaStateChange;
  // Vigilancia de encuadre sobre la cámara local. El track sale del room de
  // LiveKit, así no capturamos la cámara una segunda vez.
  //
  // SE BUSCA EN UN TIC, NO EN UN useMemo, y esto no es un detalle de estilo:
  // LiveKit publica la cámara de forma ASÍNCRONA. `localCamOn` se pone en true
  // apenas se pide la cámara, pero la publicación aparece unos instantes
  // después. Con un useMemo dependiente de `localCamOn`, el cálculo corría
  // justo en ese hueco, devolvía null, y NADA lo volvía a disparar: el
  // supervisor se quedaba con "no hay cámara" para siempre y le reclamaba a
  // alguien que estaba perfectamente encuadrado. Le pasó a Jhon probando, y
  // sobrevivía a recargar porque la carrera se repite en cada arranque.
  //
  // Un tic de un segundo cierra la carrera venga la publicación cuando venga,
  // y cuesta nada: es leer una propiedad de un objeto que ya está en memoria.
  const [localCameraTrack, setLocalCameraTrack] = useState<MediaStreamTrack | null>(null);
  useEffect(() => {
    const buscar = () => {
      const room = lk.getRoom();
      const pub = room?.localParticipant?.getTrackPublication?.(Track.Source.Camera);
      const t = (pub?.track?.mediaStreamTrack as MediaStreamTrack | undefined) ?? null;
      // Solo se avisa si CAMBIÓ: si no, cada segundo re-dispararía el detector.
      setLocalCameraTrack((antes) => (antes === t ? antes : t));
    };
    buscar();
    const id = window.setInterval(buscar, 1000);
    return () => window.clearInterval(id);
  }, [lk.getRoom, localCamOn, lk.connectionState]);
  // `enabled` NO incluye localCamOn: con la cámara apagada queremos que reporte
  // `cam_off`, no que se congele en el último estado.
  const faceWatch = useFaceWatch(localCameraTrack, !!onFaceStateChange && camaraRealOn, !!supervisorEncuadre && conSalaViva && !camaraOpcional);

  // EL SUPERVISOR VIVE ACÁ, no en la página de Cowork. Esta vista sobrevive a
  // navegar a otra sección de Maven (se muda a la ventanita flotante); la
  // página no. Cuando el aviso vivía allá, se apagaba justo cuando la persona
  // se iba a mirar otra pestaña — o sea, justo cuando más falta hace.
  // Con la sala caída la cámara se ve apagada aunque no lo esté: reclamarle
  // "prende la cámara" la mandaría a arreglar lo que no está roto, en vez de
  // enterarse de que se cayó la sala (para eso está el cartel).
  // Con la cámara opcional, Argos le habla solo con la cámara prendida.
  const argosConCamara = !camaraOpcional || camaraRealOn;
  // Fuera de turno no se toman fotos ni se juzga (Marcar entrada, 19/11/2026).
  const enTurno = useEnTurno();

  // Monitor de cámara de RRHH: vive JUSTO acá, pegado al supervisor de encuadre,
  // porque comparte su mismo track y estado y su misma vida (sobrevive a la
  // ventanita flotante). Registra las faltas gratis (cámara apagada/tapada, se
  // fue, cara incompleta) y cada ~2 min pasa un frame por la IA (celular/
  // distraído). Solo en una sala de Cowork viva; el propio hook excluye admins.
  // En la sala de Cowork se exige la PANTALLA COMPLETA (Alvaro, 10/11): si
  // elige una pestaña o una ventana, useLiveKit se la rechaza y se la pide de nuevo.
  useEffect(() => { lk.setExigirPantallaCompleta(!!supervisorEncuadre); }, [lk.setExigirPantallaCompleta, supervisorEncuadre]);
  // EN LA APP DE COMPUTADOR, COWORK COMPARTE LA PANTALLA SOLO (Alvaro, 17/11/2026:
  // «esta plataforma vive de que alguien comparta pantalla todo el tiempo»). La
  // app elige sola la pantalla completa (sin la ventanita) y, si se corta —una
  // caída, la sala que se reconecta, alguien que tocó «dejar de compartir»—, se
  // vuelve a compartir sola, con esperas que crecen si falla (10 s, 20 s… hasta
  // 5 min). Nunca durante una pausa. En el navegador no existe: ahí Chrome exige
  // un clic cada vez. Ver lib/pantallaSolaEnLaApp.ts y desktop/src/main.js.
  const appDeComputador = escritorio();
  // Con la pantalla opcional (el grupo de Luis) no se comparte sola: la
  // comparten cuando quieren (Alvaro, 18/11/2026).
  // Fuera del turno no se comparte sola (19/11/2026: «nadie mira fuera del turno»).
  const pantallaSola = !!supervisorEncuadre && !pantallaOpcional && !hideScreenShare && enTurno && typeof appDeComputador?.pantallaAutomatica === "function";
  useEffect(() => {
    if (!pantallaSola) return;
    const app = escritorio();
    app?.pantallaAutomatica?.(true);
    return () => { app?.pantallaAutomatica?.(false); };
  }, [pantallaSola]);
  // Al salir del turno (marcó salida, se cerró solo o se le acabó el horario) en
  // Cowork se deja de compartir la pantalla en ese momento: nadie la ve en vivo.
  useEffect(() => {
    if (enTurno || !supervisorEncuadre) return;
    const l = lkRef.current;
    if (l?.isScreenSharing) void l.toggleScreenShare();
  }, [enTurno, supervisorEncuadre]);
  const intentoPantallaRef = useRef({ enCurso: false, ultimo: 0, fallos: 0 });
  // EN EL HUB, QUITARLA A MANO SE RESPETA (Alvaro, 18/11/2026: «la pueden
  // apagar, pero cuenta como que no comparten»). Mientras esté así no se vuelve
  // a compartir sola; si se cae sola (la sala, el sistema), sí.
  const enHubVigilado = !!hubDelSupervisor;
  const [pantallaApagadaAMano, setPantallaApagadaAMano] = useState(false);
  const apagadaAManoRef = useRef(false);
  apagadaAManoRef.current = pantallaApagadaAMano;
  const pantallaNegraRef = useRef(false);
  const expandirMiniaturaNavegador = miniaturaNavegador?.miniatura ? miniaturaNavegador.expandir : undefined;
  const alternarPantallaDesdeBoton = useCallback(() => {
    const l = lkRef.current;
    // En la miniatura web el clic ocurre en otro documento. El selector del
    // navegador puede exigir un clic en la ventana que inicia la captura.
    if (expandirMiniaturaNavegador && !l.isScreenSharing) {
      expandirMiniaturaNavegador();
      toast.info(t("messenger.callView.compartirEnVentanaPrincipal"));
      return;
    }
    if (enHubVigilado) setPantallaApagadaAMano(l.isScreenSharing);
    return l.toggleScreenShare();
  }, [enHubVigilado, expandirMiniaturaNavegador, t]);
  useEffect(() => {
    if (!pantallaSola) return;
    const tic = () => {
      const l = lkRef.current;
      const st = intentoPantallaRef.current;
      // Compartiendo en NEGRO no es compartir: la espera sigue creciendo.
      if (l.isScreenSharing) { if (!pantallaNegraRef.current) st.fallos = 0; return; }
      if (apagadaAManoRef.current) return;
      if (st.enCurso || l.connectionState !== ConnectionState.Connected) return;
      if (estaEnPausa() || antesDePausaRef.current) return;
      if (Date.now() < proximoIntentoDePantalla(st.ultimo, st.fallos)) return;
      st.enCurso = true;
      st.ultimo = Date.now();
      st.fallos += 1; // vuelve a 0 apenas se ve compartiendo
      Promise.resolve(l.toggleScreenShare()).catch(() => {}).finally(() => { st.enCurso = false; });
    };
    const id = window.setInterval(tic, 3000);
    return () => window.clearInterval(id);
  }, [pantallaSola]);
  // Argos solo mira lo que el PUESTO pide (19/11/2026): si comparte la pantalla
  // o prende la cámara por su cuenta, eso no se le juzga.
  const avisosAutorizados = useMonitorCamara({
    track: camaraOpcional ? null : localCameraTrack,
    trackPantalla: pantallaOpcional ? null : localScreenTrack,
    camaraRealOn,
    faceWatch,
    activo: !!supervisorEncuadre && conSalaViva && argosConCamara && enTurno,
    roomNombre: roomName,
  });
  const avisosEnSala = avisosAutorizados && conexionActual === "conectada";
  useFaceNudge(avisosEnSala && argosConCamara ? faceWatch : null);
  // Argos — escalera de muestreo + grabación al distraerse (Alvaro, 08/11).
  // Solo corre cuando hay PANTALLA compartida (nada que grabar sin eso); el
  // propio hook excluye admins y respeta monitor_config.activo. Reemplaza el
  // tick normal de IA de useMonitorCamara mientras esté activo (ese se apaga
  // solo al detectar trackPantalla).
  useArgosEscaleraClip({
    trackCamara: camaraOpcional ? null : localCameraTrack,
    trackPantalla: pantallaOpcional ? null : localScreenTrack,
    faceWatch,
    activo: !!supervisorEncuadre && conSalaViva && argosConCamara && enTurno,
    roomNombre: roomName,
  });
  // El aviso de voz a la persona + su registro en el expediente los hace el
  // mismo useFaceNudge/useScreenShareNudge (voz Javi + argos_nudges). El hook
  // aparte era redundante y su registro estaba roto: se quitó (Alvaro, 09/11).
  // Cualquier llamada que NO es la sala de Cowork (Messenger, Meet, la 1:1 con
  // el coordinador) deja un latido en localStorage mientras está montada: el
  // supervisor de encuadre de Cowork lo consulta en cada tic y se calla — estar
  // en una llamada de Maven es trabajo, no una ausencia que reclamar. Cross-
  // pestaña a propósito: /call/... y Meet abren en OTRA pestaña.
  useEffect(() => {
    if (supervisorEncuadre || sinLatidoDeLlamada) return;
    latirEnLlamada();
    const id = window.setInterval(() => latirEnLlamada(), LATIDO_LLAMADA_MS);
    // También en el servidor: el vigía «fuera de Cowork» no cuenta como salida
    // estar en otra llamada de Maven (Alvaro, 11/11).
    // Con el reloj del Worker (lib/relojesFirmes, ya puesto en CriticalTimers al
    // conectar): la pestaña del Meet suele quedar atrás y Chrome adormece sus
    // relojes; para un anfitrión este latido es lo que hace que la reunión
    // cuente como Cowork (Alvaro, 17/11/2026).
    latirLlamadaEnServidor(supabase, roomName);
    const idServidor = CriticalTimers.setInterval(() => latirLlamadaEnServidor(supabase, roomName), LATIDO_SERVIDOR_MS);
    // Al salir solo se borra el latido de ESTA sala, no el de otra llamada abierta.
    return () => { window.clearInterval(id); CriticalTimers.clearInterval(idServidor); salirDeLlamada(); salirLlamadaEnServidor(supabase, roomName); };
  }, [supervisorEncuadre, sinLatidoDeLlamada, roomName]);
  // En Cowork la pantalla compartida es la mitad del trabajo: sin ella se ve la
  // cara pero no QUÉ está haciendo la persona.
  // Con la pantalla opcional (el grupo de Luis), Argos no la reclama.
  useScreenShareNudge(localScreenShare, avisosEnSala && !pantallaOpcional);
  // El Supervisor Hub: señal al dueño + pantalla en negro (hooks/useHubDelSupervisor).
  const { negra: pantallaNegra } = useHubDelSupervisor({
    sessionId: hubDelSupervisor?.sessionId ?? null,
    compartiendo: localScreenShare,
    pantalla: localScreenTrack,
    camOn: camaraRealOn,
    conexion: conexionActual,
    apagadaAMano: pantallaApagadaAMano,
    ultimoFallo: lk.ultimoFalloDePantalla,
    enPausa: estaEnPausa,
    alQuedarNegra: () => {
      // Se corta y la vuelve a pedir la app sola (con espera creciente).
      const l = lkRef.current;
      const st = intentoPantallaRef.current;
      st.fallos += 1;
      st.ultimo = Date.now();
      if (l.isScreenSharing) void l.toggleScreenShare();
    },
  });
  pantallaNegraRef.current = pantallaNegra;
  // El aviso grande al supervisor: sin pantalla (o en negro) en el Hub, con la
  // causa y un botón. En el navegador (no debería pasar: Cowork es solo en la
  // app) es la única forma de compartir: Chrome exige un clic.
  const [sinPantallaDesde, setSinPantallaDesde] = useState<number | null>(null);
  const faltaPantallaEnHub = enHubVigilado && !pantallaOpcional && !hideScreenShare && conSalaViva
    && (!localScreenShare || pantallaNegra) && !estaEnPausa() && !antesDePausaRef.current;
  useEffect(() => {
    if (!faltaPantallaEnHub) { setSinPantallaDesde(null); return; }
    setSinPantallaDesde((d) => d ?? Date.now());
    const id = window.setInterval(() => setSinPantallaDesde((d) => d ?? Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, [faltaPantallaEnHub]);
  // Unos segundos de gracia: al entrar la app la está pidiendo sola. Un solo
  // temporizador al vencer la gracia, no un reloj de 2 s que redibujaba la
  // llamada entera mientras faltaba la pantalla (19/11/2026).
  const [graciaPantallaVencida, setGraciaPantallaVencida] = useState(false);
  useEffect(() => {
    if (sinPantallaDesde == null) { setGraciaPantallaVencida(false); return; }
    const falta = GRACIA_PANTALLA_HUB_MS - (Date.now() - sinPantallaDesde);
    if (falta < 0) { setGraciaPantallaVencida(true); return; }
    setGraciaPantallaVencida(false);
    const id = window.setTimeout(() => setGraciaPantallaVencida(true), falta + 1);
    return () => window.clearTimeout(id);
  }, [sinPantallaDesde]);
  const avisoPantallaHub = sinPantallaDesde != null && (pantallaNegra || pantallaApagadaAMano || !pantallaSola || graciaPantallaVencida)
    ? textoDePantallaDelHub({ negra: pantallaNegra, apagadaAMano: pantallaApagadaAMano, fallo: lk.ultimoFalloDePantalla(), enLaApp: pantallaSola })
    : null;
  // Y que quede constancia: los mismos llamados, guardados. Va acá al lado de
  // los avisos a propósito — se anota lo que la persona efectivamente escuchó,
  // no una regla parecida calculada en otra parte que puede irse separando.
  useRegistrarLlamados({
    faceWatch,
    // Lo que no se le exige no se le anota: sin pantalla obligatoria, la falta de
    // pantalla no es un llamado; sin cámara obligatoria, solo cuenta con la
    // cámara prendida.
    compartiendo: pantallaOpcional ? true : localScreenShare,
    activo: avisosEnSala && argosConCamara && enTurno,
    // Con la sala caída, LiveKit vacía la lista de participantes y la cámara de
    // todo el mundo se ve apagada aunque esté prendida. Sin esto, una caída de
    // veinte minutos le anotaba a cada persona veinte minutos de "cámara
    // apagada" — y como Supabase vive en otro servidor, las escrituras salían.
    conectado: salaConectada,
  });
  const onFaceStateChangeRef = useRef(onFaceStateChange);
  onFaceStateChangeRef.current = onFaceStateChange;
  useEffect(() => {
    onFaceStateChangeRef.current?.(faceWatch);
  }, [faceWatch]);

  // ⚠️ EL BUG ERA LA LISTA DE DEPENDENCIAS.
  //
  // El efecto reportaba `camaraRealOn` pero su lista de dependencias miraba
  // `localCamOn`, que es OTRA variable. Y con la pantalla compartida —que es
  // justo cuando importa— `localCamOn` queda CLAVADO en false: la lista de
  // participantes trae DOS recuadros para quien comparte (`tilesDeParticipante`
  // en useLiveKit.ts) y el PRIMERO es el de la pantalla, con `isCameraOff: true`
  // escrito a mano; el `find(p => p.isLocal)` de arriba agarra ese. Entonces la
  // dependencia no cambiaba nunca, el efecto no se volvía a ejecutar y el
  // `setInterval` re-mandaba cada 10 s el `camaraRealOn` que había quedado
  // atrapado en el closure.
  //
  // Reportado por Maria Villegas el 28/09/2026: su cara visible en la grilla de
  // Maven y el reloj diciendo "cámara apagada" durante 5 minutos, con el tramo
  // empezando 3 segundos después de re-entrar a la sala. Prender y apagar la
  // cámara no la destrababa —no cambia ninguna dependencia—; solo tocar el
  // micrófono o dejar de compartir.
  //
  // ⚠️ FALLA EN LAS DOS DIRECCIONES, y por eso urge: congelado en `false` no le
  // cuenta tiempo que trabajó; congelado en `true` le cuenta tiempo con la
  // cámara apagada. Este reloj reemplaza a Hubstaff: mueve pago.
  //
  // Lo que arregla el bug son las DEPENDENCIAS: ahora miran `camaraRealOn`, que
  // es el valor que de verdad se reporta, así que un cambio sale en el momento
  // y no hasta 10 s después.
  // El ref es aparte y es defensivo: hace que el repetidor lea siempre el valor
  // vigente, así que si mañana alguien agrega un cuarto dato al aviso y se
  // olvida de ponerlo en las dependencias, el repetidor no puede volver a
  // quedarse pegado. Mismo patrón que `onMediaStateChangeRef` de acá arriba.
  // `conexionSala` va en el mismo aviso que la cámara, y no en otro: con la sala
  // caída los dos cambian en el mismo render, y el reloj tiene que ver los dos
  // juntos para no anotar un "sin cámara" de paso.
  const mediaReportadaRef = useRef<{ micOn: boolean; camOn: boolean; screenShareOn: boolean; conexionSala: ConexionSala | null }>({
    micOn: false, camOn: false, screenShareOn: false, conexionSala: null,
  });
  mediaReportadaRef.current = { micOn: localMicOn, camOn: camaraRealOn, screenShareOn: localScreenShare, conexionSala: conexionActual };
  useEffect(() => {
    const avisar = () => onMediaStateChangeRef.current?.(mediaReportadaRef.current);
    avisar();
    // Se repite cada 10 s aunque no cambie nada. El aviso "solo al cambiar"
    // deja a la persona invisible para el supervisor si ESE aviso se pierde
    // —y esta noche se perdio varias veces—; repetirlo es barato y convierte
    // cualquier hueco en 10 segundos de atraso en vez de un turno entero.
    const id = window.setInterval(avisar, 10_000);
    return () => window.clearInterval(id);
  }, [localMicOn, camaraRealOn, localScreenShare, conexionActual]);

  const effectiveLayout: "grid" | "sidebar" = useMemo(() => {
    if (pinnedSid) return "sidebar";
    const mode = viewSettings.layout;
    if (mode === "sidebar") return "sidebar";
    if (mode === "tiled") return "grid";
    // Como Meet (19/11/2026): solo la pantalla de OTRO pasa al escenario. La tuya
    // la cubre la tarjeta «Estás presentando»; no cambia la vista.
    if (lk.participants.some((p) => p.isScreenSharing && !p.isLocal)) return "sidebar";
    // Ventanita con mucha gente (Alvaro, 26/11/2026): en vez de 7 cuadritos
    // ilegibles, en grande quien habla y abajo una tira «y N más».
    if (effectiveCompact && lk.participants.length >= 5) return "sidebar";
    return "grid";
  }, [viewSettings.layout, lk.participants, pinnedSid, effectiveCompact]);

  // PERSONAS, no recuadros. Al compartir pantalla se emiten DOS tiles de la
  // misma persona (uno para la pantalla, otro para su camara), asi que
  // `participants.length` contaba de mas: dos personas se leian como tres.
  const cantidadDePersonas = useMemo(
    () => new Set(lk.participants.map((p) => p.identity)).size,
    [lk.participants],
  );

  const visibleParticipants = useMemo(() => {
    // Tu propia pantalla no es un recuadro (19/11/2026): la tarjeta «Estás
    // presentando a todos» ya la dice, sin el túnel infinito.
    let list = lk.participants.filter((p) => !(p.isLocal && p.isScreenSharing));
    if (viewSettings.hideNoVideo) list = list.filter((p) => !p.isCameraOff || p.isScreenSharing || p.isLocal);
    if (list.length > viewSettings.maxTiles) list = list.slice(0, viewSettings.maxTiles);
    return list;
  }, [lk.participants, viewSettings.hideNoVideo, viewSettings.maxTiles]);

  const spotlightParticipant = useMemo(() => {
    if (pinnedSid) {
      const pinned = visibleParticipants.find((p) => p.sid === pinnedSid);
      if (pinned) return pinned;
    }
    // Al escenario va la pantalla de OTRO. La tuya no se dibuja (ParticipantTile,
    // esMiPantalla): ponerla en grande era un cuadro que solo dice «estás
    // compartiendo», y antes de eso, el túnel de espejos que veía el supervisor.
    const noEsMiPantalla = (p: (typeof visibleParticipants)[number]) => !(p.isLocal && p.isScreenSharing);
    const ss = visibleParticipants.find((p) => p.isScreenSharing && !p.isLocal);
    // VISTA FIJA, COMO MEET EN MOSAICO (Alvaro, 19/11/2026: «el que habla va
    // cambiando… visualmente te cansa»): el escenario ya NO sigue al que habla.
    // Es la pantalla de otro, lo que fijaste con un clic, o el primero que no
    // eres tú, y ahí se queda. Quien habla solo se marca con un borde verde.
    return ss
      || visibleParticipants.find((p) => !p.isLocal && noEsMiPantalla(p))
      || visibleParticipants.find(noEsMiPantalla)
      || visibleParticipants[0];
  }, [visibleParticipants, pinnedSid]);

  // Los que NO son el destacado. Se calculaba dos veces inline; con la vista
  // compacta pasaban a ser tres, así que se nombra una vez.
  //
  // Va DESPUÉS de `spotlightParticipant` y no antes: declarar esto arriba lo
  // dejaría leyendo una variable que todavía no existe, y eso no es un detalle
  // de estilo — ese error exacto tumbó la página en producción dos veces.
  const otrosParticipantes = useMemo(
    () => visibleParticipants.filter((p) => p.sid !== spotlightParticipant?.sid),
    [visibleParticipants, spotlightParticipant],
  );
  // EL HUB COMO MEET (Alvaro, 18/11/2026): con dos o más pantallas, el dueño las
  // ve todas en mosaico; un clic agranda una (se fija) y las caras van chicas al
  // costado. adaptiveStream pide la capa de cada recuadro por su tamaño.
  const pantallasEnMosaico = useMemo(
    () => pantallasParaMosaico(visibleParticipants, { activo: mosaicoDePantallas, fijado: pinnedSid, compacto: effectiveCompact }),
    [visibleParticipants, mosaicoDePantallas, pinnedSid, effectiveCompact],
  );
  const carasDelMosaico = useMemo(
    () => (pantallasEnMosaico ? visibleParticipants.filter((p) => !p.isScreenSharing && !(p.isLocal && p.isScreenSharing)) : []),
    [pantallasEnMosaico, visibleParticipants],
  );
  // Fijada una pantalla en el Hub: volver al mosaico con un botón.
  const puedeVolverAlMosaico = mosaicoDePantallas && !!pinnedSid && !effectiveCompact
    && visibleParticipants.filter((p) => p.isScreenSharing && !p.isLocal).length >= 2;

  const room = lk.getRoom();
  // Conectando o con error, la mini entera también se toca para abrir la normal.
  const tocarMini = enMiniatura
    ? { onClick: (e: MouseEvent<HTMLDivElement>) => { if (!(e.target as HTMLElement).closest("button, a")) expandirMini(); }, title: t("messenger.miniatura.tocarParaAbrir") }
    : {};

  // Volviendo de una caída NO se tapa la llamada: se queda el cartel.
  if (lk.connectionState === ConnectionState.Connecting && !yaEstuvoConectada) {
    return (
      <div {...tocarMini} className="relative flex flex-col h-full bg-background text-foreground items-center justify-center gap-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("messenger.callView.conectando")}</p>
      </div>
    );
  }

  // Un intento de volver que falla deja `error`: no es para mostrar la pantalla
  // de error, cuyo único botón SACA de la sala. Se sigue intentando.
  if (lk.error && !salaCaida) {
    return (
      <div {...tocarMini} className="relative flex flex-col h-full bg-background text-foreground items-center justify-center gap-4">
        <p className="text-destructive font-medium">{t("messenger.callView.errorConexion")}</p>
        <p className="text-sm text-muted-foreground max-w-md text-center">{lk.error}</p>
        {/* La conexión inicial se reintenta sola (espera creciente): que se vea,
            para que nadie se quede esperando con el dedo en el botón. */}
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> {t("messenger.callView.reintentaSolo")}
        </p>
        {/* Reintentar sin salir: el botón de antes solo COLGABA, y un fetch
            cortado dejaba al supervisor con el Hub muerto hasta volver a
            entrar a mano. */}
        <div className="mt-4 flex items-center gap-3">
          <button onClick={() => setReintentoManual((n) => n + 1)} className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-sm hover:bg-primary/90">{t("messenger.callView.reintentar")}</button>
          {!sinVolverEnError && (
            <button onClick={handleLeave} className="px-4 py-2 rounded-full border border-border text-sm text-muted-foreground hover:bg-muted hover:text-foreground">{t("common.back")}</button>
          )}
        </div>
      </div>
    );
  }

  const gridCols =
    visibleParticipants.length <= 1 ? "grid-cols-1"
    : visibleParticipants.length <= 2 ? "grid-cols-1 md:grid-cols-2"
    : visibleParticipants.length <= 4 ? "grid-cols-2"
    : visibleParticipants.length <= 9 ? "grid-cols-2 md:grid-cols-3"
    : "grid-cols-3 md:grid-cols-4";

  // Navegador de sesiones/salas de Cowork. El SELECTOR va en la barra superior:
  // antes flotaba abajo, sobre el video, y tapaba el nombre de la gente y el
  // aviso de "esperando a que otros se unan" (pedido de Jhon, 10/09). Las
  // flechas de los costados siguen donde estaban.
  const salasNavegables = roomSwitcher && roomSwitcher.rooms.length > 1 ? roomSwitcher.rooms : null;
  const salaActualIdx = salasNavegables && roomSwitcher
    ? Math.max(0, salasNavegables.findIndex((r) => r.id === roomSwitcher.currentId))
    : 0;
  // Las flechas para pasar de sala van en la barra, a los lados del selector:
  // antes flotaban sobre el video y tapaban la pantalla compartida y los
  // nombres (Alvaro, 26/11/2026).
  const salaAnterior = salasNavegables ? salasNavegables[(salaActualIdx - 1 + salasNavegables.length) % salasNavegables.length] : null;
  const salaSiguiente = salasNavegables ? salasNavegables[(salaActualIdx + 1) % salasNavegables.length] : null;
  const flechaDeSala = (sala: { id: string; name: string } | null, lado: "anterior" | "siguiente") => sala ? (
    <button
      type="button"
      data-flecha-sala={lado}
      title={t("messenger.callView.irA", { name: sala.name })}
      aria-label={t(lado === "anterior" ? "messenger.callView.salaAnterior" : "messenger.callView.salaSiguiente")}
      onClick={() => setSalaPorConfirmar(sala)}
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {lado === "anterior" ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
    </button>
  ) : null;
  const selectorDeSalas = salasNavegables && roomSwitcher ? (
    <div className="relative flex min-w-0 items-center gap-0.5">
      {flechaDeSala(salaAnterior, "anterior")}
      <button
        type="button"
        onClick={() => setSalasAbiertas((v) => !v)}
        title={t("messenger.callView.cambiarDeSala")}
        className={`flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted ${effectiveCompact ? "min-w-0 max-w-[190px]" : "max-w-[240px]"}`}
      >
        <DoorOpen className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{salasNavegables[salaActualIdx]?.name ?? t("messenger.callView.salas")}</span>
        <ChevronRight className={`h-3 w-3 shrink-0 transition-transform ${salasAbiertas ? "-rotate-90" : "rotate-90"}`} />
      </button>
      {salasAbiertas && (
        <div className="absolute left-0 top-full z-40 mt-1 max-h-56 min-w-[200px] overflow-y-auto rounded-2xl border border-border bg-card/95 py-1 shadow-xl backdrop-blur-sm">
          {salasNavegables.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => { setSalasAbiertas(false); if (r.id !== roomSwitcher.currentId) roomSwitcher.onSwitch(r.id); }}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-primary/10 ${r.id === roomSwitcher.currentId ? "text-primary font-medium" : "text-foreground"}`}
            >
              <span className="w-4 shrink-0">{r.id === roomSwitcher.currentId && <Check className="h-3.5 w-3.5" />}</span>
              <span className="truncate">{r.name}</span>
            </button>
          ))}
        </div>
      )}
      {flechaDeSala(salaSiguiente, "siguiente")}
    </div>
  ) : null;

  // La barra, la miniatura y el aviso deben pedir lo mismo con un solo toque.
  const microManual = salaCaida ? primeroReconectar
    : lk.micTrasInterrupcion ? lk.activarMicTrasInterrupcion : lk.toggleMic;

  // Lo que pasa ahora, en la barra de arriba y nunca sobre el video.
  const senalDebil = (lk.isReconnecting || lk.internetDebil) && !salaCaida;
  const estadoDeLaBarra = (
    <>
      {senalDebil && (
        <span
          role="status"
          data-senal-debil
          title={t(lk.internetDebil ? "messenger.callView.internetDebil" : "messenger.callView.senal.reconectando")}
          aria-label={t(lk.internetDebil ? "messenger.callView.internetDebilCorto" : "messenger.callView.reconectando")}
          className="flex h-6 w-6 items-center justify-center rounded-full bg-warning/15 text-warning"
        >
          <WifiOff className="h-3.5 w-3.5 animate-pulse motion-reduce:animate-none" aria-hidden />
        </span>
      )}
      <RecordingControl room={room} roomName={roomName} source={recording?.source ?? "cowork"} title={recording?.title} canControl={false} compact />
      <ChipModoLiviano compacto={effectiveCompact} />
      {localScreenShare && localScreenTrack && (
        <MiPantallaCompartida
          track={localScreenTrack}
          compacto={effectiveCompact}
          onDejar={() => { void alternarPantallaDesdeBoton(); }}
          negra={enHubVigilado ? pantallaNegra : undefined}
        />
      )}
    </>
  );
  const botonGrabar = recording && !enMiniatura ? (
    <RecordingControl room={room} roomName={roomName} source={recording.source ?? "cowork"} title={recording.title} canControl variante={effectiveCompact ? "barra" : "zoom"} compact={effectiveCompact} />
  ) : null;

  return (
    <div ref={rootRef} className="relative flex flex-col h-full bg-background text-foreground">
      {enPildora && (
        <PildoraDeLlamada
          nombre={callDisplayName || lk.participants.find((p) => !p.isLocal)?.name || roomName}
          desde={inicioLlamada}
          micOn={lk.isMicOn}
          onMic={microManual}
          onColgar={handleLeave}
          onAbrir={expandirMini}
          arrastrar={arrastrarMini}
        />
      )}
      {!enMiniatura && (
        <div {...{ [ATRIBUTO_BARRA]: "arriba" }} className={desvanecer}>
          <CallTopBar
            roomName={callDisplayName || roomName}
            participantCount={cantidadDePersonas}
            onOpenAdjustView={() => setAdjustViewOpen(true)}
            shareLink={shareLink}
            hideShareLink={hideShareLink || soyInvitado}
            compact={effectiveCompact}
            tactil={tactil}
            extra={selectorDeSalas}
            acciones={accionesBarra}
            esLlamada={roomName.startsWith("call-")}
            estado={estadoDeLaBarra}
            // «Vista» del orador o de galería, como Zoom (02/12/2026).
            vista={{
              actual: effectiveLayout === "grid" ? "galeria" : "orador",
              elegir: (v) => {
                if (v === "galeria") setPinnedSid(null);
                handleViewSettingsChange({ ...viewSettings, layout: v === "galeria" ? "tiled" : "sidebar" });
              },
            }}
            onMini={enVentanaDeLaApp && miniaturaApp?.modo ? pedirMini : undefined}
          />
        </div>
      )}
      {encima}
      <ReactivarAudioLlamada room={room} />

      {/* Los carteles de conexión van en su propia fila (shrink-0), nunca
          encima del video. En la ventanita son UNA línea fina, con el texto
          entero en el title: antes el de internet débil envolvía en tres líneas
          y tapaba la pantalla y las cámaras (Alvaro, 19/11/2026). */}
      {/* Reconectando / internet débil: ya NO son franjas. Van como un puntito
          de señal en la barra de arriba (`estadoDeLaBarra`), con el texto entero
          al pasar el mouse (Alvaro, 26/11/2026: «el aviso tapa la llamada»). */}
      {/* «Tu internet se está cortando seguido» (lib/caidasSeguidas.ts): con 3
          caídas propias en 30 min, una vez por hora. Solo avisa. */}
      <AvisoCaidasSeguidas />
      {salaCaida && (
        <div role="status" className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 px-3 bg-warning/15 text-warning text-xs font-medium text-center">
          <WifiOff className="h-3.5 w-3.5 shrink-0 animate-pulse" />
          {puedeReconectar ? (
            <>
              <span>{t(lk.equipoDormido ? "messenger.callView.equipoDormido" : "messenger.callView.salaCaida")}</span>
              <button
                type="button"
                onClick={() => {
                  volverConCamaraRef.current = lk.camaraAlVolver?.() === true && !estaEnPausa();
                  setReintentoManual((n) => n + 1);
                }}
                className="rounded-full bg-warning px-3 py-1 text-warning-foreground font-semibold hover:bg-warning/90"
              >
                {t("messenger.callView.reconectarAhora")}
              </button>
            </>
          ) : (
            <span>{t("messenger.callView.volviendoALaSala")}</span>
          )}
        </div>
      )}

      {/* Fuera de las barras que se ocultan al dejar de tocar la pantalla. */}
      {lk.micTrasInterrupcion && salaConectada && !estaEnPausa() && !enPildora && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-primary/10 px-2 text-xs font-medium text-foreground">
          <span role="status" className={enMiniatura ? "sr-only" : "min-w-0 text-center"}>
            {t("messenger.callView.microTrasInterrupcion")}
          </span>
          <button
            type="button"
            disabled={lk.micEnCamino}
            onClick={() => void lk.activarMicTrasInterrupcion()}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 font-semibold underline underline-offset-4 hover:bg-primary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60"
          >
            <MicOff className="h-4 w-4 shrink-0" aria-hidden />
            {t("messenger.lobby.activarMicrofono")}
          </button>
        </div>
      )}

      {/* Nos sacaron porque esta cuenta abrió Cowork en otro lado. No se
          reconecta solo a propósito: si lo hiciera, patearía a la otra pestaña,
          que volvería a patear a esta, y así para siempre. Se le muestra qué
          pasó y se le deja elegir dónde quedarse. */}
      {volvioDeCaida && !salaCaida && (
        <div role="status" className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 px-3 bg-primary/15 text-foreground text-xs font-medium text-center">
          {/* La pantalla solo se nombra en Cowork, donde se comparte. */}
          <span>{t(supervisorEncuadre && !hideScreenShare ? "messenger.callView.volvisteALaSala" : "messenger.callView.volvisteALaLlamada")}</span>
          <button type="button" onClick={() => setVolvioDeCaida(false)} className="underline underline-offset-2 opacity-80 hover:opacity-100">
            {t("messenger.callView.entendido")}
          </button>
        </div>
      )}
      {/* «Monitoreo activo · pantallazo hace X». En su propio componente: el
          pantallazo de cada minuto ya no redibuja la llamada entera. */}
      {avisosEnSala && <MonitoreoActivo />}
      {/* La cámara no prende o se cayó sola y no volvió (19/11/2026): se dice
          POR QUÉ y se ofrece reintentar. El vigilante sigue probando solo. */}
      {lk.falloDeCamara && !estaEnPausa() && (
        <div role="alert" className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 py-2.5 px-3 bg-warning/15 text-foreground text-sm font-medium text-center">
          <VideoOff className="h-4 w-4 shrink-0 text-warning" aria-hidden />
          <span>{t(TEXTO_FALLO_CAMARA[lk.falloDeCamara].titulo)}</span>
          <span className="font-normal opacity-80">{t(TEXTO_FALLO_CAMARA[lk.falloDeCamara].detalle)}</span>
          <button type="button" onClick={() => void lk.reintentarCamara()} className="rounded-md bg-foreground/10 px-2.5 py-1 hover:bg-foreground/15">
            {t("messenger.callView.camaraFallo.reintentar")}
          </button>
        </div>
      )}
      {avisoPantallaHub && (
        <div role="alert" className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 py-2.5 px-3 bg-destructive/15 text-foreground text-sm font-medium text-center">
          <MonitorUp className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <span>{t(avisoPantallaHub.titulo)}</span>
          <span className="font-normal opacity-80">{t(avisoPantallaHub.detalle)}</span>
          <button
            type="button"
            onClick={() => {
              setPantallaApagadaAMano(false);
              intentoPantallaRef.current.fallos = 0;
              // Sin pantalla: se pide ya (en el navegador, este clic abre el
              // diálogo). En negro: se corta y la app la vuelve a pedir sola.
              void lk.toggleScreenShare();
            }}
            className="rounded-full bg-primary px-4 py-1.5 text-primary-foreground font-semibold hover:bg-primary/90"
          >
            {t("cowork.hubPantalla.compartir")}
          </button>
        </div>
      )}
      {pantallaPendiente && (
        <div className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 px-3 bg-primary/15 text-foreground text-xs font-medium text-center">
          <span>{t("messenger.callView.volvisteDeLaPausa")}</span>
          <button
            type="button"
            onClick={() => { void lk.toggleScreenShare(); setPantallaPendiente(null); }}
            className="rounded-full bg-primary px-3 py-1 text-primary-foreground font-semibold hover:bg-primary/90"
          >
            {t("messenger.callView.volverACompartir")}
          </button>
          <button type="button" onClick={() => setPantallaPendiente(null)} className="underline underline-offset-2 opacity-80 hover:opacity-100">
            {t("messenger.callView.ahoraNo")}
          </button>
        </div>
      )}
      {/* La sala la tomó otro lado. El texto dice DESDE DÓNDE sigue la persona
          (la app de Maven, otra ventana, otra pestaña: lib/sesionDuplicada.ts) y
          el botón es lo ÚNICO que la vuelve a tomar aquí: le marca al intento
          `tomarLaSala`, que deja afuera al otro lado. */}
      {lk.otraPestanaTomoLaSesion && (
        <div role="status" className="shrink-0 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 py-2 px-3 bg-warning/15 text-warning text-xs font-medium text-center">
          <Copy className="h-3.5 w-3.5 shrink-0" />
          <span>{t(textosSalaTomada.titulo)}.</span>
          <span className="font-normal opacity-80">{t(textosSalaTomada.detalle)}</span>
          <button
            type="button"
            onClick={() => { tomarLaSalaRef.current = true; setReintentoManual((n) => n + 1); }}
            className="underline underline-offset-2 hover:opacity-80"
          >
            {t(textosSalaTomada.usarAqui)}
          </button>
        </div>
      )}

      <div className="relative flex-1 flex overflow-hidden">
        <div className={cn("call-ambiente relative flex-1 overflow-hidden", enMiniatura ? "p-0" : "p-3")}>
          {puedeVolverAlMosaico && (
            <button
              type="button"
              onClick={() => setPinnedSid(null)}
              className="vidrio absolute right-5 top-5 z-20 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-foreground hover:bg-white/10"
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
              {t("cowork.hubPantalla.verTodas")}
            </button>
          )}
          {enMiniatura ? (
            <>
              <VideosEnMiniatura participantes={lk.participants} vozActiva={lk.activeSpeaker} room={room} onExpandir={expandirMini} arrastrar={arrastrarMini} />
              {enVentanaDeLaApp && miniaturaApp?.modo === "mini" && (
                <EsquinaDeLaMini onPildora={() => pedirModo("pildora")} onOcultar={() => pedirModo("ocultar")} />
              )}
            </>
          ) : pantallasEnMosaico ? (
            <div className="flex h-full flex-col gap-2">
              <MosaicoIgual>
                {pantallasEnMosaico.map((p) => (
                  <div
                    key={`${p.identity}-${p.sid}`}
                    role="button"
                    tabIndex={0}
                    title={t("cowork.hubPantalla.agrandar", { name: p.name })}
                    aria-label={t("cowork.hubPantalla.agrandar", { name: p.name })}
                    // Un clic agranda; los botones del recuadro (fijar, menú) siguen siendo suyos.
                    onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) handlePinParticipant(p.sid); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handlePinParticipant(p.sid); } }}
                    className="h-full w-full cursor-zoom-in rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <ParticipantTile llenar participant={p} room={room} className="h-full" audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />
                  </div>
                ))}
              </MosaicoIgual>
              {carasDelMosaico.length > 0 && (
                <div className="flex h-24 shrink-0 justify-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {carasDelMosaico.map((p) => (
                    <div key={`${p.identity}-${p.sid}`} className="aspect-video h-full shrink-0 overflow-hidden rounded-lg">
                      <ParticipantTile compact participant={p} room={room} className="h-full" audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : effectiveLayout === "grid" ? (
            // Techo de ancho: en un monitor ultra-ancho, con una o dos personas
            // los cajones se volvian enormes y la cara quedaba perdida en el
            // medio. Centrado y con tope se ve como en Meet.
            <div className={cn("grid gap-3 h-full mx-auto w-full max-w-[1600px]", gridCols)}>
              {visibleParticipants.map((p) => <ParticipantTile key={`${p.identity}-${p.sid}`} participant={p} room={room} audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />)}
            </div>
          ) : (
            // En COMPACTO (ventana flotante) las caras van SUPERPUESTAS sobre la
            // pantalla compartida, en la esquina, como hace Meet. En grande, al
            // costado como siempre.
            //
            // La barra lateral medía 192px FIJOS y `shrink-0`: en la ventanita
            // de 480px eso es el 40% del ancho, y como el panel grande tampoco
            // cedía (le faltaba `min-w-0`), la barra terminaba empujada fuera
            // del `overflow-hidden` del padre. La cámara estaba en el DOM pero
            // fuera de lo visible: Alexandra solo veía el cuadro de su pantalla.
            <div className={cn("h-full", effectiveCompact ? "flex flex-col gap-1.5" : "flex gap-2")}>
              {spotlightParticipant && (
                // `min-w-0` es lo que le permite al panel grande achicarse. Sin
                // eso, un flex item se niega a bajar de su contenido y desborda.
                <div className={effectiveCompact ? "min-h-0 flex-1" : "flex-1 min-w-0"}>
                  <ParticipantTile compact={effectiveCompact} participant={spotlightParticipant} room={room} large className="h-full" audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />
                </div>
              )}
              {otrosParticipantes.length > 0 && (
                effectiveCompact && tactil ? (
                  // Teléfono: TODOS los demás en una tira debajo, deslizable y con su
                  // nombre (Jhon, 10/09: "no veo todos los participantes"). Las dos
                  // caritas encimadas de la ventana flotante son para el mouse.
                  <div className="flex h-24 shrink-0 gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {otrosParticipantes.map((p) => (
                      <div key={`${p.identity}-${p.sid}`} className="aspect-video h-full shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                        <ParticipantTile compact={effectiveCompact} participant={p} room={room} className="h-full" audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />
                      </div>
                    ))}
                  </div>
                ) : effectiveCompact ? (
                  // Ventanita (Alvaro, 26/11/2026): en grande quien comparte o
                  // habla y DEBAJO una tira de caritas, sin nada encima del video.
                  // Las que no caben se cuentan en «y N más» (abre la lista).
                  <div data-tira-caritas className="flex h-16 shrink-0 items-stretch gap-1.5">
                    {otrosParticipantes.slice(0, CARITAS_EN_TIRA).map((p) => (
                      <div key={`${p.identity}-${p.sid}`} className="aspect-video h-full shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                        <ParticipantTile compact={effectiveCompact} participant={p} room={room} className="h-full" audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} />
                      </div>
                    ))}
                    {otrosParticipantes.length > CARITAS_EN_TIRA && (
                      <button
                        type="button"
                        data-y-n-mas
                        onClick={() => { setParticipantsOpen(true); setChatOpen(false); }}
                        className="flex h-full shrink-0 items-center rounded-lg bg-card/70 px-3 text-xs font-medium text-foreground ring-1 ring-white/15 hover:bg-muted"
                      >
                        {t("messenger.callView.yNMas", { n: otrosParticipantes.length - CARITAS_EN_TIRA })}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 w-48 shrink-0 overflow-y-auto">
                    {otrosParticipantes.map((p) => (
                      <div key={`${p.identity}-${p.sid}`} className="h-28 shrink-0"><ParticipantTile compact={effectiveCompact} participant={p} room={room} audioDeSala onMuteParticipant={silenciarDesdeRecuadro} onRemoveParticipant={sacarDesdeRecuadro} onPinParticipant={handlePinParticipant} pinnedSid={pinnedSid} isAdmin={isAdmin} /></div>
                    ))}
                  </div>
                )
              )}
            </div>
          )}

          {lk.participants.length <= 1 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-8 flex justify-center px-4">
              <div className="rounded-full bg-[hsl(220_3%_20%/0.9)] border border-border px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-sm">{t("messenger.callView.esperando")}</div>
            </div>
          )}



        </div>

        {chatOpen && !enMiniatura && (
          <CallChatSidebar
            messages={lk.chatMessages}
            onSend={(texto) => { lk.sendChatMessage(texto); guardarChat?.texto(texto); }}
            onSendFile={async (archivo, alAvanzar) => { await lk.sendChatFile(archivo, alAvanzar); guardarChat?.archivo(archivo); }}
            onClose={() => setChatOpen(false)}
            localIdentity={room?.localParticipant.identity || ""}
          />
        )}
        {/* El aviso de encuadre se le muestra a la PROPIA persona: si el sistema
          detecta que no se le ve, que se entere y se acomode. Es una ayuda, no
          una cámara de vigilancia silenciosa. */}
      {onFaceStateChange && faceStateLabel(faceWatch.state) && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-full bg-warning/15 border border-warning/30 px-3 py-1.5 backdrop-blur-sm">
          <span className="text-[11px] text-warning">{faceStateLabel(faceWatch.state)}</span>
        </div>
      )}

      {participantsOpen && !enMiniatura && (
          <CallParticipantsSidebar
            participants={lk.participants}
            isAdmin={isAdmin && !soyInvitado}
            soyInvitado={soyInvitado}
            onMuteParticipant={handleModeration(lk.muteParticipant, t("messenger.callView.silenciado"))}
            onRemoveParticipant={handleModeration(lk.removeParticipant, t("messenger.callView.sacado"))}
            onSetCanPublish={(identity, canPublish) =>
              runModeration(
                () => lk.setParticipantCanPublish(identity, canPublish),
                canPublish ? t("messenger.callView.puedeHablar") : t("messenger.callView.soloOyente"),
              )}
            onSetCohost={(identity, isCohost) =>
              runModeration(
                () => lk.setCohost(identity, isCohost),
                isCohost ? t("messenger.callView.ahoraCoanfitrion") : t("messenger.callView.yaNoCoanfitrion"),
              )}
            onMuteAll={() => runModeration(
              async () => {
                const muted = await lk.muteAllParticipants();
                return muted;
              },
              t("messenger.callView.todosSilenciados"),
            )}
            onEndForAll={hideEndForAll ? undefined : async () => {
              if (!window.confirm(t("messenger.callView.confirmarTerminarTodos"))) return;
              await runModeration(lk.endRoomForAll, t("messenger.callView.terminadaParaTodos"));
            }}
            onClose={() => setParticipantsOpen(false)}
          />
        )}
      </div>

      {/* La mini de Cowork recogida en una píldora (PersistentCallProvider): el
          micrófono y colgar van ahí. La llamada sigue montada igual, escondida. */}
      {miniaturaNavegador?.pildora && createPortal(
        <>
          <button
            type="button"
            data-testid="pildora-microfono"
            onClick={microManual}
            aria-pressed={lk.isMicOn}
            aria-label={t("messenger.call.microfono")}
            title={t("messenger.call.microfono")}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-full",
              lk.micEnCamino && "opacity-80",
              lk.isMicOn ? "bg-muted text-foreground hover:bg-muted/70" : "bg-destructive text-destructive-foreground hover:bg-destructive/90",
            )}
          >
            {lk.isMicOn ? <Mic className="h-3.5 w-3.5" aria-hidden /> : <MicOff className="h-3.5 w-3.5" aria-hidden />}
          </button>
          {!hideLeaveButton && (() => {
            const Salir = leaveIcon ?? PhoneOff;
            return (
              <button
                type="button"
                data-testid="pildora-colgar"
                onClick={handleLeave}
                aria-label={leaveLabel || t("messenger.call.colgar")}
                title={leaveLabel || t("messenger.call.colgar")}
                className="flex h-7 w-9 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                <Salir className="h-3.5 w-3.5" aria-hidden />
              </button>
            );
          })()}
        </>,
        miniaturaNavegador.pildora,
      )}

      {/* El audio de sala es independiente de los recuadros y de la miniatura. */}
      <RoomAudioSink room={room} preferredAudioOutputDeviceId={audioOutputId} />

      {/* Confirmar antes de cambiar de sala con las flechas. Va por encima de la
          ventanita flotante (z-[150]) y, si la llamada está en la ventana del
          sistema, se dibuja en ESE documento. */}
      {roomSwitcher && (
        <AlertDialog open={!!salaPorConfirmar} onOpenChange={(abierto) => { if (!abierto) setSalaPorConfirmar(null); }}>
          <AlertDialogContent
            container={rootRef.current?.ownerDocument?.body ?? null}
            overlayClassName="z-[300]"
            className="z-[310] max-w-sm"
          >
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <DoorOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                {t("messenger.callView.confirmarSala.titulo", { destino: salaPorConfirmar?.name ?? "" })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t("messenger.callView.confirmarSala.detalle", {
                  actual: roomSwitcher.rooms.find((r) => r.id === roomSwitcher.currentId)?.name ?? (callDisplayName || roomName),
                })}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel />
              <AlertDialogAction
                onClick={() => {
                  const destino = salaPorConfirmar;
                  setSalaPorConfirmar(null);
                  if (destino && destino.id !== roomSwitcher.currentId) roomSwitcher.onSwitch(destino.id);
                }}
              >
                {t("messenger.callView.confirmarSala.cambiar")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}

      <div {...{ [ATRIBUTO_BARRA]: "abajo" }} className={enMiniatura ? undefined : desvanecer}>
      <CallControls
        isMicOn={lk.isMicOn}
        micEnCamino={lk.micEnCamino}
        isCamOn={lk.isCamOn}
        isScreenSharing={lk.isScreenSharing}
        preparandoPantalla={lk.preparandoPantalla}
        isHandRaised={lk.isHandRaised}
        isChatOpen={chatOpen}
        unreadChatCount={lk.unreadChatCount}
        isParticipantsOpen={participantsOpen}
        currentAudioInputId={audioInputId}
        currentAudioOutputId={audioOutputId}
        currentVideoInputId={videoInputId}
        onToggleMic={microManual}
        estadoNC={usarAudioNativoEnMovil() ? undefined : lk.estadoNC}
        ncActivada={lk.ncActivada}
        onToggleCancelacionRuido={() => { void lk.toggleCancelacionRuido(); }}
        onToggleCam={salaCaida ? primeroReconectar : lk.toggleCam}
        onToggleScreenShare={salaCaida ? primeroReconectar : alternarPantallaDesdeBoton}
        onToggleHand={lk.toggleHand}
        onToggleChat={() => { const w = !chatOpen; setChatOpen(w); if (w) { setParticipantsOpen(false); lk.clearUnreadChat(); } }}
        onToggleParticipants={() => { setParticipantsOpen(!participantsOpen); if (!participantsOpen) setChatOpen(false); }}
        onSendReaction={lk.sendReaction}
        onLeave={handleLeave}
        onAudioInputChange={handleAudioInputChange}
        onAudioOutputChange={handleAudioOutputChange}
        onVideoInputChange={handleVideoInputChange}
        onOpenVideoSettings={() => setVideoSettingsOpen(true)}
        onOpenMetrics={() => setMetricsOpen(true)}
        hideScreenShare={hideScreenShare}
        hideLeaveButton={hideLeaveButton}
        miniaturaDeEscritorio={enMiniatura}
        onVolverGrande={enMiniatura ? (enVentanaDeLaApp ? () => pedirModo("normal") : expandirMini) : undefined}
        leaveLabel={leaveLabel}
        leaveIcon={leaveIcon}
        compact={effectiveCompact}
        tactil={tactil}
        flechas={!compact}
        onOpenAdjustView={() => setAdjustViewOpen(true)}
        backgroundEffect={bgEffect}
        sinFondos={esTelefono()}
        cantidadDePersonas={cantidadDePersonas}
        onToggleBlurBackground={() => handleBgChange(alternarBlur(bgEffect, ultimoBlurRef.current))}
        onElegirNivelBlur={(nivel) => handleBgChange(efectoDeNivel(nivel))}
        controlesExtra={botonGrabar || controlesExtra ? <>{botonGrabar}{controlesExtra}</> : undefined}
        onEndForAll={esAnfitrion ? () => { void finalizarParaTodos(); } : undefined}
      />
      </div>

      <AdjustViewDialog open={adjustViewOpen} onClose={() => setAdjustViewOpen(false)} settings={viewSettings} onSettingsChange={handleViewSettingsChange} />

      <VideoSettingsDialog
        open={videoSettingsOpen}
        onClose={() => setVideoSettingsOpen(false)}
        currentVideoInputId={videoInputId}
        onVideoInputChange={handleVideoInputChange}
        backgroundEffect={bgEffect}
        onBackgroundChange={handleBgChange}
      />

      <MetricsDialog
        open={metricsOpen}
        onClose={() => setMetricsOpen(false)}
        room={room}
        participants={lk.participants}
      />
    </div>
  );
}
