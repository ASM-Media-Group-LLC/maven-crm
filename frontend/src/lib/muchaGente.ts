// Rendimiento con mucha gente a la vez (03/12/2026, Alvaro: «que nada se trabe
// ni se ponga pesado con mucha gente a la vez»; ~100-150 personas conectadas).
// Piezas puras y chicas que comparten Cowork, el chat y los avisos.

/** Espera al azar entre `min` y `max` ms: así 150 pantallas no releen todas en
 *  el mismo milisegundo cuando cambia algo (la «estampida»). */
export function esperaAlAzar(min: number, max: number, azar: () => number = Math.random): number {
  const lo = Math.max(0, Math.min(min, max));
  const hi = Math.max(min, max);
  return Math.round(lo + (hi - lo) * azar());
}

/** Cowork: relectura de UNA tabla entre 0,4 y 2,5 s después del cambio. */
export const COWORK_RELECTURA_MIN_MS = 400;
export const COWORK_RELECTURA_MAX_MS = 2_500;

/** Tablas de Cowork que escucha el tablero, en un solo canal. */
export const TABLAS_COWORK = [
  "cowork_sessions",
  "cowork_rooms",
  "cowork_memberships",
  "cowork_room_assignments",
  "cowork_host_requests",
  "cowork_screenshare_requests",
  "cowork_meets",
  "cowork_meet_participants",
] as const;
export type TablaCowork = (typeof TABLAS_COWORK)[number];

/** Qué relee cada tabla. Los participantes de un meet vienen dentro del meet. */
export function tablaQueSeRelee(t: TablaCowork): TablaCowork {
  return t === "cowork_meet_participants" ? "cowork_meets" : t;
}

type ConId = { id: string };
type CambioFila<T> = { eventType: string; new?: Partial<T> | null; old?: Partial<T> | null };

/**
 * Aplica un cambio de realtime a una lista local sin volver a la base.
 * `queda` dice si la fila nueva sigue perteneciendo a la lista (p. ej. una
 * asignación desactivada sale). Devuelve la MISMA lista si nada cambió, así
 * React no vuelve a dibujar. `null` = no se pudo aplicar (fila incompleta):
 * quien llama relee la tabla.
 */
export function aplicarCambio<T extends ConId>(
  lista: T[],
  cambio: CambioFila<T>,
  queda: (fila: T) => boolean,
  orden?: (a: T, b: T) => number,
): T[] | null {
  if (cambio.eventType === "DELETE") {
    const id = cambio.old?.id;
    if (!id) return null;
    return lista.some((f) => f.id === id) ? lista.filter((f) => f.id !== id) : lista;
  }
  const nueva = cambio.new as T | null | undefined;
  if (!nueva || typeof nueva.id !== "string") return null;
  const sin = lista.filter((f) => f.id !== nueva.id);
  if (!queda(nueva)) return sin.length === lista.length ? lista : sin;
  const res = [...sin, nueva];
  return orden ? res.sort(orden) : res;
}

/** Más nuevo primero, por `created_at` (pedidos de mano y de pantalla). */
export function masNuevoPrimero(a: { created_at: string }, b: { created_at: string }): number {
  return b.created_at.localeCompare(a.created_at);
}

// ── Perfiles (nombre y cara) con memoria ─────────────────────────────────────
// Cowork releía los perfiles de TODOS los miembros en cada cambio. Un nombre o
// una foto casi nunca cambian: se guardan 10 minutos y solo se piden los que
// faltan o vencieron. Funciona igual que un staleTime largo de react-query,
// pero sin depender de que haya proveedor (el hook se usa en varias pantallas).

export type PerfilCorto = { nombre: string; src: string | null; seed: string | null };
export const PERFILES_VIGENCIA_MS = 10 * 60_000;

type Guardado = { perfil: PerfilCorto; hasta: number };
const memoria = new Map<string, Guardado>();

/** Ids que hay que pedir: los que no están o ya vencieron. */
export function perfilesQueFaltan(ids: string[], ahora = Date.now()): string[] {
  return [...new Set(ids)].filter((id) => {
    const g = memoria.get(id);
    return !g || g.hasta <= ahora;
  });
}

export function guardarPerfiles(perfiles: Record<string, PerfilCorto>, ahora = Date.now()): void {
  for (const [id, perfil] of Object.entries(perfiles)) memoria.set(id, { perfil, hasta: ahora + PERFILES_VIGENCIA_MS });
}

/** Lo que haya guardado para esos ids (vencido o no: mejor un nombre de hace
 *  10 minutos que un hueco mientras llega el nuevo). */
export function perfilesGuardados(ids: string[]): Record<string, PerfilCorto> {
  const out: Record<string, PerfilCorto> = {};
  for (const id of ids) {
    const g = memoria.get(id);
    if (g) out[id] = g.perfil;
  }
  return out;
}

/** Solo para pruebas. */
export function olvidarPerfiles(): void {
  memoria.clear();
}

// ── Pestaña oculta ────────────────────────────────────────────────────────────

export function pestanaOculta(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

// ── Vistos y reacciones de la conversación abierta ───────────────────────────
// Se repasaban cada 7 s mientras el chat estuviera abierto, aunque nadie
// escribiera en una hora. Ahora: cada 7 s solo con la conversación «tibia»
// (actividad en los últimos 2 minutos, la misma regla del guardián de useChat),
// y quieta cada 45 s. Con la pestaña oculta no se repasa (ya era así). Y el
// repaso pide solo los últimos 40 mensajes: los de arriba ya se leyeron al abrir.

/** Una conversación con actividad hace menos de esto está «tibia». */
export const CONVERSACION_TIBIA_MS = 120_000;
export const REPASO_CHAT_QUIETO_MS = 45_000;
export const REPASO_ULTIMOS_MENSAJES = 40;

/** ¿Toca repasar en este tic? (el intervalo corre al ritmo rápido). */
export function tocaRepasar(o: { ahora: number; ultimoRepaso: number; ultimaActividad: number; caido: boolean }): boolean {
  if (o.caido) return true;
  if (o.ahora - o.ultimaActividad <= CONVERSACION_TIBIA_MS) return true;
  return o.ahora - o.ultimoRepaso >= REPASO_CHAT_QUIETO_MS;
}

/** Los últimos `n` ids (los de abajo, los que se ven). */
export function ultimosIds(ids: string[], n = REPASO_ULTIMOS_MENSAJES): string[] {
  return ids.length <= n ? ids : ids.slice(ids.length - n);
}

/** Reemplaza lo de esos mensajes por lo recién leído; lo demás queda igual. */
export function mezclarPorMensajes<T extends { message_id: string }>(prev: T[], frescas: T[], ids: string[]): T[] {
  const set = new Set(ids);
  return [...prev.filter((r) => !set.has(r.message_id)), ...frescas];
}
