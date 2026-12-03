import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { esperaAlAzar, pestanaOculta } from "@/lib/muchaGente";

// MI ESTADO EN UNA SOLA PREGUNTA (03/12/2026, «que nada se trabe con mucha
// gente»). Cada pestaña preguntaba por su cuenta, cada 20–30 s y aunque
// estuviera escondida: alerta grave (mi_alerta_grave), fuera de Cowork
// (mi_fuera_de_cowork), mi turno (mi_turno) y si debe estar en Cowork
// (mi_cowork_estado). Ahora es UNA llamada (mi_estado, que llama a esas mismas
// cuatro en la base) compartida por react-query, con unos segundos al azar.
//
// Escondida la pestaña se pregunta cada 60 s y no menos: la voz de Argos y el
// cartel de alerta grave tienen que llegar igual (antes era cada 30 s).
//
// Cada parte llega `null` si esa función falló en la base: un fallo no es
// «no hay alerta», quien la usa se queda con lo último que supo.

export type FilasRpc = Record<string, unknown>[] | null;

export interface MiEstado {
  alerta_grave: FilasRpc;
  fuera_de_cowork: FilasRpc;
  turno: FilasRpc;
  cowork: FilasRpc;
}

export const MI_ESTADO_VISIBLE_MIN_MS = 20_000;
export const MI_ESTADO_VISIBLE_MAX_MS = 30_000;
/** Escondida: nunca más de 60 s (las alertas de Argos tienen que llegar). */
export const MI_ESTADO_OCULTA_MS = 60_000;

/** Cada cuánto preguntar ahora mismo. */
export function cadaCuantoMiEstado(oculta: boolean, azar: () => number = Math.random): number {
  return oculta ? MI_ESTADO_OCULTA_MS : esperaAlAzar(MI_ESTADO_VISIBLE_MIN_MS, MI_ESTADO_VISIBLE_MAX_MS, azar);
}

type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };
const db = supabase as unknown as { rpc: (f: string) => Promise<Respuesta> };

const filas = (r: Respuesta): FilasRpc =>
  r.error ? null : Array.isArray(r.data) ? (r.data as Record<string, unknown>[]) : r.data ? [r.data as Record<string, unknown>] : [];

/** Lo que devuelve mi_estado, normalizado. Una parte que no viene = null. */
export function leerMiEstado(data: unknown): MiEstado {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const parte = (v: unknown): FilasRpc => (Array.isArray(v) ? (v as Record<string, unknown>[]) : null);
  return {
    alerta_grave: parte(d.alerta_grave),
    fuera_de_cowork: parte(d.fuera_de_cowork),
    turno: parte(d.turno),
    cowork: parte(d.cowork),
  };
}

// Si la migración todavía no está aplicada, la función no existe (PGRST202):
// se pregunta como antes, a las cuatro por separado, y se vuelve a probar en 10 min.
let sinMiEstadoHasta = 0;
const noExiste = (e: Respuesta["error"]) => !!e && (e.code === "PGRST202" || e.code === "42883");

async function preguntar(): Promise<MiEstado> {
  if (Date.now() >= sinMiEstadoHasta) {
    const r = await db.rpc("mi_estado");
    if (!r.error) return leerMiEstado(r.data);
    if (!noExiste(r.error)) throw Object.assign(new Error(r.error.message ?? "mi_estado"), { code: r.error.code });
    sinMiEstadoHasta = Date.now() + 10 * 60_000;
  }
  const [a, f, t, c] = await Promise.all([
    db.rpc("mi_alerta_grave"),
    db.rpc("mi_fuera_de_cowork"),
    db.rpc("mi_turno"),
    db.rpc("mi_cowork_estado"),
  ]);
  return { alerta_grave: filas(a), fuera_de_cowork: filas(f), turno: filas(t), cowork: filas(c) };
}

export const CLAVE_MI_ESTADO = "mi-estado";

export function useMiEstado() {
  const { user } = useAuth();
  return useQuery<MiEstado>({
    enabled: !!user?.id,
    queryKey: [CLAVE_MI_ESTADO, user?.id ?? null],
    queryFn: preguntar,
    staleTime: 10_000,
    retry: 1,
    // Al volver a la pestaña pregunta de una (si pasaron más de 10 s).
    refetchOnWindowFocus: true,
    refetchIntervalInBackground: true,
    refetchInterval: () => cadaCuantoMiEstado(pestanaOculta()),
  });
}
