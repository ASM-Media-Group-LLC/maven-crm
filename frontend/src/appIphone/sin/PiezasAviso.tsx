import type { ReactNode } from "react";
import type { Notification } from "@/hooks/useNotifications";
import { useFormato } from "@/hooks/useFormato";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { cuandoAviso } from "@/lib/cuandoAviso";

// Las filas de la campana en el iPhone: iguales a las de la web, sin otras áreas.
export const esDeArgos = (_n: unknown) => false;
export const esDeRrhh = (_n: unknown) => false;
export function tonoModulo(_n: unknown): string { return "bg-[hsl(var(--chart-3)/0.14)] text-[hsl(var(--chart-3))]"; }

/** El círculo de 36 px con el ícono del módulo. */
export function IconoAviso({ tono, children, className }: { tono: string; children: ReactNode; className?: string }) {
  return (
    <span aria-hidden className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full [&>svg]:h-[18px] [&>svg]:w-[18px]", tono, className)}>
      {children}
    </span>
  );
}

/** El puntito de «sin leer», dentro de la fila y a la altura del ícono. Su color
 *  dice la prioridad (rojo alta, ámbar media, el primario el resto). */
export function PuntoSinLeer({ activo, prioridad }: { activo: boolean; prioridad?: string | null }) {
  const color = prioridad === "high" ? "bg-destructive" : prioridad === "medium" ? "bg-warning" : "bg-primary";
  return <span aria-hidden className={cn("mt-[15px] h-1.5 w-1.5 shrink-0 rounded-full", activo ? color : "bg-transparent")} />;
}

/** La fila común. */
export const FILA_AVISO =
  "group relative flex w-full cursor-pointer items-start gap-2.5 px-3 py-3 text-left outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.05]";

/** El título: una línea, más fuerte si no se ha leído. */
export const tituloAviso = (sinLeer: boolean) =>
  cn("truncate text-[13px] leading-5", sinLeer ? "font-semibold text-foreground" : "font-medium text-foreground/80");

/** El texto: dos líneas como mucho. */
export const TEXTO_AVISO = "mt-0.5 line-clamp-2 text-xs leading-[1.45] text-muted-foreground";

/** La línea gris de abajo: «hace 6 min · RR. HH.». */
export const META_AVISO = "mt-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground";

export const sinLeer = (n: Pick<Notification, "status" | "is_read">) => n.status === "new" || (!n.status && !n.is_read);

/** «hace 6 min» en el idioma de la app, con el reloj de la empresa. */
export function useCuando() {
  const { t } = useLanguage();
  const f = useFormato();
  return (fecha: string) => cuandoAviso(fecha, t, f.intl());
}
