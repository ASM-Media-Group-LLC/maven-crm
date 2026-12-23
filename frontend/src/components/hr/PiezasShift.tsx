import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";
import type { TipoFranja } from "@/lib/turnoTabla";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// PIEZAS DE LA TABLA DE SHIFT (Alvaro, 29/11/2026): la tarjeta de cada grupo de turno
// («necesita su propio espacio… que tome el valor»), el avance de cada fila sin caja
// (un anillo y «28 %» con «3 de 10 h» debajo) y la leyenda de los colores, que va
// justo encima de la primera barra. Solo dibujan lo que TurnoTabla ya calculó.

/** Una cifra del grupo: el valor, lo de al lado («121 de 179 h») y su explicación.
 *  Con `onClick`, la casilla se elige como las de arriba (29/11/2026). */
export interface CifraGrupo { etq: TranslationKey; valor: number | null; extra?: string | null; ayuda: string; alerta?: boolean; elegida?: boolean; onClick?: () => void }

/** LA CASILLA ELEGIDA, IGUAL EN TODAS (Alvaro, 29/11/2026: «no sirven todos igual»): los
 *  números de arriba y los de la calidad del turno se ven elegidos con la misma caja
 *  suave y la misma rayita abajo. */
export const CASILLA_ELEGIDA = "bg-foreground/[0.045] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary/80";
export const CASILLA_LIBRE = "hover:enabled:bg-foreground/[0.03]";

/**
 * UN GRUPO DE TURNO, CON SUS FILAS ADENTRO (Alvaro, 29/11/2026: «no combina con la parte
 * de arriba… falta algún toque»): un solo marco; arriba la franja del grupo (nombre,
 * horas y cuántos a la izquierda; las cifras a la derecha, con las mismas casillas que
 * los números de arriba), una línea fina, la leyenda (solo en el primero) y las filas.
 */
