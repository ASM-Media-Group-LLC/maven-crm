import { afirmarRelojesDeLiveKit } from "@/lib/relojesFirmes";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import AudioSink from "./AudioSink";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Room, RoomEvent, Track } from "livekit-client";
import { copiaSirve } from "@/lib/microDelSupervisor";
import { nombreCorto } from "@/lib/pausaCowork";
import { VideoOff, Loader2, Monitor, Video, Copy, PictureInPicture2 } from "lucide-react";
import { esOtraPestana } from "@/lib/sesionDuplicada";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";
import { traducir, type TranslationKey } from "@/lib/i18n";
import { prestarAudioDeMonitores } from "@/lib/audioDeMonitores";

interface Props {
  roomId: string;
  /** Nombre visible de la sala. Solo para poder AVISAR con precisión cuál se
   *  quedó sin tu voz: "no pude publicar tu micro" sin decir dónde no sirve
   *  cuando se supervisan nueve. */
  roomName?: string;
  // cowork.issueLiveKitToken — devuelve { token, url, ... }
  issueToken: (purpose: string, roomId?: string) => Promise<{ token: string; url: string; soloVideo?: boolean; room?: string }>;
  // Renderizar la miniatura de video (modo 'video'). En modo 'avatars' es false: la conexión
  // sigue viva para el AUDIO, pero no dibuja video (los avatares los pinta el padre).
  showVideo: boolean;
  // Escuchar el audio entrante de esta sala (🔊). Si false, la conexión sigue pero en silencio.
  hearOn: boolean;
  // Publicar mi micro en esta sala (🎤 = master global && mic de esta sala). Usa un clon del
  // track base compartido para no capturar el micro N veces.
  broadcastOn: boolean;
  micBaseTrack: MediaStreamTrack | null;
  // Broadcastear mi CÁMARA a esta sala (misma mecánica que el micro: la cámara
  // se captura UNA vez en el dashboard y cada sala publica un clon).
  camOn?: boolean;
  camBaseTrack?: MediaStreamTrack | null;
  // Broadcastear mi PANTALLA a esta sala (una sola captura, un clon por sala).
  screenOn?: boolean;
  screenBaseTrack?: MediaStreamTrack | null;
  // Cuando el coordinador ENTRÓ a esta misma sala, el monitor se apaga: si no, aparecería
  // dos veces (📢 monitor + él mismo como participante). Default true.
  enabled?: boolean;
  // Reporta quién está compartiendo pantalla en esta sala (verdad de LiveKit, no presence).
  /** Quién comparte pantalla: nombres (para las etiquetas) e ids de usuario
   *  (para el avatar, el estado y el menú de la lista del panel). */
  onSharersChange?: (names: string[], ids?: string[]) => void;
  // Reporta quién está HABLANDO ahora (ActiveSpeakersChanged). El dashboard lo usa
  // para pintar la card en verde: se ve de un vistazo dónde hay conversación.
  onSpeakingChange?: (names: string[]) => void;
  /** Quién está CONECTADO a esta sala según LiveKit (ids de usuario). `null` =
   *  no se sabe (el monitor no conectó, o está apagado). Es la verdad para la
   *  tarjeta: las asignaciones quedan activas aunque la persona cierre la
   *  pestaña sin salir. */
  onParticipantsChange?: (ids: string[] | null) => void;
  /** Dibujar el nombre sobre cada miniatura. El tablero del supervisor lo
   *  apaga porque pone la gente (con su reloj) él mismo, al pie del video. */
  showNames?: boolean;
  /** Vista de pantalla CONTROLADA desde afuera: true = los tiles muestran la
   *  pantalla compartida (si existe); undefined = manda el estado interno
   *  (salto automático en el teléfono). La usa la pantallita de la tarjeta. */
  verPantalla?: boolean;
  /** Dibujar el botón de swap cámara↔pantalla en cada tile. El tablero lo
   *  apaga: ahí el control es la ÚNICA pantallita de la tarjeta — con dos
   *  iconos de pantalla la tarjeta se veía fatal (Álvaro, 26/10). */
  conBotonDePantalla?: boolean;
}

// Video por participante: su cámara y su pantalla (cualquiera puede faltar).
interface PartVideo {
  identity: string;
  name: string;
  camera: any | null;
  screen: any | null;
}

