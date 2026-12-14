// PANTALLAZOS SUELTOS, COMO HUBSTAFF (Alvaro, 09/12/2026): las cuentas puras.
//
// Uno por cada bloque del reloj, en un momento al azar dentro del bloque, para
// que nadie sepa cuándo cae. CADA EMPRESA ELIGE el tamaño del bloque (Alvaro,
// 14/12/2026: «cada compañía debe de poderlo optar»): 1, 3, 5 o 10 minutos
// (monitor_config.capturas_sueltas_min). Nunca pegado a los bordes del bloque
// (así dos seguidos no quedan juntos).

/** Lo que una empresa puede elegir, en minutos. */
export const CADA_MIN_OPCIONES = [1, 3, 5, 10] as const;
export const CADA_MIN_DEFECTO = 10;
/** Lo guardado → una opción válida (cualquier otra cosa, el valor por defecto). */
export function cadaMinValido(v: unknown): number {
  const n = Number(v);
  return (CADA_MIN_OPCIONES as readonly number[]).includes(n) ? n : CADA_MIN_DEFECTO;
}
export const bloqueMs = (cadaMin: number) => cadaMinValido(cadaMin) * 60_000;
export const BLOQUE_MS = bloqueMs(CADA_MIN_DEFECTO);
/** Margen a cada borde: 30 s, o un sexto del bloque si el bloque es corto. */
const margenMs = (bloque: number) => Math.min(30_000, Math.round(bloque / 6));

/** Inicio del bloque en el que cae `ms`. */
export const inicioDeBloque = (ms: number, bloque = BLOQUE_MS) => Math.floor(ms / bloque) * bloque;

/** El momento al azar del bloque que empieza en `inicio` (`azar` entre 0 y 1). */
export function momentoDelBloque(inicio: number, azar: number, bloque = BLOQUE_MS): number {
  const a = Math.min(Math.max(Number.isFinite(azar) ? azar : 0.5, 0), 1);
  const m = margenMs(bloque);
  return inicio + m + Math.round(a * (bloque - 2 * m));
}

/** El próximo pantallazo: el de este bloque si todavía no pasó y no se tomó;
 *  si no, el del bloque siguiente. */
export function proximoPantallazo(ahora: number, yaTomadoEnBloque: number | null, azar: () => number, bloque = BLOQUE_MS): number {
  const inicio = inicioDeBloque(ahora, bloque);
  if (yaTomadoEnBloque !== inicio) {
    const m = momentoDelBloque(inicio, azar(), bloque);
    if (m > ahora) return m;
  }
  return momentoDelBloque(inicio + bloque, azar(), bloque);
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
