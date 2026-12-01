import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Room } from "livekit-client";
import type { LKParticipant } from "@/hooks/useLiveKit";
import { useLanguage } from "@/hooks/useLanguage";
import { escritorio } from "@/lib/escritorio";
import { cn } from "@/lib/utils";
import ParticipantTile from "./ParticipantTile";

// LA VENTANITA DE LA LLAMADA, COMO ZOOM (Alvaro, 30/11/2026: «cuando se
// minimiza se descuadra»): arriba, en grande, quien habla (o la pantalla que
// alguien comparte); abajo, una fila de caras con TODOS los que caben (tú
// primero, sin tapar a nadie) y «+N» que abre la vista completa. Al compartir
// tu pantalla la fila sigue: nunca se pierde a la gente.
//
// Todas las caras van en el MISMO contenedor y con la misma clave: cuando
// alguien pasa de la fila al primer plano, su video no se vuelve a montar (no
// parpadea ni gasta de más). Las caras que no se ven no se bajan (adaptiveStream).

const ESPERA_VOZ_MS = 750;
const ANCHO_CARA = 72;
const ESPACIO = 6;

export default function VideosEnMiniatura({ participantes, vozActiva, room, onVerTodos }: {
  participantes: LKParticipant[];
  vozActiva: string | null;
  room: Room | null;
  /** Abre la vista completa (el «Expandir» de la barra). */
  onVerTodos?: () => void;
}) {
  const { t } = useLanguage();
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(360);
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const camaras = participantes.filter((p) => !p.isScreenSharing);
  const remotos = camaras.filter((p) => !p.isLocal);
  const yo = camaras.find((p) => p.isLocal);
  const pantalla = participantes.find((p) => !p.isLocal && p.isScreenSharing);
  const candidato = remotos.length > 1 && remotos.some((p) => p.identity === vozActiva) ? vozActiva : null;
  const [vozDestacada, setVozDestacada] = useState<string | null>(null);

  useEffect(() => {
    // Con un ruido corto o una pausa, se conserva la cámara que ya estaba.
    if (!candidato || candidato === vozDestacada) return;
    const espera = window.setTimeout(() => setVozDestacada(candidato), ESPERA_VOZ_MS);
    return () => window.clearTimeout(espera);
  }, [candidato, vozDestacada]);

  const principal = pantalla ?? remotos.find((p) => p.identity === vozDestacada) ?? remotos[0];
  if (!principal) return null;
  // La fila: tú primero y después los demás (con una pantalla compartida,
  // también la cámara de quien presenta).
  const fila = [...(yo ? [yo] : []), ...remotos.filter((p) => pantalla || p.identity !== principal.identity)];
  const caben = Math.max(1, Math.floor((ancho + ESPACIO) / (ANCHO_CARA + ESPACIO)));
  const sobran = fila.length > caben ? fila.length - (caben - 1) : 0;
  const enFila = sobran ? fila.slice(0, caben - 1) : fila;
  const verTodos = onVerTodos ?? (() => { void escritorio()?.miniaturaLlamada?.("expandir").catch(() => {}); });

  return (
    <div ref={caja} className="flex h-full min-h-0 flex-wrap content-start gap-1.5 overflow-hidden" data-testid="video-miniatura-llamada">
      {[principal, ...enFila].map((persona) => (
        <div key={persona.sid}
          className={persona === principal ? "h-[calc(100%-3.875rem)] min-h-0 basis-full" : "h-14 w-[4.5rem] shrink-0"}
          data-testid={persona === principal ? "video-miniatura-principal" : undefined}
          role={persona === principal ? undefined : "listitem"}>
          <ParticipantTile compact large={persona === principal} participant={persona} room={room} className="h-full" audioDeSala />
        </div>
      ))}
      {sobran > 0 && (
        <button type="button" onClick={verTodos}
          className={cn("grid h-14 w-[4.5rem] shrink-0 place-items-center rounded-lg bg-muted text-xs font-semibold text-foreground hover:bg-muted/70")}
          aria-label={t("messenger.miniatura.verTodos", { n: sobran })} title={t("messenger.miniatura.verTodos", { n: sobran })}>
          +{sobran}
        </button>
      )}
    </div>
  );
}
