import { useState } from "react";
import { FileClock, Monitor, Video, X } from "lucide-react";
import { FotoConZoom } from "@/components/hr/FotoConZoom";
import { FalloArgos } from "@/components/hr/PiezasArgos";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/hooks/useLanguage";
import { horaUI } from "@/lib/formatoHora";

interface Captura {
  pantallaUrl: string | null;
  camaraUrl: string | null;
  pantallaAt?: string;
  camaraAt?: string;
}

/** En el teléfono la cámara no debe tapar el texto de la pantalla. Cada
 *  imagen lleva su propia hora, que puede diferir de la hora de la actividad. */
export function VisorCapturaMovil({ nombre, captura, actividad, actividadAt, cargando, error, cerrar, reintentar, expediente }: {
  nombre: string;
  captura?: Captura;
  actividad?: string | null;
  actividadAt?: string | null;
  cargando?: boolean;
  error?: boolean;
  cerrar: () => void;
  reintentar: () => void;
  expediente: () => void;
}) {
  const { t } = useLanguage();
  const [preferida, setPreferida] = useState<"pantalla" | "camara">("pantalla");
  const [fallida, setFallida] = useState<string | null>(null);
  const tipos = (["pantalla", "camara"] as const).filter((tipo) => captura?.[`${tipo}At`] || captura?.[`${tipo}Url`]);
  const tipo = tipos.includes(preferida) ? preferida : tipos[0];
  const src = tipo && captura?.[`${tipo}Url`];
  const fallo = () => (
    <FalloArgos texto={t("hr.pantallazos.error")} boton={t("hr.donde.reintentar")}
      onReintentar={() => { setFallida(null); reintentar(); }} />
  );

  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto) cerrar(); }}>
      <DialogContent sinCerrar aria-describedby={undefined}
        className="flex max-h-[92dvh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 py-1 pl-4 pr-1">
          <DialogTitle className="min-w-0 break-words text-base leading-tight">{nombre}</DialogTitle>
          <button type="button" aria-label={t("common.close")} onClick={cerrar} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain">
          {cargando ? <BarraCargando /> : error ? fallo() : !tipo ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("hr.donde.sinPantallazos")}</p>
          ) : (
            <>
              <div className="flex gap-2 p-2">
                {tipos.map((k) => {
                  const hora = captura?.[`${k}At`];
                  const Icono = k === "pantalla" ? Monitor : Video;
                  return (
                    <button key={k} type="button" aria-pressed={tipo === k} onClick={() => setPreferida(k)}
                      className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1.5 rounded-xl px-2 py-1 text-sm text-muted-foreground aria-pressed:bg-foreground/10 aria-pressed:font-medium aria-pressed:text-foreground">
                      <Icono className="h-4 w-4" />
                      {t(k === "pantalla" ? "hr.pantallazos.pantalla" : "hr.pantallazos.camara")}
                      {hora && <time dateTime={hora} className="whitespace-nowrap text-xs tabular-nums">{horaUI(hora)}</time>}
                    </button>
                  );
                })}
              </div>
              {!src || src === fallida ? fallo() : (
                <div onErrorCapture={() => setFallida(src)}
                  className="aspect-[4/3] max-h-[60dvh] min-h-44 w-full bg-black [&_a]:h-11 [&_a]:w-11 [&_button]:h-11 [&_button]:w-11">
                  <FotoConZoom key={tipo} src={src} alt={nombre} />
                </div>
              )}
              <div className="space-y-2 px-4 py-3">
                {src && src !== fallida && <p className="text-xs text-muted-foreground">{t("hr.exp.zoom.ayuda")}</p>}
                {actividad && <p className="text-sm [overflow-wrap:anywhere]">
                  {actividadAt && <time dateTime={actividadAt} className="tabular-nums text-muted-foreground">{horaUI(actividadAt)} · </time>}
                  {actividad}
                </p>}
              </div>
            </>
          )}
        </div>
        <div className="shrink-0 border-t border-border/60 p-2">
          <button type="button" onClick={expediente} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground/10 text-sm font-medium">
            <FileClock className="h-4 w-4" />{t("hr.pantallazos.verExpedienteBtn")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
