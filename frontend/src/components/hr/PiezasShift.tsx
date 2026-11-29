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
    <div className="overflow-hidden rounded-2xl border border-border/40 bg-foreground/[0.02]">
      <div className="flex flex-col border-b border-border/40 md:flex-row md:items-stretch md:justify-between">
        <div className="flex min-w-0 flex-col justify-center px-4 py-3">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-lg font-semibold leading-tight text-foreground">{nombre}</span>
            {horas && <span className="text-xs tabular-nums text-muted-foreground">{horas}</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">{resumen}</p>
        </div>
        {vistas.length > 0 && (
          <div className={`grid shrink-0 grid-cols-2 border-border/40 max-md:border-t ${COLS[Math.min(vistas.length, 4)]} [&>*]:border-border/40 max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(even)]:border-l sm:[&>*:not(:first-child)]:border-l md:[&>*:first-child]:border-l`}>
            {vistas.map((c) => (
              <Tooltip key={c.etq} delayDuration={150}>
                <TooltipTrigger asChild>
                  {/* La misma casilla que los números de arriba. */}
                  <div tabIndex={0} className="flex min-w-[7.5rem] cursor-help flex-col items-center justify-center gap-1 px-3 py-2.5 text-center outline-none focus-visible:bg-foreground/[0.04]">
                    <span className="flex max-w-full items-center gap-1.5 truncate text-[11px] font-medium text-muted-foreground">
                      {c.alerta && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
                      <span className="underline decoration-muted-foreground/40 decoration-dotted underline-offset-[3px]">{t(c.etq)}</span>
                    </span>
                    <span className="flex items-baseline gap-1 whitespace-nowrap font-display tabular-nums leading-none">
                      <span className="text-lg font-semibold text-foreground">{c.valor}%</span>
                      {c.extra && <span className="text-xs font-normal text-muted-foreground">{c.extra}</span>}
                    </span>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[16rem] text-xs leading-relaxed">{c.ayuda}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        )}
      </div>
      {leyenda}
      <div className="px-1 pb-1">{children}</div>
    </div>
  );
}

/** El anillo del avance (0–1). */
function Anillo({ parte, color }: { parte: number; color: string }) {
  const r = 8, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, parte));
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 -rotate-90" aria-hidden>
      <circle cx="10" cy="10" r={r} fill="none" strokeWidth="2.5" className="stroke-foreground/10" />
      {p > 0 && <circle cx="10" cy="10" r={r} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={`${p * c} ${c}`} className={`${color} stroke-current`} />}
    </svg>
  );
}

/** El color del anillo según cuánto de su turno trabajó. */
export const colorDeParte = (p: number) => (p >= 0.85 ? "text-success" : p >= 0.5 ? "text-warning" : "text-destructive");

/** LO DE LA DERECHA DE CADA FILA, sin caja: anillo + «28 %» y debajo «3 de 10 h»;
 *  o solo el texto (con su puntito) cuando no hay porcentaje. */
export function AvanceFila({ parte, arriba, abajo, punto }: { parte?: number | null; arriba: string; abajo?: string | null; punto?: string | null }) {
  return (
    <span className="flex min-w-0 items-center justify-end gap-2.5 tabular-nums">
      {parte != null
        ? <Anillo parte={parte} color={colorDeParte(parte)} />
        : punto ? <span className={`h-2 w-2 shrink-0 rounded-full ${punto}`} aria-hidden /> : null}
      <span className="min-w-0 text-right leading-tight">
        <span className={`block truncate text-sm ${parte != null ? "font-semibold text-foreground" : "font-medium text-foreground/85"}`}>{arriba}</span>
        {abajo && <span className="block truncate text-[11px] text-muted-foreground">{abajo}</span>}
      </span>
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
