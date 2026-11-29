import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import { arreglarAmPm, usaReloj24 } from "@/lib/formatoHora";
import type { TranslationKey } from "@/lib/i18n";

// LAS PIEZAS DE MEET (Alvaro, 29/11/2026: la portada de Cowork «es lo que manda
// para la plataforma en general… pura estética»). Meet es el hermano más cercano
// de Cowork, así que su portada se arma igual: UNA tarjeta arriba con el ícono
// redondo, el título grande y el gris debajo, las acciones en píldora y, tras la
// línea fina, la fila para entrar con código o enlace. Las reuniones son
// tarjetas como las de Cowork (.tarjeta-sesion). Solo presentación.

/** El cuadro del ícono: redondo y con el degradé de Cowork. */
export const ICONO_REDONDO = "h-12 w-12 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 [&_svg]:h-6 [&_svg]:w-6";
/** El botón principal (píldora, como «Crear sesión» de Cowork). */
export const BOTON_PRINCIPAL = "h-10 gap-1.5 rounded-full px-6 shadow-md";
/** El secundario: píldora con borde fino. */
export const BOTON_SECUNDARIO = "h-10 gap-1.5 rounded-full px-5";

/** LA CABECERA: una sola tarjeta con el degradé suave. `children` va tras la línea fina. */
export function CabezaMeet({ titulo, sub, icono, acciones, children }: {
  titulo: ReactNode;
  sub?: ReactNode;
  icono: ReactNode;
  acciones?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="w-full rounded-panel border border-primary/10 bg-gradient-to-br from-primary/10 via-accent/5 to-transparent px-4 py-5 sm:px-5 md:px-8 md:py-6">
      {/* El gris con tope de ancho: si no, una frase larga empuja los botones a otro renglón. */}
      <PageHeader title={titulo} subtitle={sub != null ? <span className="block max-w-xl">{sub}</span> : undefined}
        icon={icono} iconClassName={ICONO_REDONDO} actions={acciones} />
      {children != null && <div className="mt-5 border-t border-border/40 pt-4">{children}</div>}
    </section>
  );
}

/**
 * Cuándo se creó, en palabras: «hoy, 3:40 PM», «ayer, 9:05 AM» o «27 nov, 4:10 PM».
 * La hora respeta el reloj de la empresa (AM/PM o militar).
 */
export function cuandoSeCreo(
  iso: string | undefined,
  locale: string,
  t: (k: TranslationKey, v?: Record<string, string | number>) => string,
  ahora = new Date(),
): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const hora = arreglarAmPm(d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", hour12: !usaReloj24() }));
  const mismoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const ayer = new Date(ahora); ayer.setDate(ahora.getDate() - 1);
  if (mismoDia(d, ahora)) return t("meet.card.createdToday", { time: hora });
  if (mismoDia(d, ayer)) return t("meet.card.createdYesterday", { time: hora });
  const fecha = d.toLocaleDateString(locale, {
    day: "numeric", month: "short", ...(d.getFullYear() !== ahora.getFullYear() ? { year: "numeric" } : {}),
  }).replace(/\.$/, "");
  return t("meet.card.createdOn", { date: `${fecha}, ${hora}` });
}
