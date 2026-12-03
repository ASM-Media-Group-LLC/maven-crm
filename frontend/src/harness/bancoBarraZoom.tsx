// /harness.html?ver=barra-zoom[&anfitrion=1][&telefono=1][&ancho=640][&tema=claro] → la
// barra de la llamada como Zoom (02/12/2026): arriba fina (nombre, reloj, Vista, Mini)
// y abajo una fila con nombres bajo cada ícono y «Salir» rojo al final. Sin LiveKit.
import { useState } from "react";
import CallTopBar from "@/pages/messenger/videocall/CallTopBar";
import CallControls from "@/pages/messenger/videocall/CallControls";

const q = new URLSearchParams(location.search);
const anfitrion = q.get("anfitrion") === "1";
const telefono = q.get("telefono") === "1";
const ancho = Number(q.get("ancho") ?? 0) || undefined;

export function BancoBarraZoom() {
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [pantalla, setPantalla] = useState(false);
  const [vista, setVista] = useState<"orador" | "galeria">("galeria");
  const nada = () => {};
  return (
    <div className="flex h-dvh items-start justify-center bg-black">
      <div className="flex h-full flex-col bg-background text-foreground" style={{ width: telefono ? 390 : ancho ?? "100%" }}>
        <CallTopBar
          roomName="Reunión de equipo"
          participantCount={4}
          onOpenAdjustView={nada}
          shareLink="https://app.maven-ai.me/meet/demo"
          vista={{ actual: vista, elegir: setVista }}
          onMini={nada}
          telefono={telefono}
        />
        <div className="flex-1 p-3">
          <div className="h-full rounded-xl bg-muted/40" />
        </div>
        <CallControls
          isMicOn={mic} isCamOn={cam} isScreenSharing={pantalla} isHandRaised={false}
          isChatOpen={false} unreadChatCount={2} isParticipantsOpen={false}
          onToggleMic={() => setMic((v) => !v)} onToggleCam={() => setCam((v) => !v)}
          onToggleScreenShare={() => setPantalla((v) => !v)} onToggleHand={nada} onToggleChat={nada}
          onToggleParticipants={nada} onSendReaction={nada} onLeave={() => alert("Salir")}
          onEndForAll={anfitrion ? () => alert("Finalizar para todos") : undefined}
          onAudioInputChange={nada} onAudioOutputChange={nada} onVideoInputChange={nada}
          onOpenVideoSettings={nada} onOpenMetrics={nada} onOpenAdjustView={nada}
          cantidadDePersonas={4} telefono={telefono} compact={telefono} tactil={telefono}
        />
      </div>
    </div>
  );
}
