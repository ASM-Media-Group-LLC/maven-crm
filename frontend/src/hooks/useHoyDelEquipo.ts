import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useDondeEsta } from "@/hooks/useDondeEsta";
import { useTurnoPersonas } from "@/hooks/useTurnoPersonas";
import { armarHoyDelEquipo, llegadasDeHoy, minutoBogota, type HoyDelEquipo } from "@/lib/llegadas";
import { useHorarioEmpresa, useTiposDeHorario } from "@/hooks/useTiposHorario";

// LOS CUATRO ATAJOS DEL INICIO (Alvaro, 18/11/2026): quién llegó tarde, quién
// llegó, quién va abajo en puntos y quién no está trabajando. Junta tres
// fuentes que ya existen:
//   · donde_esta_cada_uno → su horario de hoy y su estado ahora (como Presencia).
//   · cowork_tiempo_diario → a qué hora entró cada quien hoy (como el expediente).
//   · argos_dia_personas (useTurnoPersonas) → la nota del día (como el expediente).
// Un fallo se dice como fallo: nunca «nadie llegó tarde» porque algo no cargó.

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown[] | null; error: { message: string } | null }> };

export const hoyEnBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

/** Fotos de la gente (mismo caché que Presencia). Si fallan, quedan las iniciales. */
export function useFotosDe(ids: string[]) {
  const clave = [...ids].sort().join(",");
  return useQuery<Record<string, { foto: string | null; seed: string | null }>>({
    queryKey: ["presencia-fotos", clave],
    enabled: ids.length > 0,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      try {
        const { data } = await supabase.from("profiles").select("id, avatar_url, avatar_seed").in("id", ids);
        const m: Record<string, { foto: string | null; seed: string | null }> = {};
        for (const p of (data ?? []) as { id: string; avatar_url: string | null; avatar_seed: string | null }[]) {
          m[p.id] = { foto: p.avatar_url, seed: p.avatar_seed };
        }
        return m;
      } catch {
        return {};
      }
    },
  });
}

export function useHoyDelEquipo(habilitado: boolean) {
  const hoy = hoyEnBogota();
  const donde = useDondeEsta(habilitado);
  const llegadasQ = useQuery({
    enabled: habilitado,
    queryKey: ["llegadas-de-hoy", hoy],
    refetchInterval: 60_000,
    staleTime: 30_000,
    queryFn: async (): Promise<Map<string, string>> => {
      const db = supabase as unknown as RpcDb;
      const { data, error } = await db.rpc("cowork_tiempo_diario", { _desde: hoy, _hasta: hoy, _user_id: null, _limit: 1000, _offset: 0 });
      if (error) throw new Error(error.message);
      const m = new Map<string, string>();
      for (const f of (data ?? []) as Array<{ user_id: string; primer_ingreso: string | null }>) {
        if (!f.primer_ingreso) continue;
        const antes = m.get(f.user_id);
        if (!antes || Date.parse(f.primer_ingreso) < Date.parse(antes)) m.set(f.user_id, f.primer_ingreso);
      }
      return m;
    },
  });
  // Las marcas de entrada (20/11/2026): manda la marca del turno, no la primera
  // vez en Cowork del día (eso metía la cola del turno de anoche como «llegó a
  // las 12:00 a. m.»). Desde 30 min antes del día, por quien marca antes de medianoche.
  const marcasQ = useQuery({
    enabled: habilitado,
    queryKey: ["marcas-de-hoy", hoy],
    refetchInterval: 60_000,
    staleTime: 30_000,
    queryFn: async (): Promise<Array<{ user_id: string; inicio: string }>> => {
      const desde = new Date(Date.parse(`${hoy}T00:00:00-05:00`) - 30 * 60_000).toISOString();
      const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => { gte: (k: string, v: string) => Promise<{ data: Array<{ user_id: string; inicio: string }> | null; error: { message: string } | null }> } } })
        .from("turno_marcas").select("user_id, inicio").gte("inicio", desde);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const notasQ = useTurnoPersonas(hoy, 0, 24, habilitado);
  // Horarios confirmados (19/11/2026): sin confirmar, ni tarde ni falta.
  const confQ = useQuery({
    enabled: habilitado,
    queryKey: ["horarios-confirmados"],
    staleTime: 60_000,
    queryFn: async (): Promise<Set<string> | null> => {
      const { data, error } = await (supabase as unknown as { from: (t: string) => { select: (c: string) => Promise<{ data: Array<{ user_id: string }> | null; error: unknown }> } })
        .from("horario_confirmado").select("user_id");
      return error ? null : new Set((data ?? []).map((c) => c.user_id));
    },
  });

  // Tolerancia de la empresa y quién no es Fijo (28/11/2026). Mientras cargan (o si
  // fallan) se cuenta como antes: 5 min y todos Fijo.
  const empresa = useHorarioEmpresa();
  const tipos = useTiposDeHorario(useMemo(() => (donde.data ?? []).map((f) => f.user_id), [donde.data]));
  const flexibles = useMemo(() => {
    if (!tipos.data) return null;
    return new Set([...tipos.data.entries()].filter(([, x]) => x.tipo !== "fijo").map(([id]) => id));
  }, [tipos.data]);
  const tolerancia = empresa.data?.toleranciaMin;

  const datos: HoyDelEquipo | null = useMemo(() => {
    // Espera también los tipos de horario (29/11/2026): sin ellos, por un momento, quien
    // elige entre varios horarios salía «tarde» contra su horario fijo.
    if (!donde.data || !llegadasQ.data || !marcasQ.data || confQ.isLoading || tipos.isLoading) return null;
    const notas = new Map(notasQ.personas.map((p) => [p.userId, p.nota.valor]));
    const entradaDe = new Map(donde.data.map((f) => [f.user_id, f.entrada]));
    const llegadas = llegadasDeHoy(hoy, marcasQ.data, llegadasQ.data, (uid) => entradaDe.get(uid) ?? null);
    return armarHoyDelEquipo(donde.data, llegadas, notas, confQ.data ?? null, minutoBogota(new Date().toISOString()) ?? 0, { tolerancia, flexibles });
  }, [donde.data, llegadasQ.data, marcasQ.data, notasQ.personas, confQ.data, confQ.isLoading, hoy, tolerancia, flexibles, tipos.isLoading]);

  const fotos = useFotosDe((donde.data ?? []).map((f) => f.user_id)).data ?? {};

  return {
    datos,
    fotos,
    /** Quiénes tienen el horario confirmado (null = no se pudo leer). */
    confirmados: confQ.data ?? null,
    cargando: donde.isLoading || llegadasQ.isLoading || marcasQ.isLoading,
    cargandoNotas: notasQ.cargando,
    fallo: donde.isError || llegadasQ.isError || marcasQ.isError,
    falloNotas: !!notasQ.error,
    reintentar: () => { void donde.refetch(); void llegadasQ.refetch(); void marcasQ.refetch(); },
  };
}