export function GrupoShift({ titulo, cifras, leyenda, children }: {
  /** Lo de las primeras columnas (p. ej. «Calidad del turno», pequeño y gris). */
  titulo: ReactNode;
  cifras: CifraGrupo[];
  leyenda?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  // El título ocupa lo que dejan las cifras: con 3, cuatro columnas (las cifras caen bajo
  // No vinieron · Avisos · Horas); con 4, tres.
  const span = cifras.length >= 4 ? "md:col-span-3" : "md:col-span-4";
  return (
    // SIN CAJAS DE MÁS (Alvaro, 29/11/2026): este renglón va en la misma rejilla de 7 que
    // los números de arriba, con la misma casilla; la gente, en su panel.
    <div>
      <div data-con-tono className="grid grid-cols-3 overflow-hidden rounded-2xl border border-border/80 dark:border-border/40 md:grid-cols-7 [&>*]:border-border/70 dark:[&>*]:border-border/40 max-md:[&>*:nth-child(n+2)]:border-t max-md:[&>*:nth-child(n+3)]:border-l md:[&>*:not(:first-child)]:border-l">
        {/* Como las etiquetas de los números: arriba, del mismo tamaño. */}
        <div className={`col-span-3 flex min-w-0 flex-col justify-start px-5 py-2.5 max-md:px-3 max-md:py-1.5 ${span}`}>{titulo}</div>
        {cifras.map((c) => (
          <Tooltip key={c.etq} delayDuration={150}>
            <TooltipTrigger asChild>
              <button type="button" onClick={c.onClick} aria-pressed={c.onClick ? !!c.elegida : undefined}
                className={`relative flex min-w-0 flex-col items-center justify-center gap-1 px-2 py-2.5 text-center outline-none transition focus-visible:bg-foreground/[0.04] max-md:px-1 max-md:py-2 ${c.elegida ? CASILLA_ELEGIDA : CASILLA_LIBRE}`}>
                <span className={`flex max-w-full items-center gap-1.5 text-[11px] font-medium max-md:gap-1 max-md:text-xs max-md:leading-tight md:truncate ${c.elegida ? "text-foreground/80" : "text-muted-foreground"}`}>
                  {c.alerta && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning" aria-hidden />}
                  <span className="min-w-0 max-md:[overflow-wrap:anywhere] md:truncate">
                    {c.etq === "hr.turno.g.pantalla"
                      ? <><span className="md:hidden">{t("hr.turno.g.corto.pantalla")}</span><span className="max-md:hidden">{t(c.etq)}</span></>
                      : t(c.etq)}
                  </span>
                </span>
                <span className="font-display text-lg font-semibold tabular-nums leading-none text-foreground">{c.valor != null ? `${c.valor}%` : "—"}</span>
                <span className="h-4 whitespace-nowrap text-[11px] leading-4 tabular-nums text-muted-foreground max-md:empty:hidden">{c.extra ?? ""}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-[16rem] text-xs leading-relaxed">{c.ayuda}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      {leyenda && <div className="md:pb-1">{leyenda}</div>}
      {/* LA GENTE, EN SU PANEL (le gusta así): otra superficie y una línea entre filas. */}
      <div className="overflow-hidden rounded-xl border border-border bg-muted/40 dark:border-border/30 dark:bg-black/20 md:mt-4">{children}</div>
    </div>
  );
}

/** EL MARCADOR CON LOS MISMOS COLORES DE LA BARRA (Alvaro, 29/11/2026): el verde de
 *  «Trabajando», el ámbar de «Sin cámara o pantalla» y el rojo de «Sin internet», con la
 *  misma intensidad: verde desde 90 %, ámbar 60–89, rojo menos de 60. */
// En el tema claro van con todo el color (sobre blanco se lavaban); en el oscuro, un poco
// menos de brillo (27/11/2026).
// Cada cosa con su color, sin parecidos (Alvaro, 29/11/2026): trabajando verde, sin
// cámara o pantalla ámbar, sin internet gris rayado (es falta de datos, no una alarma) y
// el aviso de Argos rojo, en rayita.
export const COLOR_BARRA = {
  trabajo: "bg-success dark:bg-success/55",
  sinCamara: "bg-warning dark:bg-warning/55",
  corte: "bg-[repeating-linear-gradient(135deg,hsl(var(--muted-foreground)/0.6)_0_3px,hsl(var(--muted-foreground)/0.25)_3px_6px)] dark:bg-[repeating-linear-gradient(135deg,hsl(var(--muted-foreground)/0.5)_0_3px,hsl(var(--muted-foreground)/0.18)_3px_6px)]",
  aviso: "bg-destructive",
  // FUERA DE CÁMARA CON SU COLOR (Alvaro, 07/12/2026: «lo que más importa»): antes
  // compartía el ámbar con «sin pantalla» y no se distinguía. Cian del tema (chart-3).
  fueraCamara: "bg-[hsl(var(--chart-3))] dark:bg-[hsl(var(--chart-3)/0.8)]",
} as const;

/** EL COLOR DE CADA PEDAZO DE LA BARRA (una sola tabla para Shift y la ficha). */
export const COLOR_FRANJA: Record<TipoFranja, string> = {
  trabajo: COLOR_BARRA.trabajo,
  comida: "bg-[hsl(var(--chart-1))] dark:bg-[hsl(var(--chart-1)/0.65)]",
  bano: "bg-[hsl(var(--chart-5))] dark:bg-[hsl(var(--chart-5)/0.65)]",
  pausa: "bg-muted-foreground/20",
  sin_camara: COLOR_BARRA.fueraCamara,
  sin_pantalla: COLOR_BARRA.sinCamara,
  corte: COLOR_BARRA.corte,
};

/** LA LEYENDA = LOS COLORES DE LA BARRA (Alvaro, 29/11/2026: «los colores tienen que
 *  coincidir»): cada color que sale en una barra está aquí con la MISMA clase, y nada
 *  más. Fuera de cámara tiene su color; sin pantalla, el ámbar. La rayita roja es solo el
 *  aviso de Argos. Lo prueba test/hr/coloresShift.test.ts. */
export const LEYENDA_FRANJA: Array<{ tipos: TipoFranja[] | null; color: string; etq: TranslationKey; raya?: boolean }> = [
  { tipos: ["trabajo"], color: COLOR_FRANJA.trabajo, etq: "hr.turno.franja.trabajo" },
  { tipos: ["comida"], color: COLOR_FRANJA.comida, etq: "hr.turno.franja.comida" },
  { tipos: ["bano"], color: COLOR_FRANJA.bano, etq: "hr.turno.franja.bano" },
  { tipos: ["pausa"], color: COLOR_FRANJA.pausa, etq: "hr.turno.franja.pausa" },
  { tipos: ["sin_camara"], color: COLOR_FRANJA.sin_camara, etq: "hr.turno.franja.fueraCamara" },
  { tipos: ["sin_pantalla"], color: COLOR_FRANJA.sin_pantalla, etq: "hr.turno.franja.sinPantalla" },
  { tipos: ["corte"], color: COLOR_FRANJA.corte, etq: "hr.turno.franja.corte" },
  { tipos: null, color: COLOR_BARRA.aviso, etq: "hr.turno.franja.aviso", raya: true },
];

/** CÓMO VA, UN SOLO NIVEL PARA LA BARRA Y LA PASTILLA (29/11/2026): al día = verde de
 *  «Trabajando», atrás = ámbar de «Sin cámara o pantalla», más de 1 h atrás = rojo. */
export type NivelAvance = "trabajo" | "sinCamara" | "aviso";
export const nivelDeFalta = (falta: number): NivelAvance => (falta > 60 ? "aviso" : falta > 5 ? "sinCamara" : "trabajo");
export const nivelDeParte = (p: number): NivelAvance => (p >= 0.9 ? "trabajo" : p >= 0.6 ? "sinCamara" : "aviso");
/** LAS PASTILLAS DEL MARCADOR: el mismo tono de la barra; en claro, fondo suave y letra
 *  del color (legible); en oscuro, el color de la barra con letra clara. «neutro» para lo
 *  que no es bueno ni malo (empieza más tarde, libre, conectado sin horario). */
export const PASTILLA = {
  trabajo: "bg-success/15 text-success dark:bg-success/55 dark:text-foreground",
  sinCamara: "bg-warning/15 text-warning dark:bg-warning/55 dark:text-foreground",
  // Rojo = el mismo del aviso de Argos.
  aviso: "bg-destructive/15 text-destructive dark:bg-destructive/55 dark:text-foreground",
  neutro: "bg-foreground/[0.07] text-foreground/75",
} as const;
export const colorDeParte = (p: number) =>
  p >= 0.9 ? PASTILLA.trabajo : p >= 0.6 ? PASTILLA.sinCamara : PASTILLA.aviso;
/** Barra y pastilla del mismo nivel, siempre del mismo color. */
export const BARRA_AVANCE: Record<NivelAvance, string> = { trabajo: COLOR_BARRA.trabajo, sinCamara: COLOR_BARRA.sinCamara, aviso: COLOR_BARRA.aviso };
export const PASTILLA_AVANCE: Record<NivelAvance, string> = { trabajo: PASTILLA.trabajo, sinCamara: PASTILLA.sinCamara, aviso: PASTILLA.aviso };

/** LO DE LA DERECHA DE CADA FILA, UN «MARCADOR» (Alvaro, 29/11/2026): siempre dos
 *  renglones y los mismos tamaños, sea cual sea el estado. Arriba una pastilla («28%»,
 *  «Empieza», «No vino»…), abajo lo pequeño y gris («3 de 10 h», «9:00 AM»). Ancho
 *  fijo donde cabe «10:00 AM»; nunca se corta. */
export function AvanceFila({ arriba, abajo, tono, ayuda }: { arriba: string; abajo?: string | null; tono: string;
  /** Qué mide (sale al pasar el mouse), p. ej. con «Pantalla 82%». */
  ayuda?: string }) {
  return (
    <span title={ayuda} className="flex w-[6.5rem] shrink-0 flex-col items-end gap-1 text-right tabular-nums leading-tight max-sm:w-[5.75rem]">
      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold max-sm:max-w-full max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere] ${tono}`}>{arriba}</span>
      <span className="h-4 whitespace-nowrap text-[11px] leading-4 text-muted-foreground max-sm:h-auto max-sm:max-w-full max-sm:whitespace-normal max-sm:[overflow-wrap:anywhere] max-sm:empty:hidden">{abajo ?? ""}</span>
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
          {/* La misma forma que en la barra: el pedazo, del alto de la pista; el aviso, la rayita de 4 px. */}
          <span className={x.raya ? `inline-block h-3 w-1 rounded-full ${x.color}` : `inline-block h-2 w-3.5 rounded-full ${x.color}`} aria-hidden />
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
            <button type="button" className="flex min-h-11 items-center gap-1 rounded-full px-2 py-1 text-xs text-muted-foreground hover:text-foreground">
              <Info className="h-3 w-3" />{t("hr.turno.queColores")}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto max-w-[18rem] rounded-2xl p-3 text-[11px] text-muted-foreground">{lista}</PopoverContent>
        </Popover>
      </div>
    </>
  );
}
