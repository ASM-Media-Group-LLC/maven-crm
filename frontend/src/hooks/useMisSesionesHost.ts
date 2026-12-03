import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCanalQueRevive } from "@/hooks/useCanalQueRevive";

// LAS SESIONES DE COWORK DONDE SOY ANFITRIÓN (03/12/2026, «que nada se trabe con
// mucha gente»). El globito del menú y el aviso de manos levantadas escuchaban
// TODA la tabla cowork_host_requests en cada pestaña de cada persona (también de
// quien no es anfitrión de nada) y releían sus sesiones cada 30 s. Ahora se leen
// una vez, compartidas, y se vuelven a leer cuando cambia una membresía MÍA
// (escucha filtrada a mi user_id) o cada 5 min por si acaso.

/** Filtro de realtime para escuchar solo los pedidos de estas sesiones. */
export function filtroDeSesiones(ids: string[]): string | null {
  if (!ids.length) return null;
  // postgres_changes acepta `in` hasta 100 valores; más es rarísimo para un anfitrión.
  return `session_id=in.(${[...ids].sort().slice(0, 100).join(",")})`;
}

/** Huella corta de la lista (para el nombre del canal). */
export function huellaDeSesiones(ids: string[]): string {
  let h = 0;
  for (const c of [...ids].sort().join(",")) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `${ids.length}-${(h >>> 0).toString(36)}`;
}

/** `escuchar`: solo UNO de los que la usan abre el canal de mis membresías
 *  (el aviso de manos, montado siempre); dos con el mismo topic se pisan. */
export function useMisSesionesHost(habilitado: boolean, escuchar = false) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id ?? null;
  const q = useQuery<string[]>({
    enabled: habilitado && !!uid,
    queryKey: ["cowork-mis-sesiones-host", uid],
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cowork_memberships")
        .select("session_id, cowork_sessions!inner(status)")
        .eq("user_id", uid!).eq("role", "host")
        .eq("cowork_sessions.status", "active");
      // Un fallo no es «no soy anfitrión»: react-query conserva lo último bueno.
      if (error) throw error;
      return (data ?? []).map((m: { session_id: string }) => m.session_id);
    },
  });

  // Me hacen (o dejo de ser) anfitrión: se relee al instante. Filtrado a MI fila.
  useCanalQueRevive({
    topic: escuchar && habilitado && uid ? `cowork-mis-membresias-${uid}` : null,
    armar: (canal) => canal.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "cowork_memberships", filter: `user_id=eq.${uid}` },
      () => { void qc.invalidateQueries({ queryKey: ["cowork-mis-sesiones-host", uid] }); },
    ),
    alRevivir: () => { void qc.invalidateQueries({ queryKey: ["cowork-mis-sesiones-host", uid] }); },
  });

  return q;
}
