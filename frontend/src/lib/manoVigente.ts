// UNA MANO LEVANTADA VENCE (Alvaro, 30/11/2026: «los numeritos rojos ni
// siquiera sirven»). El «4» de Cowork en el menú eran manos levantadas del 12/10
// al 18/11 que nadie marcó como atendidas: quedaban contando para siempre. Una
// mano es pedir ayuda AHORA; si nadie la atendió en el turno, ya no cuenta. No
// se borra nada: solo deja de mostrarse en el menú, el tablero y el aviso.

/** Cuánto vive una mano sin atender: un turno largo. */
export const MANO_VIGENTE_MS = 12 * 60 * 60 * 1000;

/** Desde cuándo cuenta una mano (ISO, para `.gte("created_at", …)`). */
export function manosDesde(ahora: number = Date.now()): string {
  return new Date(ahora - MANO_VIGENTE_MS).toISOString();
}
