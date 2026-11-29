// Banco de pruebas: la llamada del Messenger, tipo Skype (18/11/2026).
// /harness.html?ver=llamada[&estado=llamando|grupo|entrante|en-curso][&tipo=audio][&tema=claro]
// Sin sesión ni LiveKit: la barra de arriba, la pantalla de «Llamando a…» y el
// cartel de llamada entrante se pintan con datos armados. La de «Llamando a…»
// hace sonar el tono de espera (tocar la página una vez si el navegador no deja).
import { useState } from "react";
import { Users } from "lucide-react";
import CallControls from "@/pages/messenger/videocall/CallControls";
import CallTopBar from "@/pages/messenger/videocall/CallTopBar";
import AvisoDeInvitados from "@/pages/messenger/videocall/AvisoDeInvitados";
import IncomingCallModal from "@/pages/messenger/components/IncomingCallModal";
import type { Invitado } from "@/hooks/useInvitadosDeLaLlamada";
import type { LlamadaViva } from "@/lib/llamadaInvitar";
import type { Call } from "@/hooks/useVideoCall";

const YO = "yo";

export function BancoLlamada({ estado, tipo }: { estado: string; tipo: string }) {
  const audio = tipo === "audio";
  const llamada = { id: "c1", room_id: "call-banco", call_status: "ringing", call_type: audio ? "audio" : "video" } as unknown as LlamadaViva;
  const invitados: Invitado[] =
    estado === "grupo"
      ? [
          { user_id: YO, nombre: "Alvaro Stephan Mejía", status: "accepted" },
          { user_id: "a", nombre: "Daniel Ospina", status: "ringing" },
          { user_id: "b", nombre: "Vanessa Giraldo", status: "ringing" },
          { user_id: "c", nombre: "Breyner Garzon", status: "ringing" },
        ]
      : estado === "en-curso"
        ? [
            { user_id: YO, nombre: "Alvaro Stephan Mejía", status: "accepted" },
            { user_id: "a", nombre: "Daniel Ospina", status: "accepted" },
          ]
        : [
            { user_id: YO, nombre: "Alvaro Stephan Mejía", status: "accepted" },
            { user_id: "a", nombre: "Daniel Ospina", status: "ringing" },
          ];
  const entrante = {
    id: "c2", caller_id: "x", receiver_id: YO, call_status: "ringing", room_id: "call-banco",
    start_time: null, end_time: null, caller_name: "Daniel Ospina", conversation_id: null,
    call_type: audio ? "audio" : "video", is_group: false,
  } as Call;

  return (
    <div className="fondo-glass relative flex h-dvh w-full flex-col overflow-hidden text-foreground">
      <CallTopBar
        roomName="Daniel Ospina"
        participantCount={estado === "en-curso" ? 2 : 1}
        onOpenAdjustView={() => {}}
        shareLink=""
        hideShareLink
        esLlamada
        acciones={
          <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border/60 px-3 text-xs">
            <Users className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Agregar</span>
          </button>
        }
      />
      {/* El escenario: la cámara de uno mismo, como queda mientras suena. El
          nombre chico abajo a la izquierda sobre una sombra, como en la llamada. */}
      <div className="relative flex-1 min-h-0 p-3">
        <div className="tile-estudio relative flex h-full items-center justify-center overflow-hidden rounded-2xl text-sm text-muted-foreground">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/20 text-2xl text-primary">{estado === "en-curso" ? "DO" : "T"}</span>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-10 items-end bg-gradient-to-t from-black/60 via-black/25 to-transparent px-2.5 pb-1.5">
            <span className="truncate text-[11px] font-medium text-white drop-shadow">{estado === "en-curso" ? "Daniel Ospina" : "Tú"}</span>
          </div>
        </div>
      </div>
      {/* La barra de verdad: en un teléfono se dibuja la del teléfono. */}
      <Controles audio={audio} personas={estado === "en-curso" ? 2 : 1} />
      {estado === "entrante" ? (
        <IncomingCallModal call={entrante} onAccept={() => {}} onDecline={() => {}} />
      ) : (
        <AvisoDeInvitados roomName="call-banco" uid={YO} llamada={llamada} invitados={invitados} alColgar={() => {}} alReintentar={() => {}} />
      )}
    </div>
  );
}

const nada = () => {};

function Controles({ audio, personas }: { audio: boolean; personas: number }) {
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(!audio);
  const [mano, setMano] = useState(false);
  return (
    <CallControls
      isMicOn={mic} isCamOn={cam} isScreenSharing={false} isHandRaised={mano}
      isChatOpen={false} unreadChatCount={3} isParticipantsOpen={false} cantidadDePersonas={personas}
      onToggleMic={() => setMic((v) => !v)} onToggleCam={() => setCam((v) => !v)} onToggleScreenShare={nada}
      onToggleHand={() => setMano((v) => !v)} onToggleChat={nada} onToggleParticipants={nada} onSendReaction={nada} onLeave={nada}
      onAudioInputChange={nada} onAudioOutputChange={nada} onVideoInputChange={nada}
      onOpenVideoSettings={nada} onOpenMetrics={nada} onOpenAdjustView={nada} estadoNC="apagada" ncActivada={false} onToggleCancelacionRuido={nada} sinFondos
    />
  );
}
