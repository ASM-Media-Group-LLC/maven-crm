import type { ReactNode } from "react";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PANEL, RENGLONES } from "@/components/hr/PiezasPersona";

// LAS PIEZAS DE AJUSTES (Alvaro, 29/11/2026: la página de salas de Cowork «es lo que
// manda para la plataforma en general… pura estética… meterla por todos lados»). Lo
// mismo que ya usan Cowork y Argos, en piezas para Ajustes (Mi cuenta, Empresa,
// Posiciones, Notificaciones):
//   · la cabecera de Cowork (tarjeta con degradé, ícono redondo, título grande y gris
//     debajo, acciones en píldora y, tras una línea fina, las pestañas);
//   · cada sección como una tarjeta de Cowork (título claro, gris debajo, la línea fina
//     y las acciones abajo a la derecha);
//   · las listas largas en un panel de adentro con líneas finas (el de Shift);
//   · los mismos tamaños para campos, selectores y botones.
// Solo presentación: ningún dato, regla, permiso ni guardado cambia.

export { PANEL, RENGLONES };

/** El ícono de la cabecera: redondo y con degradé, como el de Cowork. Va en el
 *  `iconClassName` del PageHeader. */
export const ICONO_CABECERA = "h-12 w-12 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 [&_svg]:h-6 [&_svg]:w-6";

/** LA CABECERA DE COWORK: la tarjeta con degradé que envuelve al PageHeader de la
 *  página (`children`, con `iconClassName={ICONO_CABECERA}`). `abajo` va tras la línea
 *  fina (las pestañas). El PageHeader se escribe en la página: así el contrato de
 *  diseño lo ve. */
export function CabeceraAjustes({ children, abajo, className }: { children: ReactNode; abajo?: ReactNode; className?: string }) {
  return (
    <section className={cn("w-full rounded-card border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-5 py-5 md:px-8 md:py-6", className)}>
      {children}
      {abajo != null && <div className="mt-5 border-t border-border/40 pt-4">{abajo}</div>}
    </section>
  );
}

/** El ícono redondo de cada tarjeta (el mismo de las tarjetas de Argos → Ajustes). */
export function IconoRedondo({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75 [&>svg]:h-4 [&>svg]:w-4", className)}>
      {children}
    </span>
  );
}

/** UNA SECCIÓN DE AJUSTES como tarjeta de Cowork: ícono, título y gris arriba (lo de
 *  `derecha` a su lado: un interruptor, una pastilla de estado); el contenido con aire;
 *  y `pie` tras la línea fina, con las acciones abajo a la derecha. */
export function TarjetaAjuste({ icono, titulo, sub, derecha, pie, children, className, id }: {
  icono?: ReactNode; titulo: ReactNode; sub?: ReactNode; derecha?: ReactNode; pie?: ReactNode;
  children?: ReactNode; className?: string; id?: string;
}) {
  return (
    <section id={id} className={cn("tarjeta-ficha flex min-w-0 flex-col gap-4 p-5", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-[14rem] items-start gap-3">
          {icono != null && <IconoRedondo>{icono}</IconoRedondo>}
          <div className="min-w-0 pt-0.5">
            <h2 className="font-display text-[15px] font-semibold leading-tight text-foreground">{titulo}</h2>
            {sub != null && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
          </div>
        </div>
        {derecha != null && <div className="flex shrink-0 flex-wrap items-center gap-2">{derecha}</div>}
      </header>
      {children}
      {pie != null && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/40 pt-3">{pie}</div>
      )}
    </section>
  );
}

/** La lista larga dentro de la tarjeta: el panel de adentro con líneas finas. */
export function PanelLista({ children, className, as = "ul" }: { children: ReactNode; className?: string; as?: "ul" | "div" }) {
  const Etiqueta = as;
  return <Etiqueta className={cn(PANEL, RENGLONES, className)}>{children}</Etiqueta>;
}

/** El subtítulo de un tramo dentro de la tarjeta (en oración, gris). */
export function TituloTramo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="-mb-1 px-1">
      <h3 className="text-xs font-medium text-muted-foreground">{children}</h3>
      {sub != null && <p className="mt-0.5 text-xs text-muted-foreground/80">{sub}</p>}
    </div>
  );
}

/** Mientras carga: la ruedita con aire. */
export function CargandoAjuste() {
  return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
}

/** Un fallo es un fallo (nunca «no hay nada»): se dice y se ofrece reintentar. */
export function FalloAjuste({ texto, boton, onReintentar }: { texto: ReactNode; boton: ReactNode; onReintentar: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-panel border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1">{texto}</span>
      <Button variant="outline" size="sm" className="h-8 rounded-full" onClick={onReintentar}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{boton}</Button>
    </div>
  );
}

/** Los mismos tamaños en todo Ajustes (sin ancho: cada campo pone el suyo). */
const BASE_CAMPO =
  "h-9 rounded-control border border-input bg-background/60 text-sm text-foreground transition-colors placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-not-allowed disabled:opacity-60";
/** Un campo de texto. */
export const CAMPO_AJUSTE = `${BASE_CAMPO} px-3`;
/** Un número corto (minutos, GB) o una hora: centrado y con cifras parejas. */
export const CAMPO_NUMERO = `${BASE_CAMPO} px-2 text-center tabular-nums`;
/** El selector nativo, del mismo alto que los campos. */
export const SELECTOR_AJUSTE = `${BASE_CAMPO} max-w-full pl-3 pr-8`;
