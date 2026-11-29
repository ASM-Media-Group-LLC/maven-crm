import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TranslationKey } from "@/lib/i18n";

// PIEZAS DE LA FICHA DE LA PERSONA (Alvaro, 29/11/2026: «aplícame la estética en todas
// estas partes… no me vayas a quitar nada de información, pero el diseño sí»). El mismo
// idioma de Argos → Shift (CabezaShift, PiezasShift): una franja de números con casillas
// finas, pestañas en una sola píldora, paneles con líneas finas entre renglones y las
// pastillas con los mismos colores de la leyenda de la barra. Solo presentación.

type Tr = (k: TranslationKey, v?: Record<string, string | number>) => string;

/** NÚMEROS HUMANOS (Alvaro, 27/11/2026: «no me hables por 216 h 01»): menos de una
 *  hora en minutos («23 min»); desde una hora, horas redondas o con media («3 h»,
 *  «2½ h»). Nunca «2 h 49 min». */
export function humano(t: Tr, minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return t("hr.turno.min", { n: m });
  const medias = Math.round(m / 30);
  const h = Math.floor(medias / 2);
  return medias % 2 ? t("hr.persona.horasYMedia", { h }) : t("hr.turno.horasRedondas", { h });
}

/** ¿El sistema pidió menos movimiento? Entonces nada se anima. */
export function sinMovimiento(): boolean {
  try { return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

/** UN NÚMERO QUE SUBE AL ENTRAR (como las barras de Shift que se llenan): solo la
 *  primera vez que se dibuja; si los datos se refrescan en el fondo, el número cambia
 *  quieto. «9:23 AM» o «—» no se animan (no son cantidades). */
export function CuentaArriba({ valor }: { valor: string }) {
  const m = /^(\d+)(%|\s?h|\s?min)?$/.exec(valor);
  const [mostrado, setMostrado] = useState(() => (m && !sinMovimiento() ? `0${m[2] ?? ""}` : valor));
  const primera = useRef(true);
  useEffect(() => {
    if (!primera.current || !m || sinMovimiento()) { setMostrado(valor); primera.current = false; return; }
    primera.current = false;
    const fin = Number(m[1]);
    const resto = m[2] ?? "";
    const t0 = performance.now();
    let raf = 0;
    const paso = (ahora: number) => {
      const x = Math.min(1, (ahora - t0) / 700);
      const suave = 1 - Math.pow(1 - x, 3);
      setMostrado(`${Math.round(fin * suave)}${resto}`);
      if (x < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return <>{mostrado}</>;
}

/** La franja de números (la misma rejilla de 7 que Shift). En el teléfono la primera
 *  casilla (la nota) ocupa el renglón y las otras van de a tres. */
export const FRANJA_NUMEROS =
  "grid grid-cols-3 overflow-hidden rounded-2xl border border-border/80 dark:border-border/40 sm:grid-cols-7 [&>*]:border-border/70 dark:[&>*]:border-border/40 max-sm:[&>*:nth-child(n+2)]:border-t max-sm:[&>*:nth-child(3n+3)]:border-l max-sm:[&>*:nth-child(3n+4)]:border-l sm:[&>*:not(:first-child)]:border-l";

/** El contenido de una casilla: etiqueta pequeña (con puntito solo si hay problema),
 *  el valor y, debajo, su segunda línea. Todas reservan el mismo alto. */
export function CasillaNumero({ etq, valor, unidad, sub, punto, dosLineas }: { etq: string; valor: string; unidad?: string; sub?: ReactNode; punto?: string | null;
  /** El segundo renglón puede partirse en dos (mismo alto reservado en todas): nunca «…». */
  dosLineas?: boolean }) {
  return (
    <>
      {/* En el teléfono la etiqueta se parte en dos renglones (mismo alto en todas) en vez
          de cortarse a media palabra («Llama…», «Cortes d…», 29/11/2026). */}
      <span className="flex max-w-full items-center justify-center gap-1.5 text-[11px] font-medium text-muted-foreground max-sm:h-8 sm:truncate">
        {punto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${punto}`} aria-hidden />}
        <span className={`${dosLineas ? "leading-4" : "max-sm:leading-4"} max-sm:line-clamp-2 max-sm:break-words sm:truncate`}>{etq}</span>
      </span>
      <span className="flex items-baseline gap-1 whitespace-nowrap font-display tabular-nums leading-none">
        <span className="text-lg font-semibold text-foreground xl:text-xl"><CuentaArriba valor={valor} /></span>
        {unidad && <span className="text-xs font-normal text-muted-foreground">{unidad}</span>}
      </span>
      <span className={`${dosLineas ? "line-clamp-2 h-8 max-sm:line-clamp-3 max-sm:h-12" : "max-sm:line-clamp-2 max-sm:h-8 max-sm:break-words sm:h-4 sm:truncate sm:whitespace-nowrap"} max-w-full text-[11px] leading-4 tabular-nums text-muted-foreground`} title={typeof sub === "string" ? sub : undefined}>{sub ?? ""}</span>
    </>
  );
}

/** El panel de adentro (el de la gente en Shift): otra superficie, que cambia con el
 *  tema, y líneas finas entre renglones. */
export const PANEL = "overflow-hidden rounded-xl border border-border bg-muted/40 dark:border-border/30 dark:bg-black/20";
export const RENGLONES = "flex flex-col divide-y divide-border dark:divide-border/30";

/** LAS PESTAÑAS, UNA SOLA PÍLDORA (la de los turnos de Shift). En el teléfono se
 *  deslizan de lado, sin mover la página. */
export function PestanasPersona<K extends string>({ items, valor, onCambio }: { items: Array<[K, string]>; valor: K; onCambio: (k: K) => void }) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="tablist" className="inline-flex h-9 items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30">
        {items.map(([k, etq]) => (
          <button key={k} type="button" role="tab" aria-selected={valor === k} onClick={() => onCambio(k)}
            className={`h-8 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition sm:text-sm ${valor === k ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {etq}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Las pastillas con los colores de la leyenda de la barra: rojo = aviso de Argos,
 *  ámbar = sin cámara o pantalla / llegó tarde / salió antes, verde = trabajando. En
 *  claro, fondo suave y letra del color; en oscuro, el color con letra clara. */
export const TONO_CHIP = {
  neutro: "border border-border/70 bg-foreground/[0.04] text-foreground/90 dark:border-border/40",
  rojo: "border border-transparent bg-destructive/15 text-destructive dark:bg-destructive/45 dark:text-foreground",
  ambar: "border border-transparent bg-warning/15 text-warning dark:bg-warning/45 dark:text-foreground",
  verde: "border border-transparent bg-success/15 text-success dark:bg-success/45 dark:text-foreground",
} as const;

/** Un título de bloque, pequeño y gris (sin mayúsculas). */
export function TituloBloque({ icono, children, derecha }: { icono?: ReactNode; children: ReactNode; derecha?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3 px-1">
      <p className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
        {icono && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75 [&>svg]:h-3.5 [&>svg]:w-3.5">{icono}</span>}
        <span className="truncate">{children}</span>
      </p>
      {derecha}
    </div>
  );
}
