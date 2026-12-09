// PANTALLAZOS SUELTOS, COMO HUBSTAFF (Alvaro, 09/12/2026): las cuentas puras.
//
// Uno por cada bloque de 10 minutos del reloj (10:00–10:10, 10:10–10:20…), en un
// momento al azar dentro del bloque, para que nadie sepa cuándo cae. Nunca en los
// primeros ni en los últimos 30 segundos del bloque (así dos seguidos no quedan
// pegados).

export const BLOQUE_MS = 10 * 60_000;
const MARGEN_MS = 30_000;

/** Inicio del bloque de 10 minutos en el que cae `ms`. */
export const inicioDeBloque = (ms: number) => Math.floor(ms / BLOQUE_MS) * BLOQUE_MS;

/** El momento al azar del bloque que empieza en `inicio` (`azar` entre 0 y 1). */
export function momentoDelBloque(inicio: number, azar: number): number {
  const a = Math.min(Math.max(Number.isFinite(azar) ? azar : 0.5, 0), 1);
  return inicio + MARGEN_MS + Math.round(a * (BLOQUE_MS - 2 * MARGEN_MS));
}

/** El próximo pantallazo: el de este bloque si todavía no pasó y no se tomó;
 *  si no, el del bloque siguiente. */
export function proximoPantallazo(ahora: number, yaTomadoEnBloque: number | null, azar: () => number): number {
  const inicio = inicioDeBloque(ahora);
  if (yaTomadoEnBloque !== inicio) {
    const m = momentoDelBloque(inicio, azar());
    if (m > ahora) return m;
  }
  return momentoDelBloque(inicio + BLOQUE_MS, azar());
}

/** Medidas para juntar varias pantallas en una sola imagen, una al lado de otra,
 *  sin pasar de `maxAncho` (se achica todo por igual). */
export function medidasJuntas(tamanos: Array<{ w: number; h: number }>, maxAncho = 2400): { ancho: number; alto: number; escala: number } {
  const validos = tamanos.filter((t) => t.w > 0 && t.h > 0);
  const total = validos.reduce((s, t) => s + t.w, 0);
  const alto = validos.reduce((m, t) => Math.max(m, t.h), 0);
  if (!total || !alto) return { ancho: 0, alto: 0, escala: 0 };
  const escala = Math.min(1, maxAncho / total);
  return { ancho: Math.round(total * escala), alto: Math.round(alto * escala), escala };
}
