import { Archive, Trash2 } from "lucide-react";
import { minutosEnHorasEnTexto } from "@/lib/duracion";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { Notification } from "@/hooks/useNotifications";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { EN_IPHONE } from "@/lib/enIphone";
import { getModuleIcon, getTypeIcon } from "@/lib/notificationHelpers";
import { AvisoCasoArgos, esAvisoDeCaso } from "./AvisoCasoArgos";
import { FILA_AVISO, IconoAviso, META_AVISO, PuntoSinLeer, TEXTO_AVISO, esDeArgos, sinLeer, tituloAviso, tonoModulo, useCuando } from "./PiezasAviso";

// El nombre del módulo de origen (`module_origin`, valor guardado en la base) en el
// idioma de la app (29/11/2026: antes en español salía el valor crudo, «hr»). Los que
// no están aquí (messenger, closers, argos…) son nombres propios: se muestran tal
// cual, con mayúscula inicial.
const MODULO: Record<string, TranslationKey> = EN_IPHONE ? { correo: "shared.notif.module.correo" } : {
  creadores: "shared.notif.module.creadores",
  "chatter-evaluator": "shared.notif.module.chatterEvaluator",
  finanzas: "shared.notif.module.finanzas",
  tareas: "shared.notif.module.tareas",
  eventos: "shared.notif.module.eventos",
  correo: "shared.notif.module.correo",
  "comunicación": "shared.notif.module.comunicacion",
  comunicacion: "shared.notif.module.comunicacion",
  hr: "shared.notif.module.hr",
  rrhh: "shared.notif.module.hr",
};

interface Props {
  notification: Notification;
  onClickNotification: (n: Notification) => void;
  onArchive?: (id: string) => void;
  onDelete?: (id: string) => void;
  showArchive?: boolean;
}

// Archivar / Borrar (28/11/2026): con mouse aparecen al pasar por encima; en
// táctil (sin hover) se ven siempre y miden 44 px para el dedo. Antes eran
// invisibles en el teléfono pero se podían tocar sin querer.
const ACCION_NOTIF =
  "h-7 w-7 rounded-full text-muted-foreground transition-opacity hover:bg-foreground/[0.07] hover:text-foreground [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:h-11 [@media(hover:none)]:w-11";

export default function NotificationItem({ notification: n, onClickNotification, onArchive, onDelete, showArchive }: Props) {
  const { t } = useLanguage();
  const cuando = useCuando();
  // La mención (@) tiene su ícono aunque venga del módulo messenger; Argos, su ojo
  // aunque venga con módulo «hr».
  const Icono = n.type === "chat_mention" ? getTypeIcon(n.type)
    : !EN_IPHONE && esDeArgos(n) ? getModuleIcon("argos")
      : n.module_origin ? getModuleIcon(n.module_origin) : getTypeIcon(n.type);
  const isUnread = sinLeer(n);
  const claveModulo = n.module_origin ? MODULO[n.module_origin.toLowerCase()] : undefined;
  // Con etiqueta del diccionario ya viene en sentence case («Chatter evaluator»):
  // `capitalize` la pasaría a «Chatter Evaluator». Solo el valor crudo de la base
  // (uno sin traducción como «closers») se sigue capitalizando.
  const nombreModulo = claveModulo ? t(claveModulo) : n.module_origin;

  const acciones = (
    <>
        {showArchive && onArchive && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={ACCION_NOTIF}
                aria-label={t("shared.notif.archive")}
                onClick={(e) => {
                  e.stopPropagation();
                  onArchive(n.id);
                }}
              >
                <Archive className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("shared.notif.archive")}</TooltipContent>
          </Tooltip>
        )}
        {onDelete && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={`${ACCION_NOTIF} text-destructive hover:text-destructive`}
                aria-label={t("common.delete")}
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(n.id);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t("common.delete")}</TooltipContent>
          </Tooltip>
        )}
          </>
  );

  // Revisión de RR. HH. (19/11/2026): con la foto del caso y su botón.
  if (esAvisoDeCaso(n)) {
    return <AvisoCasoArgos n={n} onClick={() => onClickNotification(n)} acciones={acciones} />;
  }

  return (
    <div
      className={FILA_AVISO}
      onClick={() => onClickNotification(n)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClickNotification(n); } }}
      role="button"
      tabIndex={0}
    >
      <PuntoSinLeer activo={isUnread} prioridad={n.priority} />
      <IconoAviso tono={tonoModulo(n)}><Icono /></IconoAviso>

      <div className="min-w-0 flex-1">
        <p className={tituloAviso(isUnread)}>{n.title}</p>
        {n.message && <p className={TEXTO_AVISO}>{minutosEnHorasEnTexto(n.message)}</p>}
        <div className={META_AVISO}>
          <span className="whitespace-nowrap tabular-nums">{cuando(n.created_at)}</span>
          {n.module_origin && (
            <>
              <span aria-hidden className="opacity-50">·</span>
              <span className={cn("truncate", claveModulo ? "" : "capitalize")}>{nombreModulo}</span>
            </>
          )}
        </div>
      </div>

      <div className="-mr-1 flex shrink-0 items-center gap-0.5 self-center">{acciones}</div>
    </div>
  );
}
