import type { ReactNode } from "react";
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
  return (
    <div className="flex flex-col gap-4">
      {llenos.map((g, gi) => (
        <div key={g.rotulo} className="flex flex-col gap-2">
          <p className="px-1 text-xs font-medium text-muted-foreground">{g.rotulo}</p>
          <FranjaNumeros dosLineas etiqueta={g.rotulo} casillas={g.filas.map((f, i) => aCasilla(f, gi * 100 + i))} />
        </div>
      ))}
    </div>
  );
}
