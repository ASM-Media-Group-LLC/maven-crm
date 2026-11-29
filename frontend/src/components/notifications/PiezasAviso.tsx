import type { ReactNode } from "react";
import type { Notification } from "@/hooks/useNotifications";
import { useFormato } from "@/hooks/useFormato";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { cuandoAviso } from "@/lib/cuandoAviso";

// LAS PIEZAS DE CADA AVISO DE LA CAMPANA (Alvaro, 29/11/2026: «la estética está
// mal… y que en el teléfono quede todo bien»). Fila plana con línea fina entre filas,
// como las listas de Cowork y Correo: el puntito de «sin leer» DENTRO de la fila
// (antes colgaba fuera del borde), el ícono del módulo en un círculo con su color, el
// título en una línea, el texto en dos y abajo, en gris, «hace 6 min · RR. HH.».
// Las usan NotificationItem y AvisoCasoArgos, para que todas las filas midan igual.

/** ¿Es un aviso de Argos? (módulo, tipo o referencia: algunos llegan con módulo «hr»). */
export const esDeArgos = (n: Pick<Notification, "module_origin" | "type" | "reference_type">) =>
  n.module_origin?.toLowerCase() === "argos" || n.type.startsWith("argos") || !!n.reference_type?.startsWith("argos");

/** ¿Es de RR. HH. (y no de Argos)? */
export const esDeRrhh = (n: Pick<Notification, "module_origin" | "type" | "reference_type">) => {
  const m = n.module_origin?.toLowerCase();
  return !esDeArgos(n) && (m === "hr" || m === "rrhh");
};

/** El color del círculo de cada módulo (tokens del tema: sirve en claro y oscuro). */
export function tonoModulo(n: Pick<Notification, "module_origin" | "type" | "reference_type">): string {
  if (esDeArgos(n)) return "bg-primary/[0.12] text-primary";
  const m = n.module_origin?.toLowerCase() ?? "";
  if (n.type === "chat_mention" || m === "messenger" || m.startsWith("comunicaci")) return "bg-[hsl(var(--chart-3)/0.14)] text-[hsl(var(--chart-3))]";
  if (m === "hr" || m === "rrhh") return "bg-[hsl(var(--chart-5)/0.14)] text-[hsl(var(--chart-5))]";
  if (m === "finanzas" || m === "closers") return "bg-success/[0.12] text-success";
  if (m === "tareas" || m === "tickets" || m === "eventos") return "bg-warning/[0.12] text-warning";
  if (m === "creadores" || m === "chatter-evaluator" || m === "leadgen") return "bg-[hsl(var(--chart-6)/0.14)] text-[hsl(var(--chart-6))]";
  return "bg-foreground/[0.06] text-foreground/70";
}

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
