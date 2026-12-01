import type { ReactNode } from "react";
import { minutosEnHorasEnTexto } from "@/lib/duracion";
import { ChevronRight, Eye } from "lucide-react";
import type { Notification } from "@/hooks/useNotifications";
import { useLanguage } from "@/hooks/useLanguage";
import { useCaso, useFotosCaso } from "@/hooks/useCasosArgos";
import { tonoAviso } from "@/lib/casosArgos";
import { FILA_AVISO, IconoAviso, META_AVISO, PuntoSinLeer, TEXTO_AVISO, sinLeer, tituloAviso, useCuando } from "./PiezasAviso";

// El aviso de la campana para la revisión de RR. HH. (Alvaro, 19/11/2026: «bien
// bonito, con buen diseño»). Desde el 29/11/2026 es la misma fila que los demás
// avisos (PiezasAviso): el ojo de Argos en un círculo del color de lo que pasó
// (rojo falta, verde limpio, ámbar justificado o pendiente), la foto del caso
// cuando la hay y el botón como texto con flecha. Las acciones de archivar/borrar
// llegan desde NotificationItem para que se comporte igual que las demás.

export function esAvisoDeCaso(n: Pick<Notification, "reference_type" | "type">): boolean {
  return n.reference_type === "argos_caso" || n.type.startsWith("argos_caso") || n.type === "argos_reporte_rrhh"
    || n.type.startsWith("argos_grave") || n.type === "argos_resumen_dia" || n.type === "argos_tendencia_semana";
}

const TONO = {
  info: { circulo: "bg-primary/[0.12] text-primary", boton: "text-primary" },
  atencion: { circulo: "bg-warning/[0.14] text-warning", boton: "text-warning" },
  cometio: { circulo: "bg-destructive/[0.12] text-destructive", boton: "text-destructive" },
  no_cometio: { circulo: "bg-success/[0.12] text-success", boton: "text-success" },
  justificado: { circulo: "bg-warning/[0.14] text-warning", boton: "text-warning" },
} as const;

export function AvisoCasoArgos({ n, onClick, acciones }: { n: Notification; onClick: () => void; acciones?: ReactNode }) {
  const { t } = useLanguage();
  const cuando = useCuando();
  const tono = tonoAviso(n.type);
  const colores = TONO[(tono ?? "info") as keyof typeof TONO] ?? TONO.info;
  // La foto solo en los avisos de UN caso (no en el reporte ni en el de pendientes).
  const esGrave = n.type.startsWith("argos_grave");
  const caso = useCaso(n.reference_id && n.type.startsWith("argos_caso") && !esGrave ? n.reference_id : null);
  const foto = caso.data?.foto_path ?? null;
  const fotos = useFotosCaso(foto ? [foto] : []);
  const url = foto ? fotos.data?.[foto] : undefined;
  const noLeido = sinLeer(n);
  const boton = n.type === "argos_grave" ? t("shared.notif.caso.verEnVivo")
    : n.type === "argos_grave_persona" ? t("shared.notif.caso.volver")
    : n.type === "argos_reporte_rrhh" || n.type === "argos_resumen_dia" || n.type === "argos_tendencia_semana" ? t("shared.notif.caso.verReporte")
    : n.type === "argos_casos_del_dia" || n.type === "argos_casos_atraso" ? t("shared.notif.caso.revisar")
      : t("shared.notif.caso.verCaso");

  return (
    <div
      className={FILA_AVISO}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
    >
      <PuntoSinLeer activo={noLeido} prioridad={n.priority} />
      <IconoAviso tono={colores.circulo}><Eye /></IconoAviso>
      <div className="min-w-0 flex-1">
        <p className={tituloAviso(noLeido)}>{n.title}</p>
        {n.message && <p className={TEXTO_AVISO}>{minutosEnHorasEnTexto(n.message)}</p>}
        <div className={META_AVISO}>
          <span className="whitespace-nowrap tabular-nums">{cuando(n.created_at)}</span>
          <span aria-hidden className="opacity-50">·</span>
          <span>Argos</span>
          <span className={`ml-auto inline-flex shrink-0 items-center gap-0.5 pl-2 font-semibold ${colores.boton}`}>{boton}<ChevronRight className="h-3 w-3" aria-hidden /></span>
        </div>
      </div>
      {url && <img src={url} alt="" loading="lazy" className="h-12 w-16 shrink-0 self-center rounded-lg border border-border/50 object-cover" />}
      {acciones && <div className="-mr-1 flex shrink-0 items-center gap-0.5 self-center">{acciones}</div>}
    </div>
  );
}