// Adjunta un track de video remoto a un <video>.
function VideoTile({ track, videoRef }: { track: any; videoRef?: React.MutableRefObject<HTMLVideoElement | null> }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (videoRef) videoRef.current = ref.current; });
  useEffect(() => {
    const el = ref.current;
    if (el && track) { try { track.attach(el); } catch { /* noop */ } }
    return () => { try { track?.detach(); } catch { /* noop */ } };
  }, [track]);
  // `contain` y no `cover`: esta miniatura es la que usa el supervisor para ver
  // si alguien está en cámara. `cover` rellena el rectángulo RECORTANDO, y como
  // la caja no tiene la proporción de la cámara, lo primero que se pierde es la
  // cabeza — justo lo único que hay que mirar.
  return <video ref={ref} autoPlay playsInline muted className="w-full h-full object-contain bg-black" />;
}

// Miniatura de un participante con botón de SWAP cámara ↔ pantalla. Por defecto muestra la
// cámara; si comparte pantalla, el botón deja alternar. Si NO comparte, el botón va
// deshabilitado. Solo se ADJUNTA (y por ende streamea) el track que se está viendo — el otro
// queda pausado por adaptiveStream, así ver la pantalla no cuesta ancho de banda hasta pedirlo.
function MonitorTile({ pv, viewingScreen: viendoPantalla, onSwap, showName = true, showSwap = true }: { pv: PartVideo; viewingScreen: boolean; onSwap: () => void; showName?: boolean; showSwap?: boolean }) {
  const { t } = useLanguage();
  const canSwap = !!pv.screen;
  // VER EN VENTANITA (Alvaro, 26/11/2026, video de Daniel Ospina): en Chrome, al
  // pararse sobre el video salía el botón propio de Chrome para sacarlo a una
  // ventanita encima de todo; en la app de escritorio no existe. Aquí: al pasar
  // el mouse, «Ver en ventanita» saca la PANTALLA del chatter (sin sonido) a una
  // sola ventanita flotante que queda encima de cualquier programa; abrir otra
  // reemplaza la anterior. Mientras está afuera, el recuadro muestra la pantalla
  // (es el mismo <video>: así LiveKit la sigue mandando).
  const [enVentanita, setEnVentanita] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewingScreen = viendoPantalla || (enVentanita && !!pv.screen);
  const activeTrack = viewingScreen && pv.screen ? pv.screen : pv.camera;
  const puedeVentanita = !!pv.screen && typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled;
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const salio = () => setEnVentanita(false);
    v.addEventListener("leavepictureinpicture", salio);
    return () => v.removeEventListener("leavepictureinpicture", salio);
  });
  // Si deja de compartir, la ventanita se cierra sola.
  useEffect(() => {
    if (!pv.screen && enVentanita && document.pictureInPictureElement) void document.exitPictureInPicture().catch(() => {});
  }, [pv.screen, enVentanita]);
  const abrirVentanita = async () => {
    setEnVentanita(true);
    // Un tic para que el recuadro cambie a la pantalla y el <video> la tenga puesta.
    await new Promise((r) => setTimeout(r, 150));
    const v = videoRef.current;
    if (!v) return;
    try {
      v.muted = true;
      if (v.paused) await v.play().catch(() => {});
      await v.requestPictureInPicture();
    } catch {
      setEnVentanita(false);
      toast.error(t("cowork.monitor.ventanitaFallo"));
    }
  };
  return (
    <div className="group relative overflow-hidden rounded-lg bg-black min-h-0">
      {activeTrack ? (
        <VideoTile track={activeTrack} videoRef={videoRef} />
      ) : (
        <div className="flex flex-col items-center justify-center h-full gap-1 text-muted-foreground/50">
          <VideoOff className="h-4 w-4" />
          <span className="text-[9px] tactil:text-[11px]">{t("cowork.monitor.cameraOff")}</span>
        </div>
      )}
      {showSwap && <button
        type="button"
        disabled={!canSwap}
        onClick={onSwap}
        title={
          !canSwap
            ? t("cowork.monitor.notSharing")
            : viewingScreen
              ? t("cowork.monitor.viewCamera")
              : t("cowork.monitor.viewScreen")
        }
        aria-label={viewingScreen ? t("cowork.monitor.viewCamera") : t("cowork.monitor.viewScreen")}
        // Iconito discreto (decisión de Álvaro, 26/10): solo el icono de pantalla
        // translúcido, sin relleno azul ni la palabra «Pantalla». Que una sala
        // comparte ya se ve por el 🖥️ de los avatares; aquí basta un botón limpio
        // que combina con la plataforma. Tap grande en táctil.
        className="absolute bottom-2 right-2 z-10 flex items-center justify-center rounded-md h-7 w-7 tactil:h-9 tactil:w-9 bg-black/50 text-white/90 backdrop-blur-sm transition hover:bg-black/70 disabled:cursor-not-allowed disabled:opacity-30"
      >
        {viewingScreen ? <Video className="h-3.5 w-3.5 tactil:h-4 tactil:w-4" /> : <Monitor className="h-3.5 w-3.5 tactil:h-4 tactil:w-4" />}
      </button>}
      {puedeVentanita && !enVentanita && (
        <button
          type="button"
          onClick={() => { void abrirVentanita(); }}
          title={t("cowork.monitor.verEnVentanita")}
          aria-label={t("cowork.monitor.verEnVentanita")}
          data-ver-en-ventanita
          className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white/90 opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/80 focus-visible:opacity-100 group-hover:opacity-100"
        >
          <PictureInPicture2 className="h-3.5 w-3.5" aria-hidden />
          {t("cowork.monitor.verEnVentanita")}
        </button>
      )}
      {showName && (pv.name || viewingScreen) && (
        // Nombre corto y letra apagada (diseño v5, Álvaro 26/10): la chapita
        // informa sin tapar el video ni gritar en blanco puro.
        <span className="absolute bottom-1 left-1 max-w-[85%] truncate rounded bg-black/45 px-1.5 py-0.5 text-[9px] tactil:text-[11px] text-white/85">
          {nombreCorto(pv.name)}{viewingScreen ? ` · ${t("cowork.monitor.screenSuffix")}` : ""}
        </span>
      )}
    </div>
  );
}

