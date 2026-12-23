import { useState, useEffect } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import LiveKitCallView from "./messenger/videocall/LiveKitCallView";
import { useMiniaturaLlamada } from "./messenger/videocall/BarraMiniaturaLlamada";
import { LlamadaEnVentanaFlotante } from "@/components/LlamadaEnVentanaFlotante";
import { docPipSupported } from "@/pages/cowork/usePipWindow";
import PreJoinLobby from "./messenger/videocall/PreJoinLobby";
import { useQuienesEstanEnLaSala } from "@/hooks/useQuienesEstanEnLaSala";
import MeetGuestGate from "./meet/MeetGuestGate";
import InvitarDeAfuera from "./meet/InvitarDeAfuera";
import { linkParaCompartir, salaAdmiteInvitados } from "@/lib/meetLinkInvitado";
import { usePuedoInvitarExternos } from "@/hooks/usePuedoInvitarExternos";
import type { BackgroundEffect } from "./messenger/videocall/BackgroundSelector";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import BotonPantallaCompleta from "./messenger/videocall/BotonPantallaCompleta";
import { leerFondoGuardado } from "@/lib/fondoDeLlamada";
import { buscarLlamadaViva, conversacionDeLaSala } from "@/lib/llamadaInvitar";
import { guardarArchivoDeLlamada, guardarMensajeDeLlamada } from "@/lib/chatDeLaLlamada";
import { useInvitadosDeLaLlamada } from "@/hooks/useInvitadosDeLaLlamada";
import AgregarALaLlamada from "./messenger/videocall/AgregarALaLlamada";
import AvisoDeInvitados from "./messenger/videocall/AvisoDeInvitados";
import { useLanguage } from "@/hooks/useLanguage";
import { useAnunciarLlamada } from "@/hooks/useAnunciarLlamada";
import { BloqueoSoloApp, useLlamadasSoloApp } from "@/components/CoworkSoloApp";
import { salaPideApp } from "@/lib/coworkSoloApp";
import { abrirLlamadaEnMismaVentana } from "@/lib/abrirLlamada";
import { escritorio } from "@/lib/escritorio";

