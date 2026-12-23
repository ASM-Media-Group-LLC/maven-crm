import { type ReactNode, createContext, useContext } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CasillaNumero } from "@/components/hr/PiezasPersona";
import { COLOR_BARRA } from "@/components/hr/PiezasShift";

// LAS PIEZAS DE TODO ARGOS (Alvaro, 29/11/2026: «todo tiene que estar como Shift, los
// tamaños, los lugares, todo… para que sienta que estás en la misma plataforma»). Lo
// mismo que ya usan Shift (CabezaShift, PiezasShift) y la ficha de la persona
// (PiezasPersona), puesto en piezas para las otras pestañas: el marco, la cabecera de
// cada bloque, la franja de números (con las mismas casillas y la misma escala que
// «Todos» de Shift), las fichas en una píldora, el aviso de fallo y el vacío.
// Solo presentación: ningún dato ni regla cambia.

/** EL MARCO de cada pestaña: la misma tarjeta de vidrio que Shift, con su aire. */
export function MarcoArgos({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`vidrio sube min-w-0 p-4 max-md:p-3 lg:p-5 ${className}`}>
      <div className="v-cont flex min-w-0 flex-col gap-4 max-md:gap-3">{children}</div>
    </section>
  );
}

/** La cabecera de un bloque, como la línea 1 de Shift: el ícono redondo, el título y,
 *  debajo, el gris; los controles a la derecha (en el teléfono, debajo). */
/** Dentro de una pestaña de Argos: la cabeza que repite el nombre de la pestaña se
 *  esconde (Alvaro, 01/12/2026: «pilas con los títulos dobles, no tienen sentido»). */
export const EnPestanaDeArgos = createContext(false);

