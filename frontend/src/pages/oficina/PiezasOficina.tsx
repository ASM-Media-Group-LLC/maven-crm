import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";

// LAS PIEZAS DE LA OFICINA (Alvaro, 29/11/2026: la cabecera de Cowork «es lo que
// manda para la plataforma en general… meterla por todos lados»). Lo mismo que ya
// usan Argos (HRMonitorIA) y el inicio (CentroDeOperaciones), puesto en una pieza
// para Documentos, Hojas, Presentaciones, Calendario, Drive, Espacio del NAS, Costos
// y Links de las modelos: una sola tarjeta arriba con el ícono redondo, el título
// grande y el gris debajo, las acciones en píldora y, tras la línea fina, lo que
// manda en la pantalla (pestañas, buscador, el mes). Solo presentación.

/** El cuadro del ícono: redondo y con el degradé de Cowork. */
export const ICONO_REDONDO = "h-12 w-12 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 [&_svg]:h-6 [&_svg]:w-6";

/** El botón principal de la cabecera (píldora clara, como «Crear sesión» de Cowork). */
export const BOTON_PRINCIPAL = "h-9 gap-1.5 rounded-full px-5 shadow-md";
/** El secundario: píldora con borde fino. */
export const BOTON_SECUNDARIO = "h-9 gap-1.5 rounded-full px-4";

/** LA CABECERA: una sola tarjeta con el degradé suave. `children` va tras la línea fina. */
export function CabezaOficina({ titulo, sub, icono, acciones, children, className = "" }: {
  titulo: ReactNode;
  sub?: ReactNode;
  icono: ReactNode;
  acciones?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`w-full rounded-panel border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-4 py-5 sm:px-5 md:px-8 md:py-6 ${className}`}>
      {/* El gris con tope de ancho: si no, una frase larga empuja los botones a otro renglón. */}
      <PageHeader title={titulo} subtitle={sub != null ? <span className="block max-w-xl">{sub}</span> : undefined}
        icon={icono} iconClassName={ICONO_REDONDO} actions={acciones} />
      {children != null && <div className="mt-5 border-t border-border/40 pt-4">{children}</div>}
    </section>
  );
}

/** Las pestañas de Radix (TabsList) con la misma píldora de Shift. */
export const LISTA_PILDORA =
  "h-8 w-auto justify-start gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30";
export const PESTANA_PILDORA =
  "h-7 shrink-0 rounded-full px-3 text-xs font-medium text-muted-foreground shadow-none data-[state=active]:bg-foreground/90 data-[state=active]:bg-none data-[state=active]:text-background data-[state=active]:shadow-sm data-[state=active]:ring-0 data-[state=inactive]:text-muted-foreground";

/** La tarjeta de cada bloque, como las de Cowork: borde fino, fondo de tarjeta. */
export const TARJETA = "rounded-card border border-border/70 bg-card/60 p-3 dark:border-border/40 sm:p-5";