// ── Publicar un CLON de un track base en la sala ────────────────────────────
//
// Es la mecánica del 🎤 "hablar a la sala", generalizada para poder broadcastear
// también la cámara y la pantalla: el dashboard captura el track UNA vez y cada
// sala publica su propio clon. Conserva las tres defensas que el micro aprendió
// a los golpes:
//   · `copiaSirve`: re-publica si el clon murió o si el track base cambió.
//   · Reintentos con espera creciente que NUNCA se rinden, con aviso al 4º.
//   · Si la sala se desconecta, el clon viejo se descarta: pertenece a la
//     conexión vieja, y dejarlo colgado era quedarse mudo tras reconectar.
function useClonPublicado(opts: {
  roomRef: React.MutableRefObject<Room | null>;
  status: string;
  activo: boolean;
  baseTrack: MediaStreamTrack | null | undefined;
  source: Track.Source;
  roomId: string;
  roomName?: string;
  /** El aviso si no se puede publicar: uno por micrófono, cámara y pantalla. */
  claveFallo: TranslationKey;
}) {
  const { roomRef, status, activo, baseTrack, source, roomId, roomName, claveFallo } = opts;
  const publishedCloneRef = useRef<MediaStreamTrack | null>(null);
  const baseDelCloneRef = useRef<MediaStreamTrack | null>(null);
  const [intentoPublicar, setIntentoPublicar] = useState(0);
  const MAX_INTENTOS_PUBLICAR = 4;
  const toastId = `clon-${source}-sala-${roomId}`;

  useEffect(() => {
    const room = roomRef.current;
    if (status !== "ready") {
      // Sala caída o reconectando: el clon pertenece a la conexión VIEJA.
      // Guardarlo hacía que copiaSirve dijera "todo bien" y la sala nueva
      // quedara sin el track para siempre.
      const viejo = publishedCloneRef.current;
      if (viejo) {
        publishedCloneRef.current = null;
        baseDelCloneRef.current = null;
        try { viejo.stop(); } catch { /* noop */ }
      }
      return;
    }
    if (!room) return;
    let cancelado = false;
    // El reintento de publicar se guarda para LIMPIARLO al salir: antes quedaba
    // vivo y, en un turno largo con caídas de micro, se acumulaban temporizadores
    // que disparaban setState sobre efectos ya muertos (degradaba la pestaña).
    let timeoutReintento: number | null = null;
    (async () => {
      if (activo && baseTrack) {
        const actual = publishedCloneRef.current;
        if (copiaSirve(actual, baseDelCloneRef.current, baseTrack)) return;

        // Lo que había ya no sirve: se retira antes de poner lo nuevo, para no
        // dejar dos pistas tuyas en la sala (una de ellas muerta).
        if (actual) {
          publishedCloneRef.current = null;
          baseDelCloneRef.current = null;
          try { room.localParticipant.unpublishTrack(actual, true); } catch { /* noop */ }
          try { actual.stop(); } catch { /* noop */ }
        }

        let clone: MediaStreamTrack | null = null;
        try {
          clone = baseTrack.clone();
          publishedCloneRef.current = clone;
          baseDelCloneRef.current = baseTrack;
          await room.localParticipant.publishTrack(clone, { source });
          if (intentoPublicar !== 0) setIntentoPublicar(0);
          toast.dismiss(toastId);
        } catch (e) {
          console.error(`[cowork monitor] no pude publicar ${source} en la sala:`, e);
          if (clone) { try { clone.stop(); } catch { /* noop */ } }
          publishedCloneRef.current = null;
          baseDelCloneRef.current = null;
          if (!cancelado) {
            if (intentoPublicar === MAX_INTENTOS_PUBLICAR) {
              // traducir() y no el hook: esto corre dentro de un efecto, cuando falla.
              toast.error(traducir(claveFallo, { room: roomName ? traducir("cowork.monitor.quotedRoom", { room: roomName }) : traducir("cowork.monitor.aRoom") }), {
                description: traducir("cowork.monitor.publishRetrying"),
                duration: 15_000,
                id: toastId,
              });
            }
            const espera = intentoPublicar < MAX_INTENTOS_PUBLICAR
              ? 2_000 * (intentoPublicar + 1)
              : 15_000;
            timeoutReintento = window.setTimeout(() => setIntentoPublicar((n) => n + 1), espera);
          }
        }
      } else {
        const clone = publishedCloneRef.current;
        if (clone) {
          publishedCloneRef.current = null;
          baseDelCloneRef.current = null;
          try { room.localParticipant.unpublishTrack(clone, true); } catch { /* noop */ }
          try { clone.stop(); } catch { /* noop */ }
        }
      }
    })();
    return () => {
      cancelado = true;
      if (timeoutReintento != null) window.clearTimeout(timeoutReintento);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, baseTrack, status, intentoPublicar]);

  // Al desmontar el monitor, el clon no puede quedar vivo reteniendo hardware.
  useEffect(() => () => {
    const clone = publishedCloneRef.current;
    if (clone) {
      publishedCloneRef.current = null;
      baseDelCloneRef.current = null;
      try { roomRef.current?.localParticipant.unpublishTrack(clone, true); } catch { /* noop */ }
      try { clone.stop(); } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

// Monitor EN VIVO de una sala para el dashboard del host: escucha su audio, puede hablarle
// (publica el micro del coordinador) y muestra el video en miniatura. Una Room LiveKit propia
// por sala (adaptiveStream → capa baja para thumbnails). El coordinador aparece como
// "📢 Coordinador" (solo audio) en las salas donde tenga el micro activo.
function CoworkRoomMonitor({ roomId, roomName, issueToken, showVideo, hearOn, broadcastOn, micBaseTrack, camOn = false, camBaseTrack = null, screenOn = false, screenBaseTrack = null, enabled = true, onSharersChange, onSpeakingChange, showNames = true, onParticipantsChange, verPantalla, conBotonDePantalla = true }: Props) {
  const { t } = useLanguage();
  const esMovil = useIsMobile();
  const [partVideos, setPartVideos] = useState<PartVideo[]>([]);
  const [audioTracks, setAudioTracks] = useState<Array<{ sid: string; track: any }>>([]);
  // Qué participantes están mostrando su PANTALLA en vez de su cámara (por identity).
  const [screenView, setScreenView] = useState<Record<string, boolean>>({});
  // Cuando alguien EMPIEZA a compartir pantalla, la miniatura salta sola a la
  // pantalla (y vuelve a la cámara cuando deja de compartir). SOLO EN EL
  // TELÉFONO: ahí el supervisor se queda en estas miniaturas y sin el salto
  // solo veía la cara (Álvaro, 21/10). En ESCRITORIO este salto resultó ser
  // una bomba: con 8-9 salas compartiendo, el tablero pasaba de decodificar
  // camaritas livianas a 8-9 PANTALLAS en alta resolución a la vez, y el
  // navegador del supervisor se congelaba en segundos (Álvaro, 23/10). En
  // escritorio vuelve a ser como antes: cámara por defecto + botón manual.
  // Solo actúa en el CAMBIO (empezó / dejó): un swap manual se respeta.
  const compartiendoPrev = useRef<Set<string>>(new Set());
  useEffect(() => {
    const compartenAhora = new Set(partVideos.filter((p) => p.screen).map((p) => p.identity));
    if (esMovil) {
      setScreenView((prev) => {
        const next = { ...prev };
        let cambio = false;
        for (const id of compartenAhora) {
          if (!compartiendoPrev.current.has(id)) { next[id] = true; cambio = true; }
        }
        for (const id of compartiendoPrev.current) {
          if (!compartenAhora.has(id)) { next[id] = false; cambio = true; }
        }
        return cambio ? next : prev;
      });
    }
    compartiendoPrev.current = compartenAhora;
  }, [partVideos, esMovil]);
  // "duplicada" NO es un error y por eso es un estado aparte: la sala está
  // perfecta, lo que pasa es que esta cuenta abrió Cowork en otro lado y
  // LiveKit nos sacó de acá. Mezclarlo con "error" era lo que disparaba el
  // reintento, y el reintento era el bucle.
  const [status, setStatus] = useState<"connecting" | "ready" | "error" | "permiso" | "duplicada">("connecting");
  // Reintentos de la miniatura. Antes, un `Disconnected` dejaba la card en
  // "Reconectando…" PARA SIEMPRE: el coordinador quedaba mirando una
  // sala que en realidad estaba llena y trabajando. Una supervisión que se
  // queda ciega en silencio es peor que uno que avisa que está ciega.
  const [intento, setIntento] = useState(0);
  const [soloVideo, setSoloVideo] = useState(false);
  const fallos = useRef(0);
  const reintentoRef = useRef<number | null>(null);
  const roomRef = useRef<Room | null>(null);
  const onSharersRef = useRef(onSharersChange);
  onSharersRef.current = onSharersChange;
  const onParticipantsRef = useRef(onParticipantsChange);
  onParticipantsRef.current = onParticipantsChange;
  /** Mi propia identidad en ESTA sala, capturada al conectar.
   *  Antes se leía `roomRef.current?.localParticipant?.identity` en el momento
   *  de filtrar, y durante una reconexión eso puede ser null: ahí el filtro no
   *  filtraba nada y MI PROPIA voz pintaba la tarjeta de verde, como si
   *  estuviera hablando el chatter. */
  const identidadLocalRef = useRef<string | null>(null);
  const onSpeakingRef = useRef(onSpeakingChange);
  onSpeakingRef.current = onSpeakingChange;

  const getToken = useCallback(async () => {
    const r = await issueToken("monitor_room", roomId);
    return r;
  }, [roomId, issueToken]);

  // Conexión (una sola vez por sala). Si el coordinador entró a esta sala, NO conectamos
  // el monitor (evita la doble presencia 📢-monitor + participante real).
  useEffect(() => {
    if (!enabled) { setStatus("connecting"); onSharersRef.current?.([]); onSpeakingRef.current?.([]); onParticipantsRef.current?.(null); return; }
    let cancelled = false;
    // Espera creciente, con techo: si LiveKit está caído no tiene sentido
    // martillarlo desde nueve miniaturas a la vez, pero tampoco rendirse.
    setStatus("connecting");
    let visual = false;
    let renovar: number | undefined;
    let vigilancia: number | undefined;
    const limpiarVista = () => { window.clearTimeout(renovar); window.clearTimeout(vigilancia); };
    const programarReintento = () => {
      if (cancelled || reintentoRef.current !== null) return;
      const esperaMs = Math.min(30_000, 3_000 * 2 ** Math.min(fallos.current++, 4));
      reintentoRef.current = window.setTimeout(() => {
        reintentoRef.current = null;
        setIntento((n) => n + 1);
      }, esperaMs);
    };

    // Píxeles reales de la pantalla (retina): la pantalla del chatter se pedía
    // en 720p y se estiraba, pixeleada (Alvaro, 18/11/2026).
    afirmarRelojesDeLiveKit();
    const room = new Room({ adaptiveStream: { pixelDensity: "screen" }, dynacast: true });
    // El AudioContext de todas las salas del Hub es UNO (lib/audioDeMonitores):
    // crear uno por sala al conectar trababa la página apenas llegaba el token.
    prestarAudioDeMonitores(room);
    roomRef.current = room;

    // Guarda la cámara o la pantalla de un participante en su casillero.
    const addVideo = (participant: any, pub: any, track: any) => {
      const source = pub?.source ?? track?.source;
      const isCam = source === Track.Source.Camera;
      const isScreen = source === Track.Source.ScreenShare;
      if (!isCam && !isScreen) return;
      const identity = participant?.identity ?? track?.sid ?? "?";
      const name = participant?.name || participant?.identity || traducir("cowork.common.someone");
      setPartVideos((prev) => {
        const i = prev.findIndex((p) => p.identity === identity);
        if (i === -1) {
          return [...prev, { identity, name, camera: isCam ? track : null, screen: isScreen ? track : null }];
        }
        const next = [...prev];
        next[i] = {
          ...next[i],
          name,
          camera: isCam ? track : next[i].camera,
          screen: isScreen ? track : next[i].screen,
        };
        return next;
      });
    };
    const addAudio = (track: any) => {
      setAudioTracks((prev) => (prev.some((t) => t.sid === track.sid) ? prev : [...prev, { sid: track.sid, track }]));
    };
    const removeVideoBySid = (sid: string) => {
      setPartVideos((prev) =>
        prev
          .map((p) => ({
            ...p,
            camera: p.camera?.sid === sid ? null : p.camera,
            screen: p.screen?.sid === sid ? null : p.screen,
          }))
          .filter((p) => p.camera || p.screen),
      );
    };

    // Verdad de LiveKit: escanea las publicaciones de la sala y reporta quién comparte
    // pantalla (source=ScreenShare). Más confiable que el presence auto-reportado.
    const recomputeSharers = () => {
      if (!roomRef.current) return;
      const names: string[] = [];
      const ids: string[] = [];
      const sharerIds: string[] = [];
      roomRef.current.remoteParticipants.forEach((p: any) => {
        const identity: string = p.identity || "";
        // Otros monitores y vistas previas de supervisores no son gente de la sala.
        if (!identity.startsWith("__")) ids.push(identity);
        const sharing = Array.from(p.trackPublications.values()).some(
          (pub: any) => pub.source === Track.Source.ScreenShare && pub.kind === Track.Kind.Video,
        );
        if (sharing) {
          names.push(p.name || p.identity || traducir("cowork.common.someone"));
          if (identity && !identity.startsWith("__")) sharerIds.push(identity);
        }
      });
      onSharersRef.current?.(names, sharerIds);
      onParticipantsRef.current?.(ids);
    };

    room
      .on(RoomEvent.TrackSubscribed, (t: any, pub: any, participant: any) => {
        if (cancelled) return;
        if (t?.kind === Track.Kind.Video) addVideo(participant, pub, t);
        else if (!visual && t?.kind === Track.Kind.Audio) addAudio(t);
        recomputeSharers();
      })
      .on(RoomEvent.TrackUnsubscribed, (t: any) => {
        if (t?.kind === Track.Kind.Video) removeVideoBySid(t.sid);
        else setAudioTracks((prev) => prev.filter((x) => x.sid !== t.sid));
        recomputeSharers();
      })
      .on(RoomEvent.TrackPublished, () => recomputeSharers())
      .on(RoomEvent.TrackUnpublished, () => recomputeSharers())
      .on(RoomEvent.ParticipantConnected, () => recomputeSharers())
      .on(RoomEvent.ParticipantDisconnected, () => recomputeSharers())
      // En una reconexión completa livekit-client vacía la lista de gente y la
      // vuelve a llenar cuando entra: mientras tanto NO se sabe quién está
      // (null → la tarjeta cae a los asignados en vez de decir "Sin participantes").
      .on(RoomEvent.Reconnecting, () => onParticipantsRef.current?.(null))
      .on(RoomEvent.Reconnected, () => recomputeSharers())
      // Quién habla AHORA. Excluimos al participante local: cuando el coordinador
      // le habla a la sala publica su micro acá, y su propia voz no debe pintar la
      // card como si estuvieran hablando los chatters.
      .on(RoomEvent.ActiveSpeakersChanged, (speakers: any[]) => {
        const remotos = (speakers || [])
          // Doble guarda: `isLocal` lo dice LiveKit y no depende de ninguna
          // referencia nuestra; la identidad capturada al conectar es el
          // respaldo. Cualquiera de las dos alcanza para no contarme a mí.
          .filter((sp) => !sp?.isLocal && sp?.identity !== identidadLocalRef.current)
          .map((sp) => sp?.name || sp?.identity || traducir("cowork.common.someone"));
        onSpeakingRef.current?.(remotos);
      })
      // OJO con reintentar acá sin mirar la razón: si nos sacaron porque la
      // misma cuenta entró en otra pestaña, reconectar la patea a ella, que
      // reconecta y nos patea a nosotros. Bucle infinito, y desde afuera se ve
      // como la miniatura parpadeando y la persona entrando y saliendo sola.
      .on(RoomEvent.Disconnected, (razon) => {
        if (cancelled) return;
        limpiarVista();
        onParticipantsRef.current?.(null);   // sin conexión no hay verdad que ofrecer
        if (esOtraPestana(razon)) { setStatus("duplicada"); return; }
        setStatus("error");
        programarReintento();
      });

    (async () => {
      try {
        const actual = await getToken();
        const { token, url } = actual;
        visual = actual.soloVideo === true;
        if (cancelled) return;
        setSoloVideo(visual);
        await room.connect(url, token);
        if (cancelled) { room.disconnect(); return; }
        identidadLocalRef.current = room.localParticipant?.identity ?? null;
        setStatus("ready");
        // Restablecer la espera sin desmontar la conexión recién recuperada.
        fallos.current = 0;
        if (visual) {
          const comprobar = () => {
            if (cancelled) return;
            if (!room.remoteParticipants.has("__control")) { setIntento(n => n + 1); return; }
            vigilancia = window.setTimeout(comprobar, 10_000);
          };
          vigilancia = window.setTimeout(comprobar, 12_000);
          const renovarVista = async () => {
            try {
              const siguiente = await getToken();
              if (cancelled) return;
              if (!siguiente.soloVideo || siguiente.room !== actual.room) { setIntento(n => n+1); return; }
              renovar = window.setTimeout(renovarVista, 45_000);
            } catch (e) {
              if (cancelled) return;
              if ((e as {status?:number})?.status === 403) { setIntento(n => n + 1); return; }
              renovar = window.setTimeout(renovarVista, 10_000);
            }
          };
          renovar = window.setTimeout(renovarVista, 45_000);
        }
        room.remoteParticipants.forEach((p: any) => {
          p.trackPublications.forEach((pub: any) => {
            if (!pub.track || !pub.isSubscribed) return;
            if (pub.kind === Track.Kind.Video) addVideo(p, pub, pub.track);
            else if (!visual && pub.kind === Track.Kind.Audio) addAudio(pub.track);
          });
        });
        recomputeSharers();
      } catch (e) {
        if (cancelled) return;
        if ((e as {status?: number})?.status === 403) { setStatus("permiso"); return; }
        setStatus("error");
        programarReintento();
      }
    })();

    return () => {
      cancelled = true;
      limpiarVista();
      if (reintentoRef.current !== null) { window.clearTimeout(reintentoRef.current); reintentoRef.current = null; }
      onSharersRef.current?.([]);
      onSpeakingRef.current?.([]);
      setPartVideos([]);
      setAudioTracks([]);
      // Los clones publicados (micro/cámara/pantalla) los limpia su propio
      // hook (useClonPublicado) cuando status deja de ser "ready" o al desmontar.
      try { room.disconnect(); } catch { /* noop */ }
      roomRef.current = null;
    };
    // `intento` en las dependencias es LO QUE HACE que el reintento ocurra:
    // al subirlo, el efecto se rehace y vuelve a conectar la sala.
  }, [getToken, enabled, intento]);

  // ── SI LA SALA NO ESTÁ CONECTADA, NO SABEMOS QUIÉN HABLA ────────────────
  //
  // El borde verde de la tarjeta significa "acá hay alguien hablando AHORA", y
  // ese dato llega por eventos en vivo de la sala. Si la sala se desconectó,
  // dejan de llegar — pero la última lista se quedaba pegada, así que quien
  // estuviera hablando en el instante justo de la caída dejaba la tarjeta
  // VERDE PARA SIEMPRE. El supervisor veía conversación donde no había nadie.
  //
  // La lista solo se limpiaba al desmontar el monitor o al desactivarlo; NO al
  // desconectarse. Acá se cubre cualquier estado que no sea "conectado":
  // desconexión, error, reintento y sesión duplicada.
  //
  // Mejor no decir nada que decir algo de hace veinte minutos.
  useEffect(() => {
    if (status === "ready") return;
    onSpeakingRef.current?.([]);
    onSharersRef.current?.([]);
  }, [status]);

  // Los tres broadcasts del coordinador hacia esta sala, con la MISMA mecánica
  // (clon del track base + copiaSirve + reintentos que no se rinden):
  useClonPublicado({ roomRef, status, activo: !soloVideo && broadcastOn, baseTrack: micBaseTrack, source: Track.Source.Microphone, roomId, roomName, claveFallo: "cowork.monitor.publishFailed.mic" });
  useClonPublicado({ roomRef, status, activo: !soloVideo && camOn, baseTrack: camBaseTrack, source: Track.Source.Camera, roomId, roomName, claveFallo: "cowork.monitor.publishFailed.camera" });
  useClonPublicado({ roomRef, status, activo: !soloVideo && screenOn, baseTrack: screenBaseTrack, source: Track.Source.ScreenShare, roomId, roomName, claveFallo: "cowork.monitor.publishFailed.screen" });

  return (
    <>
      {/* Audio entrante (invisible). muted corta la reproducción sin desconectar. */}
      {!soloVideo && audioTracks.map((t) => <AudioSink key={t.sid} track={t.track} muted={!hearOn} />)}

      {soloVideo && showVideo && status === "ready" && (
        <span className="absolute right-2 top-2 z-10 rounded bg-black/75 px-2 py-1 text-xs text-white pointer-events-none">{t("cowork.monitor.videoOnly")}</span>
      )}
      {/* Miniatura de video (solo en modo 'video'). */}
      {showVideo && (
        status === "connecting" ? (
          <div className="flex items-center justify-center h-full text-muted-foreground/60"><Loader2 className="h-4 w-4 animate-spin" /></div>
        ) : status === "duplicada" ? (
          // Se le dice qué pasó y se le da la salida en el mismo lugar. Antes
          // esto caía en "Preview no disponible", que hacía pensar que la sala
          // estaba rota cuando en realidad estaba llena y trabajando.
          <div className="flex flex-col items-center justify-center h-full gap-1 px-2 text-center">
            <Copy className="h-4 w-4 text-muted-foreground/50" />
            <span className="text-[10px] tactil:text-[11px] text-muted-foreground/70">{t("cowork.monitor.otherWindow")}</span>
            <button
              type="button"
              onClick={() => setIntento((n) => n + 1)}
              className="text-[10px] underline text-primary hover:text-primary/80"
            >
              {t("cowork.monitor.useHere")}
            </button>
          </div>
        ) : status === "error" || status === "permiso" ? (
          // Mismo trato que "duplicada": decir qué pasó Y dar la salida ahí
          // mismo. El texto en cursiva solo, sin botón, dejaba la sala con
          // cara de rota hasta recargar la página (Aurora, 10/2026).
          <div className="flex flex-col items-center justify-center h-full gap-1 px-2 text-center">
            <VideoOff className="h-4 w-4 text-muted-foreground/50" />
            <span className="text-[10px] tactil:text-[11px] text-muted-foreground/70">{t(status === "permiso" ? "cowork.monitor.restricted" : "cowork.monitor.previewUnavailable")}</span>
            <button
              type="button"
              onClick={() => setIntento((n) => n + 1)}
              className="text-[10px] underline text-primary hover:text-primary/80"
            >
              {t(status === "permiso" ? "cowork.monitor.checkAccess" : "cowork.monitor.retry")}
            </button>
          </div>
        ) : partVideos.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-1 text-muted-foreground/50">
            <VideoOff className="h-4 w-4" />
            <span className="text-[10px] tactil:text-[11px]">{t("cowork.monitor.camerasOff")}</span>
          </div>
        ) : (
          <div className={`grid ${partVideos.length === 1 ? "grid-cols-1" : "grid-cols-2"} gap-1 h-full auto-rows-fr`}>
            {partVideos.map((pv) => (
              <MonitorTile
                key={pv.identity}
                pv={pv}
                viewingScreen={(verPantalla ?? !!screenView[pv.identity]) && !!pv.screen}
                showName={showNames}
                showSwap={conBotonDePantalla}
                onSwap={() => setScreenView((m) => ({ ...m, [pv.identity]: !m[pv.identity] }))}
              />
            ))}
          </div>
        )
      )}
    </>
  );
}

// Memoizado: el tablero re-renderiza cada segundo (reloj) y con cada evento de
// presencia/voz; sin memo, los 8-9 monitores y sus videos se reconciliaban en
// cada tick. Con props estables (ver manejadores en CoworkHostDashboard), cada
// monitor solo se redibuja cuando SU sala cambia.
export default memo(CoworkRoomMonitor);