export function CabezaBloque({ icono, titulo, sub, derecha, punto, repiteLaPestana }: {
  /** Repite el nombre de la pestaña: dentro de Argos solo quedan sus controles. */
  repiteLaPestana?: boolean;
  icono: ReactNode; titulo: ReactNode; sub?: ReactNode; derecha?: ReactNode;
  /** Un puntito vivo en la esquina del ícono (p. ej. «hay gente conectada»). */
  punto?: boolean;
}) {
  const enPestana = useContext(EnPestanaDeArgos);
  if (repiteLaPestana && enPestana) {
    // El título no se dibuja (lo dice la pestaña); el gris y los controles, sí.
    return (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1">
        <h2 className="sr-only">{titulo}</h2>
        {sub != null && <p className="min-w-0 flex-1 text-xs text-muted-foreground max-md:basis-[10rem]">{sub}</p>}
        {derecha != null && <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5 max-md:grow md:shrink-0 md:flex-nowrap">{derecha}</div>}
      </div>
    );
  }
  return (
    // Si los controles no caben al lado (teléfono), bajan a su renglón y lo ocupan entero;
    // si caben (un solo botón), se quedan a la derecha del título.
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1">
      <div className="flex min-w-0 flex-1 basis-[13rem] items-center gap-2.5">
        <span className="relative flex shrink-0 items-center justify-center text-muted-foreground [&>svg]:h-4 [&>svg]:w-4">
          {icono}
          {punto && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-success" aria-hidden />}
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold leading-tight tracking-tight max-md:break-words md:truncate">{titulo}</h2>
          {sub != null && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      {derecha != null && <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5 max-md:grow md:shrink-0 md:flex-nowrap">{derecha}</div>}
    </div>
  );
}

/** El botón redondo de solo ícono (actualizar, etc.), el mismo del calendario de Shift. */
export const BOTON_ICONO =
  "flex h-8 w-8 max-md:h-11 max-md:w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-40";

/** El campo de buscar (o el que abre la lista de gente): la píldora fina del buscador de Shift. */
export const CAMPO_PILDORA =
  "flex h-8 max-md:h-11 w-full items-center gap-2 rounded-full border border-border/50 bg-transparent pl-3 pr-8 text-left text-xs max-md:text-sm transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Los colores de la leyenda de Shift, para el puntito de cada estado. Cada cosa con su
 *  color y sin parecidos: trabajando verde, comida azul, baño morado, sin cámara o
 *  pantalla ámbar, sin internet gris rayado, aviso de Argos rojo. */
export const PUNTO_LEYENDA = {
  trabajo: "bg-success",
  comida: "bg-[hsl(var(--chart-1))]",
  bano: "bg-[hsl(var(--chart-5))]",
  sinCamara: "bg-warning",
  corte: COLOR_BARRA.corte,
  aviso: "bg-destructive",
  gris: "bg-muted-foreground/40",
} as const;

/** Una casilla de la franja de números. */
export interface Casilla {
  k: string;
  etq: string;
  valor: string;
  unidad?: string;
  /** La segunda línea, pequeña y gris, DEBAJO del valor. */
  sub?: ReactNode;
  /** Puntito de color al lado de la etiqueta (solo si hay algo que mirar). */
  punto?: string | null;
  /** Si se puede tocar (filtra la lista de abajo, como en Shift). */
  onClick?: () => void;
  /** Si abre SU pantalla (los números del inicio): la casilla es un enlace. */
  href?: string;
  elegida?: boolean;
  /** La explicación al pasar el mouse. */
  ayuda?: string;
}

// Columnas por cantidad de casillas: en el teléfono de a 2, 3 o 4 (sin desbordar en
// 375 px); desde sm, todas en una fila (8 se parten en dos filas de 4 hasta lg).
const REJILLA: Record<number, string> = {
  1: "grid-cols-1 [&>*:not(:first-child)]:border-l",
  2: "grid-cols-2 [&>*:not(:first-child)]:border-l",
  3: "grid-cols-3 [&>*:not(:first-child)]:border-l",
  4: "grid-cols-2 sm:grid-cols-4 max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(2n)]:border-l sm:[&>*:not(:first-child)]:border-l",
  5: "grid-cols-3 sm:grid-cols-5 max-sm:[&>*:nth-child(n+4)]:border-t max-sm:[&>*:not(:nth-child(3n+1))]:border-l sm:[&>*:not(:first-child)]:border-l",
  6: "grid-cols-3 sm:grid-cols-6 max-sm:[&>*:nth-child(n+4)]:border-t max-sm:[&>*:not(:nth-child(3n+1))]:border-l sm:[&>*:not(:first-child)]:border-l",
  7: "grid-cols-4 sm:grid-cols-7 max-sm:[&>*:nth-child(n+5)]:border-t max-sm:[&>*:not(:nth-child(4n+1))]:border-l sm:[&>*:not(:first-child)]:border-l",
  8: "grid-cols-4 lg:grid-cols-8 max-lg:[&>*:nth-child(n+5)]:border-t max-lg:[&>*:not(:nth-child(4n+1))]:border-l lg:[&>*:not(:first-child)]:border-l",
};

/** LA FRANJA DE NÚMEROS, la de «Todos» de Shift: casillas finas, la etiqueta pequeña,
 *  el valor grande y lo gris debajo; todas del mismo alto. Las que se tocan filtran (la
 *  elegida con la rayita de color, como en Shift). */
export function FranjaNumeros({ casillas, etiqueta, dosLineas }: { casillas: Casilla[]; etiqueta?: string; dosLineas?: boolean }) {
  const rejilla = REJILLA[Math.min(8, Math.max(1, casillas.length))];
  return (
    <div role="group" aria-label={etiqueta} data-con-tono
      className={`grid overflow-hidden rounded-card border border-border/80 dark:border-border/40 [&>*]:border-border/70 dark:[&>*]:border-border/40 ${rejilla}`}>
      {casillas.map((c) => {
        const clase = `relative flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition max-md:px-1 max-md:[&>span:last-child:empty]:hidden max-md:[&>span:first-child]:h-auto max-md:[&>span:first-child]:min-h-8 max-md:[&>span:first-child>span]:line-clamp-none max-md:[&>span:first-child>span]:whitespace-normal max-md:[&>span:first-child>span]:[overflow-wrap:anywhere] ${
          c.elegida ? "bg-foreground/[0.06] after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary" : c.onClick || c.href ? "hover:bg-foreground/[0.03]" : ""}`;
        const dentro = <CasillaNumero etq={c.etq} valor={c.valor} unidad={c.unidad} sub={c.sub} punto={c.punto} dosLineas={dosLineas} />;
        if (c.href) return <Link key={c.k} to={c.href} title={c.ayuda ?? c.etq} className={`${clase} outline-none focus-visible:bg-foreground/[0.05]`}>{dentro}</Link>;
        return c.onClick ? (
          <button key={c.k} type="button" onClick={c.onClick} aria-pressed={!!c.elegida} title={c.ayuda ?? c.etq} className={clase}>{dentro}</button>
        ) : (
          <div key={c.k} title={c.ayuda ?? c.etq} className={clase}>{dentro}</div>
        );
      })}
    </div>
  );
}

/** Una ficha de la píldora. */
export interface Ficha<K extends string> { k: K; etq: string; n?: number | null; punto?: string | null }

/** LAS FICHAS EN UNA SOLA PÍLDORA (la de los turnos de Shift): la elegida, clara y
 *  rellena. En el teléfono se deslizan de lado, sin mover la página. */
export function Pildora<K extends string>({ fichas, valor, onCambio, etiqueta }: {
  fichas: Array<Ficha<K>>; valor: K | null; onCambio: (k: K) => void; etiqueta?: string;
}) {
  return (
    <div className="-mx-1 max-w-full overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div role="group" aria-label={etiqueta} className="inline-flex h-8 max-md:h-auto items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30">
        {fichas.map((f) => (
          <button key={f.k} type="button" onClick={() => onCambio(f.k)} aria-pressed={valor === f.k}
            className={`inline-flex h-7 max-md:h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition ${
              valor === f.k ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
            {f.punto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${f.punto}`} aria-hidden />}
            {f.etq}
            {f.n != null && <span className="tabular-nums opacity-60">{f.n}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Un fallo es un fallo (nunca «no hay nada»): se dice y se ofrece reintentar. */
export function FalloArgos({ texto, boton, onReintentar }: { texto: string; boton: string; onReintentar: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-card border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1">{texto}</span>
      <Button variant="outline" size="sm" className="rounded-full" onClick={onReintentar}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{boton}</Button>
    </div>
  );
}

/** Nada que mostrar: el recuadro punteado de Shift. */
export function VacioArgos({ children, icono }: { children: ReactNode; icono?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-border/50 p-6 text-center text-sm text-muted-foreground [&>svg]:h-6 [&>svg]:w-6 [&>svg]:opacity-40">
      {icono}
      <p>{children}</p>
    </div>
  );
}

/** Mientras carga: la ruedita, con el mismo aire que Shift. */
export const CARGANDO = "flex items-center justify-center py-16 text-muted-foreground";

/** La paginación como píldoras finas. */
export function Paginas({ texto, puedeAtras, puedeAdelante, atras, adelante, etiquetaAtras, etiquetaAdelante, centro }: {
  texto: string; puedeAtras: boolean; puedeAdelante: boolean; atras: () => void; adelante: () => void;
  etiquetaAtras: string; etiquetaAdelante: string; centro?: ReactNode;
}) {
  const boton = "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs transition hover:bg-foreground/[0.06] disabled:opacity-40";
  return (
    <nav className="flex flex-wrap items-center justify-between gap-2 border-t border-border dark:border-border/30 px-4 py-2.5 text-[11px] text-muted-foreground">
      <span className="tabular-nums">{texto}</span>
      <span className="flex items-center gap-1">
        <button type="button" onClick={atras} disabled={!puedeAtras} className={boton} aria-label={etiquetaAtras}>‹ <span className="hidden sm:inline">{etiquetaAtras}</span></button>
        {centro}
        <button type="button" onClick={adelante} disabled={!puedeAdelante} className={boton} aria-label={etiquetaAdelante}><span className="hidden sm:inline">{etiquetaAdelante}</span> ›</button>
      </span>
    </nav>
  );
}
