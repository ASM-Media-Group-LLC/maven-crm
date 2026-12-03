import { useState, useEffect, type ReactNode } from "react";
import { Link2, LayoutGrid, Shield, Check, PictureInPicture2, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import { esTelefono } from "@/lib/telefonoEnLlamada";

interface CallTopBarProps {
  roomName: string;
  participantCount: number;
  isEncrypted?: boolean;
  onOpenAdjustView: () => void;
  shareLink: string;
  hideShareLink?: boolean;
  compact?: boolean;
  /** Compacto porque es un TELÉFONO, no porque esté en una ventanita. El
   *  cronómetro vuelve solo en ese caso: en 340px no hay lugar, en un teléfono
   *  sí — y saber cuánto lleva la llamada es de lo más básico. */
  tactil?: boolean;
  /** Algo más al lado del nombre (Cowork pone acá el selector de sesión: sobre
   *  el video tapaba el nombre de la gente). */
  extra?: ReactNode;
  /** Botones extra a la derecha (antes de «Copiar enlace»). */
  acciones?: ReactNode;
  /** Una llamada del Messenger, no una sala ni un Meet (Alvaro, 18/11/2026:
   *  «está todo abultado arriba»): sin «EN VIVO» y con «Ajustar vista» solo
   *  como ícono. */
  esLlamada?: boolean;
  /** Lo que pasa AHORA en la llamada, a la derecha y sin tapar el video
   *  (Alvaro, 26/11/2026): la señal débil, «REC» y «Presentando». */
  estado?: ReactNode;
  /** La barra del teléfono (28/11/2026): una línea, el nombre se recorta, el
   *  reloj chico y sin caja, y sin «N participantes» (va en el botón «Más»).
   *  Por defecto se decide sola (lib/telefonoEnLlamada.ts). */
  telefono?: boolean;
  /** «Vista» arriba a la derecha, como Zoom (02/12/2026): del orador o de galería.
   *  Con esto reemplaza al botón «Ajustar vista» (que pasa al menú «Más»). */
  vista?: { actual: "orador" | "galeria"; elegir: (v: "orador" | "galeria") => void };
  /** «Mini» arriba a la derecha (solo en la ventana de la app, 02/12/2026). */
  onMini?: () => void;
}

export default function CallTopBar({
  roomName, participantCount, isEncrypted, onOpenAdjustView, shareLink, hideShareLink, compact, tactil, extra, acciones, esLlamada, estado, telefono, vista, onMini,
}: CallTopBarProps) {
  const { t } = useLanguage();
  const [elapsed, setElapsed] = useState(0);
  const [vistaAbierta, setVistaAbierta] = useState(false);

  useEffect(() => {
    const interval = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const copyLink = () => {
    navigator.clipboard.writeText(shareLink);
    toast.success(t("messenger.topbar.enlaceCopiado"));
  };

  if (telefono ?? esTelefono()) {
    return (
      <div data-barra-arriba-telefono className="shrink-0 flex min-h-12 items-center gap-2 bg-background px-3 pb-1.5 pt-[calc(0.375rem+env(safe-area-inset-top))]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {extra ?? <span className="truncate text-sm font-medium text-foreground">{roomName}</span>}
          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatTime(elapsed)}</span>
          {isEncrypted && <Shield className="h-3 w-3 shrink-0 text-success" />}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {estado}
          {acciones}
        </div>
      </div>
    );
  }

  // ARRIBA, COMO ZOOM (Alvaro, 02/12/2026): una barra fina con el nombre de la
  // reunión y el reloj a la izquierda, y a la derecha lo que pasa ahora (señal,
  // REC, «Presentando»), «Vista» y, en la app, «Mini». Cuántas personas hay va
  // en el botón «Participantes» de abajo. En la ventanita (compacto), lo de siempre.
  const chico = "flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-foreground hover:bg-muted transition-colors";
  return (
    // `barra-arrastrable`: en la app de computador mueve la ventana (sus botones no);
    // `barra-de-llamada`: deja lugar al semáforo de la Mac (index.css). 01/12/2026.
    <div className={cn("barra-arrastrable barra-de-llamada shrink-0 flex items-center justify-between gap-2 bg-background", compact ? "px-2 py-1" : "h-10 px-3")}>
      {/* `min-w-0`: el nombre se recorta y lo de la derecha sigue a la vista. */}
      <div className="flex min-w-0 items-center gap-2">
        {/* Con selector de salas (Cowork), el selector VA EN LUGAR del nombre. */}
        {extra ?? (
          <span className={cn("truncate font-medium text-foreground", compact ? "text-xs max-w-[120px]" : "text-sm")}>{roomName}</span>
        )}
        {(!compact || tactil) && (
          <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground" data-reloj-llamada>{formatTime(elapsed)}</span>
        )}
        {isEncrypted && (
          <div className="flex items-center gap-1 text-success">
            <Shield className="h-3 w-3" />
            <span className="text-[10px] font-medium">E2E</span>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {estado}
        {compact && (
          <span className="mr-1 whitespace-nowrap text-[10px] text-muted-foreground">
            {participantCount === 1 ? t("messenger.topbar.unParticipante") : t("messenger.metrics.nParticipantes", { n: participantCount })}
          </span>
        )}
        {acciones}
        {!hideShareLink && !compact && (
          <button type="button" onClick={copyLink} title={t("messenger.topbar.copiarEnlace")} aria-label={t("messenger.topbar.copiarEnlace")} className={chico}>
            <Link2 className="h-3.5 w-3.5" />
          </button>
        )}
        {!compact && (vista ? (
          <Popover open={vistaAbierta} onOpenChange={setVistaAbierta}>
            <PopoverTrigger asChild>
              <button type="button" data-boton-vista title={t("messenger.zoom.vista")} className={chico}>
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>{t("messenger.zoom.vista")}</span>
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </button>
            </PopoverTrigger>
            <PopoverContent side="bottom" align="end" className="z-[200] w-52 p-1 bg-background border-border" role="menu">
              {(["orador", "galeria"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="menuitemradio"
                  aria-checked={vista.actual === v}
                  onClick={() => { setVistaAbierta(false); vista.elegir(v); }}
                  className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-foreground hover:bg-muted"
                >
                  <Check className={cn("h-4 w-4 shrink-0", vista.actual === v ? "opacity-100" : "opacity-0")} />
                  {t(v === "orador" ? "messenger.zoom.vistaOrador" : "messenger.zoom.vistaGaleria")}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        ) : (
          <button type="button" onClick={onOpenAdjustView} title={t("messenger.call.ajustarVista")} aria-label={t("messenger.call.ajustarVista")} className={chico}>
            <LayoutGrid className="h-3.5 w-3.5" />
            {!esLlamada && <span className="hidden md:inline">{t("messenger.call.ajustarVista")}</span>}
          </button>
        ))}
        {onMini && !compact && (
          <button type="button" onClick={onMini} data-boton-mini title={t("messenger.zoom.mini")} aria-label={t("messenger.zoom.mini")} className={chico}>
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
