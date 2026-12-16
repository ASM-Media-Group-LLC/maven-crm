// QUIEN TIENE SALA EN COWORK, ESTÁ ADENTRO (16/12/2026).
//
// «Se desactiva la cámara de un momento a otro y me descuenta el tiempo»: en
// varias personas el reloj de Cowork corría (tenían sala asignada) pero la
// llamada nunca conectó o se soltó en silencio. No había error, ni cartel, ni
// reintento: 40 minutos trabajando anotados como «cámara apagada», hasta que la
// persona volvía a entrar a mano.
//
// Acá se decide, mirando cada pocos segundos, si toca volver a entrar solo y si
// ya hay que decirlo. Puro, para probarlo sin una llamada de verdad.
import type { ConexionSala } from "@/lib/coworkTiempoRegla";

export const MIRAR_ENTRADA_MS = 5_000;
/** Entrar tarda 2 o 3 segundos; con mala red, unos 15. */
export const SIN_ENTRAR_MS = 20_000;
/** Entre un intento y otro: lo que tarda en rendirse una conexión lenta. */
export const ENTRE_INTENTOS_MS = 45_000;

export interface EstadoDeEntrada {
  /** Desde cuándo tiene sala y no está adentro (null: está adentro o no toca). */
  desde: number | null;
  intentos: number;
  ultimoIntento: number;
}

export const ENTRADA_INICIAL: EstadoDeEntrada = { desde: null, intentos: 0, ultimoIntento: 0 };

/**
 * `conexion` es lo que informa la llamada: solo `null` significa «no está
 * adentro y nadie lo está arreglando». Una caída ya se reintenta sola y tiene
 * su cartel; «reemplazada» es que la persona está en otra pestaña o en la app, y
 * entrar desde acá se la quitaría.
 */
export function mirarEntrada(
  s: { debeEstar: boolean; conexion: ConexionSala | null },
  m: EstadoDeEntrada,
  ahora: number,
): { reintentar: boolean; sinEntrar: boolean; memoria: EstadoDeEntrada } {
  if (!s.debeEstar || s.conexion !== null) return { reintentar: false, sinEntrar: false, memoria: ENTRADA_INICIAL };
  const desde = m.desde ?? ahora;
  if (ahora - desde < SIN_ENTRAR_MS) return { reintentar: false, sinEntrar: false, memoria: { ...m, desde } };
  if (m.intentos > 0 && ahora - m.ultimoIntento < ENTRE_INTENTOS_MS) {
    return { reintentar: false, sinEntrar: true, memoria: { ...m, desde } };
  }
  return { reintentar: true, sinEntrar: true, memoria: { desde, intentos: m.intentos + 1, ultimoIntento: ahora } };
}
