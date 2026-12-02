import { useEffect, useState, type ReactNode } from "react";
import type { Room } from "livekit-client";
import type { LKParticipant } from "@/hooks/useLiveKit";
import { useLanguage } from "@/hooks/useLanguage";
import ParticipantTile from "./ParticipantTile";
import { useGestoDeMiniatura } from "./BarraMiniaturaLlamada";

// LA MINI DE LA LLAMADA, COMO ZOOM (Alvaro, 01/12/2026). Solo quien habla, en
// grande y con su nombre (o la pantalla que alguien comparte). Sin fila de
// caras ni botones de más: a lo sumo el micrófono y colgar (van encima, desde
// CallControls). Tocarla abre la normal; arrastrarla la mueve y al soltarla se
// pega a la esquina más cercana.
//
// Reemplaza a la ventanita del 30/11/2026 (quien habla + fila de caras).
// Con un ruido corto o una pausa se conserva a quien ya estaba.

const ESPERA_VOZ_MS = 750;

export default function VideosEnMiniatura({ participantes, vozActiva, room, onExpandir, arrastrar, children }: {
  participantes: LKParticipant[];
  vozActiva: string | null;
  room: Room | null;
  /** Abre la normal (tocar la mini). */
  onExpandir: () => void;
  /** Mover la ventana de la app (solo en la app de escritorio). */
  arrastrar?: (fase: "inicio" | "mover" | "fin") => void;
  /** Lo que va encima del video (micrófono y colgar). */
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  const gesto = useGestoDeMiniatura(onExpandir, arrastrar);
  const camaras = participantes.filter((p) => !p.isScreenSharing);
  const remotos = camaras.filter((p) => !p.isLocal);
  const yo = camaras.find((p) => p.isLocal);
  const pantalla = participantes.find((p) => !p.isLocal && p.isScreenSharing);
  const candidato = remotos.length > 1 && remotos.some((p) => p.identity === vozActiva) ? vozActiva : null;
  const [vozDestacada, setVozDestacada] = useState<string | null>(null);

  useEffect(() => {
    if (!candidato || candidato === vozDestacada) return;
    const espera = window.setTimeout(() => setVozDestacada(candidato), ESPERA_VOZ_MS);
    return () => window.clearTimeout(espera);
  }, [candidato, vozDestacada]);

  // Sola en la llamada: se ve a sí misma.
  const principal = pantalla ?? remotos.find((p) => p.identity === vozDestacada) ?? remotos[0] ?? yo;

  return (
    <div
      {...gesto}
      className="relative h-full min-h-0 cursor-pointer touch-none select-none overflow-hidden active:cursor-grabbing"
      title={t("messenger.miniatura.tocarParaAbrir")}
      data-testid="video-miniatura-llamada"
    >
      {principal && (
        <div key={principal.sid} className="h-full" data-testid="video-miniatura-principal">
          <ParticipantTile compact large participant={principal} room={room} className="h-full" audioDeSala />
        </div>
      )}
      {children}
    </div>
  );
}
