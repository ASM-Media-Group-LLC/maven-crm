import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { CapturaDia } from "@/hooks/useExpedienteEmpleado";

// LAS FOTOS DE CÁMARA DE UN TURNO (08/12/2026): «Lo que pasó» necesita solo las fotos
// de cámara de ESE turno para la prueba de cada renglón. No espera al mes entero del
// expediente (que trae miles de fotos y a veces se demora o falla): pide las de esas
// horas, que son unas pocas cientas.
type Fila = { id: string; path: string; nas_path: string | null; en_nas: boolean | null; cara_visible: boolean | null; created_at: string };

export function useFotosDeCamaraDelTurno(userId: string | null | undefined, desde: number | null, hasta: number | null, activo: boolean) {
  return useQuery<CapturaDia[]>({
    enabled: activo && !!userId && desde != null && hasta != null,
    queryKey: ["fotos-camara-turno", userId, desde, hasta],
    staleTime: 60_000,
    queryFn: async () => {
      // La consulta rápida (revisa el permiso una vez, no foto por foto); viene de la más
      // nueva a la más vieja y aquí se usa en orden de hora.
      const db = supabase as unknown as { rpc: (f: string, a: unknown) => { limit: (n: number) => PromiseLike<{ data: unknown[] | null; error: unknown }> } };
      const { data, error } = await db.rpc("capturas_de_la_persona", {
        _user_id: userId, _desde: new Date(desde!).toISOString(), _hasta: new Date(hasta!).toISOString(), _tipo: "camara",
      }).limit(1000);
      if (error) throw error;
      return ((data ?? []) as Fila[]).slice().reverse().map((c) => ({
        id: c.id, tipo: "camara" as const, path: c.path, nasPath: c.nas_path, enNas: c.en_nas === true,
        fueraDeLugar: null, veredicto: null, caraVisible: c.cara_visible, perdonado: false, createdAt: c.created_at,
      }));
    },
  });
}
