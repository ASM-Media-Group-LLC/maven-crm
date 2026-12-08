import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** La última vez que cada persona estuvo en Cowork (ms), o null si nunca. Una consulta
 *  chica por persona (la lista del Dashboard son pocas): solo su último rato. */
export function useUltimaVezEnCowork(ids: string[]) {
  const clave = [...ids].sort().join(",");
  return useQuery<Record<string, number | null>>({
    enabled: ids.length > 0,
    queryKey: ["ultima-vez-cowork", clave],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const db = supabase as unknown as { from: (t: string) => any };
      const pares = await Promise.all(ids.map(async (id) => {
        const r = await db.from("cowork_tiempo_segmentos").select("started_at")
          .eq("user_id", id).not("estado", "in", "(sin_conexion,sin_conexion_larga)")
          .order("started_at", { ascending: false }).limit(1);
        if (r.error) throw new Error(r.error.message);
        const iso = (r.data?.[0] as { started_at?: string } | undefined)?.started_at;
        return [id, iso ? Date.parse(iso) : null] as const;
      }));
      return Object.fromEntries(pares);
    },
  });
}
