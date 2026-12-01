import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ClipboardList } from "lucide-react";
import { CasillaNumero } from "@/components/hr/PiezasPersona";
import { FranjaNumeros, PUNTO_LEYENDA, type Casilla } from "@/components/hr/PiezasArgos";
import type { FilaNumero } from "@/components/ui/ListaDeNumeros";

// LOS NÚMEROS DEL INICIO COMO LA FRANJA DE SHIFT (Alvaro, 29/11/2026: «la estética de
// Cowork… meterla por todos lados»; Argos → Shift manda en los números). Las mismas
// filas de antes (los atajos de hoy, el Pulso y Cowork/Messenger), cada una con su
// pantalla, ahora como casillas finas: etiqueta pequeña, el valor grande y el detalle
// gris debajo. Un grupo por rótulo («Ahora mismo» abre el segundo). Solo presentación:
// ningún número ni enlace cambia.

/** El puntito solo si hay algo que mirar: ámbar = atención, rojo = aviso. */
const PUNTO: Partial<Record<NonNullable<FilaNumero["tono"]>, string>> = {
  warning: PUNTO_LEYENDA.sinCamara,
  danger: PUNTO_LEYENDA.aviso,
};

const esTexto = (x: ReactNode): x is string | number => typeof x === "string" || typeof x === "number";

function aCasilla(f: FilaNumero, i: number): Casilla {
  // Un detalle que no es texto (el «Reintentar» de un fallo) es un botón: la casilla
  // no puede ser enlace a la vez (un botón dentro de un enlace navegaba al reintentar).
  const detalleTexto = f.detalle == null || esTexto(f.detalle);
  return {
    k: `${i}-${f.etiqueta}`,
    etq: f.etiqueta,
    valor: esTexto(f.valor) ? String(f.valor) : "–",
    unidad: f.unidad,
    sub: f.detalle ?? null,
    punto: f.tono ? PUNTO[f.tono] ?? null : null,
    href: detalleTexto ? f.href : undefined,
    ayuda: typeof f.detalle === "string" ? `${f.etiqueta} · ${f.detalle}` : f.etiqueta,
  };
}

export function NumerosEnFranja({ titulo, filas }: { titulo: string; filas: FilaNumero[] }) {
  if (filas.length === 0) return null;
  // Se parten donde una fila dice que empieza otro grupo (separarCon).
  const grupos: Array<{ rotulo: string; filas: FilaNumero[] }> = [{ rotulo: titulo, filas: [] }];
  for (const f of filas) {
    grupos[grupos.length - 1].filas.push(f);
    if (f.separarCon) grupos.push({ rotulo: f.separarCon, filas: [] });
  }
  const llenos = grupos.filter((g) => g.filas.length > 0);
  // IGUAL QUE ARGOS (Alvaro, 30/11/2026: «Argos es el mero mero… se mira diferente,
  // como si fuera otra plataforma»): el primer grupo es la franja de números de
  // «Control del turno» (su título como el de Shift, con su ícono redondo); los demás,
  // como «Calidad del turno»: el nombre ADENTRO de la franja, a la izquierda, y las
  // cifras a la derecha, en la misma rejilla de 7. Un solo renglón por casilla.
  return (
    <div className="flex flex-col gap-3">
      {llenos.map((g, gi) => gi === 0 ? (
        <div key={g.rotulo} className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-2.5 px-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border/60 bg-foreground/[0.04] text-foreground/75">
              <ClipboardList className="h-4 w-4" />
            </span>
            <h2 className="truncate font-display text-base font-bold leading-tight tracking-tight">{g.rotulo}</h2>
          </div>
          <FranjaNumeros etiqueta={g.rotulo} casillas={g.filas.map((f, i) => aCasilla(f, i))} />
        </div>
      ) : (
        <FranjaConRotulo key={g.rotulo} rotulo={g.rotulo} casillas={g.filas.map((f, i) => aCasilla(f, gi * 100 + i))} />
      ))}
    </div>
  );
}

/** Como «Calidad del turno» de Shift (PiezasShift → GrupoShift): el nombre del grupo
 *  ocupa las primeras columnas y las cifras van a la derecha, en la rejilla de 7. */
function FranjaConRotulo({ rotulo, casillas }: { rotulo: string; casillas: Casilla[] }) {
  const span = casillas.length >= 4 ? "sm:col-span-3" : "sm:col-span-4";
  const movil = casillas.length === 4 ? "grid-cols-2 max-sm:[&>*:nth-child(n+2)]:border-t max-sm:[&>*:nth-child(odd):not(:first-child)]:border-l" : "grid-cols-3 max-sm:[&>*:nth-child(n+2)]:border-t max-sm:[&>*:nth-child(n+3)]:border-l";
  return (
    <div role="group" aria-label={rotulo}
      className={`grid overflow-hidden rounded-card border border-border/80 dark:border-border/40 sm:grid-cols-7 [&>*]:border-border/70 dark:[&>*]:border-border/40 sm:[&>*:not(:first-child)]:border-l ${movil}`}>
      <div className={`${casillas.length === 4 ? "col-span-2" : "col-span-3"} flex min-w-0 flex-col justify-start px-5 py-2.5 ${span}`}>
        <span className="text-[11px] font-medium text-muted-foreground">{rotulo}</span>
      </div>
      {casillas.map((c) => {
        const clase = "relative flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-center transition hover:bg-foreground/[0.03] outline-none focus-visible:bg-foreground/[0.05]";
        const dentro = <CasillaNumero etq={c.etq} valor={c.valor} unidad={c.unidad} sub={c.sub} punto={c.punto} />;
        return c.href
          ? <Link key={c.k} to={c.href} title={c.ayuda ?? c.etq} className={clase}>{dentro}</Link>
          : <div key={c.k} title={c.ayuda ?? c.etq} className={clase.replace(" hover:bg-foreground/[0.03]", "")}>{dentro}</div>;
      })}
    </div>
  );
}
