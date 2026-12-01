import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PUNTO_LEYENDA, type Casilla } from "@/components/hr/PiezasArgos";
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
  // PLANO Y ALINEADO (Alvaro, 01/12/2026: sin marcos se veía «feo», con huecos y
  // nombres cortados). Una sola rejilla para todos los grupos: las cifras en las
  // mismas columnas, alineadas a la izquierda, el nombre entero; cada grupo con su
  // rótulo chico arriba (el primero no: va justo debajo del título de la página).
  return (
    <div className="flex flex-col gap-7">
      {llenos.map((g, gi) => (
        <section key={g.rotulo} aria-label={g.rotulo} className="flex flex-col gap-3">
          {gi === 0 ? <h2 className="sr-only">{g.rotulo}</h2>
            : <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">{g.rotulo}</h3>}
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
            {g.filas.map((f, i) => <NumeroPlano key={`${gi}-${i}`} c={aCasilla(f, gi * 100 + i)} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Una cifra suelta: nombre chico (con su puntito si hay algo que mirar), el número
 *  grande y lo gris debajo, todo a la izquierda. Si abre su pantalla, es un enlace. */
function NumeroPlano({ c }: { c: Casilla }) {
  const dentro = (
    <>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {c.punto && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${c.punto}`} aria-hidden />}
        <span className="leading-tight">{c.etq}</span>
      </span>
      <span className="font-display text-2xl font-semibold tabular-nums leading-none tracking-tight">
        {c.valor}{c.unidad && <span className="ml-1 text-sm font-medium text-muted-foreground">{c.unidad}</span>}
      </span>
      {c.sub != null && c.sub !== "" && <span className="text-xs leading-snug text-muted-foreground">{c.sub}</span>}
    </>
  );
  const clase = "flex min-w-0 flex-col gap-1.5 rounded-control py-1 text-left";
  return c.href
    ? <Link to={c.href} title={c.ayuda ?? c.etq} className={`${clase} -mx-2 px-2 transition hover:bg-foreground/[0.04] outline-none focus-visible:bg-foreground/[0.05]`}>{dentro}</Link>
    : <div title={c.ayuda ?? c.etq} className={clase}>{dentro}</div>;
}