export default function VideoCallPage() {
  const { t } = useLanguage();
  const { roomName } = useParams<{ roomName: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isAdmin = searchParams.get("admin") === "1";
  // Viaja como título de la grabación (se guarda): no se traduce.
  const callDisplayName = searchParams.get("name") || roomName || "Videollamada";
  const { user } = useAuth();
  // Invitar gente de afuera (link directo, sin sala de espera): supervisores y
  // arriba, en un Meet o en una llamada del Messenger (Alvaro, 17/11/2026).
  // 02/12/2026: o la función de Posición N:meet.invitar_externos.
  const puedeInvitar = usePuedoInvitarExternos();
  // Llamadas del Messenger (Alvaro, 18/11/2026): contestar o llamar = entrar
  // ya, sin sala previa; la de voz arranca sin cámara.
  const directo = searchParams.get("directo") === "1";
  const soloAudio = searchParams.get("audio") === "1";
  const esDelMessenger = !!roomName?.startsWith("call-");
  const conversacion = roomName ? conversacionDeLaSala(roomName) : null;
  const [joined, setJoined] = useState(directo);
  // LLAMADAS SOLO EN LA APP (Alvaro, 18/11/2026): en el navegador de un
  // computador, una llamada interna (Messenger o Meet con sesión) no se conecta:
  // sale la misma pantalla de Cowork con «Abrir en la app». Mientras no se sabe
  // la respuesta, tampoco se conecta. Los invitados de afuera no pasan por esta
  // página (/entrar, /unirse), así que a ellos nunca les toca.
  const soloApp = useLlamadasSoloApp();
  const pideApp = salaPideApp(roomName);
  const bloqueada = pideApp && (!soloApp.listo || soloApp.estado === "bloqueo");
  const conectada = joined && !bloqueada;
  const estadoMiniatura = useMiniaturaLlamada(conectada);
  const [coworkRedirecting, setCoworkRedirecting] = useState(() => {
    // Synchronously detect cowork rooms to block rendering from the start
    return !!roomName && (roomName.startsWith("cowork_hub_") || roomName.startsWith("cowork_"));
  });
  const [joinOpts, setJoinOpts] = useState<{
    micOn: boolean;
    camOn: boolean;
    audioDeviceId?: string;
    videoDeviceId?: string;
    audioOutputDeviceId?: string;
    backgroundEffect?: BackgroundEffect;
  }>(() =>
    directo
      ? { micOn: true, camOn: !soloAudio, backgroundEffect: soloAudio ? "none" : leerFondoGuardado() }
      : { micOn: false, camOn: false, backgroundEffect: "none" },
  );
  const invitados = useInvitadosDeLaLlamada(roomName, user?.id, esDelMessenger && conectada);
  // Entrar a la sala = contestar. Si llegaste por el aviso del celular o por el
  // link del chat, tu timbre se apaga y la llamada deja de contar como perdida.
  useEffect(() => {
    // Bloqueada en el navegador: contestar es en la app, no aquí.
    if (!conectada || !esDelMessenger || !roomName || !user?.id) return;
    void (async () => {
      try {
        const viva = await buscarLlamadaViva(roomName);
        if (!viva) return;
        const ahora = new Date().toISOString();
        await (supabase.from("call_participants") as any)
          .update({ status: "accepted", actualizado: ahora })
          .eq("call_id", viva.id).eq("user_id", user.id).in("status", ["ringing", "missed", "declined"]);
        if (viva.call_status === "ringing" && viva.caller_id !== user.id) {
          await (supabase.from("calls") as any)
            .update({ call_status: "accepted", start_time: ahora })
            .eq("id", viva.id).eq("call_status", "ringing");
        }
      } catch { /* contestar es un extra: la llamada sigue igual */ }
    })();
  }, [conectada, esDelMessenger, roomName, user?.id]);
  // Detect cowork rooms and redirect to cowork dashboard
  useEffect(() => {
    if (!roomName) return;
    const isCoworkRoom = roomName.startsWith("cowork_hub_") || roomName.startsWith("cowork_");
    if (!isCoworkRoom) return;

    setCoworkRedirecting(true);
    const resolveAndRedirect = async () => {
      try {
        // Try host hub first
        if (roomName.startsWith("cowork_hub_")) {
          const { data } = await supabase
            .from("cowork_sessions")
            .select("id")
            .eq("host_hub_livekit_room", roomName)
            .eq("status", "active")
            .maybeSingle();
          if (data) {
            navigate(`/cowork?session=${data.id}&role=host`, { replace: true });
            return;
          }
        }
        // Try regular cowork room
        const { data: room } = await supabase
          .from("cowork_rooms")
          .select("session_id")
          .eq("livekit_room_name", roomName)
          .maybeSingle();
        if (room) {
          navigate(`/cowork?session=${room.session_id}`, { replace: true });
          return;
        }
      } catch (e) {
        console.error("Cowork redirect failed:", e);
      }
      // If no match found, allow normal video call rendering
      setCoworkRedirecting(false);
    };
    resolveAndRedirect();
  }, [roomName, navigate]);

  // Link para "Copiar enlace" en salas de Meet: el directo de invitado
  // (/unirse/…), el ÚNICO que se comparte (Alvaro, 02/12/2026). El interno
  // /call/... exige login y dejaba a los de afuera mirando la pantalla de login
  // (feedback 21/08). Mientras resuelve (o si falla), «Copiar enlace» no aparece.
  const { data: meetShareLink } = useQuery({
    queryKey: ["meet-share-link", roomName],
    enabled: !!user?.id && !!roomName?.startsWith("meet_") && puedeInvitar,
    staleTime: Infinity,
    queryFn: async () => {
      try {
        return await linkParaCompartir(roomName!);
      } catch {
        return null;
      }
    },
  });

  const { data: profile, isLoading, isError, isPaused, refetch } = useQuery({
    queryKey: ["profile-for-call", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Quién ya está adentro, para la sala de espera. Solo mientras la persona
  // sigue afuera: al entrar lo ve en la llamada misma.
  const quienesEstan = useQuienesEstanEnLaSala(
    roomName,
    !!user && !joined && !coworkRedirecting,
  );

  // Colgar cierra la ventana en cualquier tamaño. En la app se lo pide a ella
  // («cerrar»: sale de la pantalla completa y la cierra aunque la página no
  // suelte); una app vieja contesta null y queda el camino de siempre.
  const handleLeave = () => {
    const deSiempre = () => {
      // En el celular la llamada se abrió en la MISMA pantalla (lib/abrirLlamada.ts):
      // colgar vuelve a donde estaba, no intenta cerrar una ventana que no existe.
      if (abrirLlamadaEnMismaVentana()) {
        if (window.history.length > 1) window.history.back();
        else window.location.href = "/messenger";
        return;
      }
      window.close();
      setTimeout(() => {
        window.location.href = "/messenger";
      }, 300);
    };
    const pedir = escritorio()?.miniaturaLlamada;
    if (!pedir) return deSiempre();
    void Promise.resolve(pedir("cerrar")).then((r) => { if (!r) deSiempre(); }, deSiempre);
  };
  // Maven muestra «En llamada con… · Volver · Colgar» mientras esta pestaña vive.
  useAnunciarLlamada({ sala: roomName, nombre: callDisplayName, activa: conectada, alColgar: handleLeave });

  if (!roomName) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background text-foreground">
        <p>{t("page.call.noRoom")}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background text-foreground">
        <p>{t("page.call.signInToJoin")}</p>
      </div>
    );
  }

  // Block rendering while resolving cowork redirect
  if (coworkRedirecting) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (pideApp && soloApp.estado === "bloqueo") {
    return (
      <div className="h-dvh flex flex-col bg-background">
        <BloqueoSoloApp lugar="llamadas" />
      </div>
    );
  }

  // Al cambiar de red la consulta puede fallar o quedar pausada. Si ya hay
  // perfil, una actualización fallida no debe desmontar la llamada en curso.
  if (!profile && (isError || isPaused)) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p role="alert" className="text-sm">{t("iphone.sinConexion")}</p>
        <Button onClick={() => void refetch()}>{t("common.retry")}</Button>
      </div>
    );
  }

  if (isLoading || !profile || bloqueada) {
    return (
      <div className="h-dvh flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Es el nombre con el que te ven los demás en la llamada: no depende de tu idioma.
  const userName = profile.full_name || "Usuario";

  if (!joined) {
    return (
      <PreJoinLobby
        roomName={roomName}
        displayName={userName}
        callDisplayName={callDisplayName}
        // Si la consulta falla (edge caída, sin red) el bloque no se dibuja:
        // decir "nadie ha llegado" sin saberlo sería mentir.
        quienesEstan={quienesEstan.fallo ? undefined : { personas: quienesEstan.personas, cargando: quienesEstan.cargando }}
        onJoin={(opts) => {
          setJoinOpts(opts);
          setJoined(true);
        }}
      />
    );
  }

  return (
    <div className="h-dvh w-full overflow-hidden">
      {/* La llamada puede salir a la ventana flotante del sistema cuando la
          persona se va a otro programa: esta pestaña es SOLO la llamada, así
          que si se va, deja de verse. La ventana queda siempre al frente. */}
      <LlamadaEnVentanaFlotante activa={!estadoMiniatura}>
        <LiveKitCallView
          autoPip={!estadoMiniatura && !docPipSupported()}
          roomName={roomName}
          displayName={userName}
          callDisplayName={callDisplayName}
          estadoMiniatura={estadoMiniatura}
          isAdmin={isAdmin}
          onLeave={handleLeave}
          initialMicOn={joinOpts.micOn}
          initialCamOn={joinOpts.camOn}
          initialAudioDeviceId={joinOpts.audioDeviceId}
          initialVideoDeviceId={joinOpts.videoDeviceId}
          initialAudioOutputDeviceId={joinOpts.audioOutputDeviceId}
          initialBackgroundEffect={joinOpts.backgroundEffect}
          // Grabar: reuniones de Meet Y llamadas del chat (`call-`). Se guardan
          // en Grabaciones con la misma lógica; el título (nombre del chat) las
          // distingue. Con botón, como en Meet — no arranca sola.
          recording={
            roomName.startsWith("meet_") || roomName.startsWith("call-")
              ? { source: "meet", title: callDisplayName }
              : undefined
          }
          shareLink={meetShareLink ?? undefined}
          // En una llamada del Messenger se suma gente con «Agregar», no con un
          // link. En un Meet, sin el link de invitado no se ofrece el interno.
          hideShareLink={esDelMessenger || (roomName.startsWith("meet_") && !meetShareLink)}
          accionesBarra={
            <>
              {esDelMessenger && user && (
                <AgregarALaLlamada
                  roomName={roomName}
                  uid={user.id}
                  tipo={soloAudio ? "audio" : "video"}
                  invitados={invitados.invitados}
                  alInvitar={() => void invitados.recargar()}
                />
              )}
              {puedeInvitar && salaAdmiteInvitados(roomName) && <InvitarDeAfuera livekitRoom={roomName} />}
              <BotonPantallaCompleta estadoMiniatura={estadoMiniatura} />
            </>
          }
          guardarChat={
            esDelMessenger && conversacion && user
              ? {
                  texto: (texto) => { void guardarMensajeDeLlamada(conversacion, user.id, texto); },
                  archivo: (archivo) => { void guardarArchivoDeLlamada(conversacion, user.id, archivo); },
                }
              : undefined
          }
          encima={
            esDelMessenger && user ? (
              <AvisoDeInvitados
                roomName={roomName}
                uid={user.id}
                llamada={invitados.llamada}
                invitados={invitados.invitados}
                alColgar={handleLeave}
                alReintentar={() => void invitados.recargar()}
              />
            ) : undefined
          }
        />
        {/* Sala de espera: si es una reunión de Meet, quien está adentro (con
            cuenta) ve a los invitados sin cuenta que piden entrar y los admite.

            VA ADENTRO DEL ENVOLTORIO a propósito. Si quedara afuera, se dibuja
            en el documento de la pestaña — y justo cuando la llamada sale a la
            ventana flotante, el anfitrión está mirando la ventana y NO la
            pestaña. Un invitado podría golpear y él no ver nada, sin badge, sin
            sonido y sin nada que lo haga volver. El invitado se queda esperando
            contra un cartel que no vence nunca.

            Es un hueco que abre esta misma función: antes no había motivo para
            estar fuera de la pestaña. */}
        {/* Admitir a alguien de afuera es invitarlo: solo supervisores y
            arriba (la edge decideGuest lo exige igual). */}
        {roomName.startsWith("meet_") && puedeInvitar && <MeetGuestGate livekitRoom={roomName} />}
      </LlamadaEnVentanaFlotante>
    </div>
  );
}
