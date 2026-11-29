import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// PIEZAS DE LA TABLA DE SHIFT (Alvaro, 29/11/2026): la tarjeta de cada grupo de turno
// («necesita su propio espacio… que tome el valor»), el avance de cada fila sin caja
// (un anillo y «28 %» con «3 de 10 h» debajo) y la leyenda de los colores, que va
// justo encima de la primera barra. Solo dibujan lo que TurnoTabla ya calculó.

const COLS = ["", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4"];

/** Una cifra del grupo: el valor, lo de al lado («121 de 179 h») y su explicación. */
export interface CifraGrupo { etq: TranslationKey; valor: number | null; extra?: string | null; ayuda: string; alerta?: boolean }

/**
 * UN GRUPO DE TURNO, CON SUS FILAS ADENTRO (Alvaro, 29/11/2026: «no combina con la parte
 * de arriba… falta algún toque»): un solo marco; arriba la franja del grupo (nombre,
 * horas y cuántos a la izquierda; las cifras a la derecha, con las mismas casillas que
 * los números de arriba), una línea fina, la leyenda (solo en el primero) y las filas.
 */
export function GrupoShift({ nombre, horas, resumen, cifras, leyenda, children }: {
  nombre: string;
  /** «8:00 AM – 4:00 PM» (o null). */
  horas: string | null;
  /** «22 en el turno · 5 activos ahora». */
  resumen: ReactNode;
  cifras: CifraGrupo[];
  leyenda?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const vistas = cifras.filter((c) => c.valor != null);
  return (
    // SIN CAJAS DE MÁS (Alvaro, 29/11/2026: «no tenés que hacer 12 sombreados»): la
    // franja del grupo y la leyenda van sobre la misma tarjeta que los números de arriba,
    // sin fondo propio; la gente, en su panel.
    <div>
      <div className="flex flex-col md:flex-row md:items-stretch md:justify-between">
        <div className="flex min-w-0 flex-col justify-center px-1 py-3">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-lg font-semibold leading-tight text-foreground">{nombre}</span>
            {horas && <span className="text-xs tabular-nums text-muted-foreground">{horas}</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">{resumen}</p>
        </div>
        {vistas.length > 0 && (
          <div className={`grid shrink-0 grid-cols-2 border-border/70 dark:border-border/40 max-md:border-t ${COLS[Math.min(vistas.length, 4)]} [&>*]:border-border/70 dark:[&>*]:border-border/40 max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(even)]:border-l sm:[&>*:not(:first-child)]:border-l md:[&>*:first-child]:border-l`}>
            {vistas.map((c) => (
              <Tooltip key={c.etq} delayDuration={150}>
                <TooltipTrigger asChild>
                  {/* La misma casilla que los números de arriba. */}
                  <div tabIndex={0} className="flex min-w-[7.5rem] cursor-help flex-col items-center justify-center gap-1.5 px-3 py-2.5 text-center outline-none focus-visible:bg-foreground/[0.04]">
                    <span className="flex max-w-full items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground">
                      {c.alerta && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
                      <span className="underline decoration-muted-foreground/40 decoration-dotted underline-offset-[3px]">{t(c.etq)}</span>
                    </span>
                    <span className="font-display text-lg font-semibold tabular-nums leading-none text-foreground">{c.valor}%</span>
                    {/* Lo de al lado, debajo (29/11/2026). */}
                    {c.extra && <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{c.extra}</span>}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[16rem] text-xs leading-relaxed">{c.ayuda}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
      {/* La leyenda cierra la parte de arriba con una línea fina; abajo, la gente. */}
      {/* Más aire (Alvaro, 29/11/2026): la leyenda, una línea fina y la gente. */}
      {leyenda && <div className="pb-1">{leyenda}</div>}
      {/* LA GENTE, EN SU PANEL (le gusta así): otra superficie y una línea entre filas. */}
      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-muted/40 dark:border-border/30 dark:bg-black/20">{children}</div>
    </div>
  );
}

/** EL MARCADOR CON LOS MISMOS COLORES DE LA BARRA (Alvaro, 29/11/2026): el verde de
 *  «Trabajando», el ámbar de «Sin cámara o pantalla» y el rojo de «Sin internet», con la
 *  misma intensidad: verde desde 90 %, ámbar 60–89, rojo menos de 60. */
// En el tema claro van con todo el color (sobre blanco se lavaban); en el oscuro, un poco
// menos de brillo (27/11/2026).
export const COLOR_BARRA = { trabajo: "bg-success dark:bg-success/55", sinCamara: "bg-warning dark:bg-warning/55", corte: "bg-destructive dark:bg-destructive/55" } as const;
/** La pastilla del marcador: el mismo tono de la barra; en claro, fondo suave y letra
 *  del color (legible); en oscuro, el color de la barra con letra clara. */
const PASTILLA = {
  trabajo: "bg-success/15 text-success dark:bg-success/55 dark:text-foreground",
  sinCamara: "bg-warning/15 text-warning dark:bg-warning/55 dark:text-foreground",
  corte: "bg-destructive/15 text-destructive dark:bg-destructive/55 dark:text-foreground",
} as const;
export const colorDeParte = (p: number) =>
  p >= 0.9 ? PASTILLA.trabajo : p >= 0.6 ? PASTILLA.sinCamara : PASTILLA.corte;

/** LO DE LA DERECHA DE CADA FILA, UN «MARCADOR» (Alvaro, 29/11/2026: sin anillos; «como
 *  si hubieras puesto una regla por debajo»): dos renglones, igual que el nombre y la
 *  barra. Arriba «28%» en una pastilla suave del color de cómo va; abajo «3 de 10 h».
 *  Ancho fijo, pegado a la flecha: todas las filas quedan en fila. */
export function AvanceFila({ parte, arriba, abajo, punto }: { parte?: number | null; arriba: string; abajo?: string | null; punto?: string | null }) {
  return (
    <span className="flex w-[6.5rem] min-w-0 flex-col items-end gap-1 text-right tabular-nums leading-tight">
      {parte != null ? (
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${colorDeParte(parte)}`}>{arriba}</span>
      ) : (
        <span className="flex max-w-full items-center gap-1.5 text-sm font-medium text-foreground/85">
          {punto && <span className={`h-2 w-2 shrink-0 rounded-full ${punto}`} aria-hidden />}
          <span className="truncate">{arriba}</span>
        </span>
      )}
      {abajo && <span className="max-w-full truncate text-[11px] text-muted-foreground">{abajo}</span>}
    </span>
  );
}

/** LA LEYENDA DE LOS COLORES: pastillas pequeñas en una línea (en el teléfono, en un
 *  botoncito «¿Qué son los colores?»). */
export function LeyendaColores({ items }: { items: Array<{ color: string; etq: string; raya?: boolean }> }) {
  const { t } = useLanguage();
  const lista = (
    <span className="flex flex-wrap items-center justify-end gap-x-3.5 gap-y-1.5 md:flex-nowrap">
      {items.map((x) => (
        <span key={x.etq} className="flex items-center gap-1.5 whitespace-nowrap">
          <span className={x.raya ? `inline-block h-2.5 w-0.5 rounded-full ${x.color}` : `inline-block h-1.5 w-3 rounded-full ${x.color}`} aria-hidden />
          {x.etq}
        </span>
      ))}
    </span>
  );
  return (
    <>
      <div className="hidden text-[11px] text-muted-foreground md:block">{lista}</div>
      <div className="flex justify-end md:hidden">
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground">
              <Info className="h-3 w-3" />{t("hr.turno.queColores")}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto max-w-[18rem] rounded-2xl p-3 text-[11px] text-muted-foreground">{lista}</PopoverContent>
        </Popover>
      </div>
    </>
  );
}
