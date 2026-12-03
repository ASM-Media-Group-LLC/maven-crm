import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import type { FuncionesPosicion } from "@/lib/posiciones/permisos";
import { verComoActual } from "@/lib/verComoPersona";

export function useFuncionesPosicion() {
  const { user } = useAuth();
  // «Ver como esta persona» (solo el dueño): los permisos son los de esa persona.
  const vc = verComoActual();
  const uidEsperado = vc?.id ?? user?.id;
  return useQuery({
    queryKey: ["mis-funciones-posicion", user?.id, vc?.id ?? null],
    enabled: !!user?.id,
    staleTime: 30_000,
    refetchInterval: 30_000,
    queryFn: async (): Promise<FuncionesPosicion> => {
      const cliente = supabase as unknown as { rpc: (fn: string, a?: unknown) => Promise<{data: FuncionesPosicion | null; error: unknown}> };
      const { data, error } = vc ? await cliente.rpc("ver_como_funciones", { _persona: vc.id }) : await cliente.rpc("mis_funciones_posicion");
      if (error) throw error;
      if (!data || data.uid !== uidEsperado || typeof data.aplica !== "boolean" || typeof data.total !== "boolean" || typeof data.bloqueada !== "boolean" || !data.checks || typeof data.checks !== "object" || Array.isArray(data.checks) || Object.values(data.checks).some(v => typeof v !== "boolean")) {
        throw new Error("No se pudieron verificar los permisos de la posición");
      }
      if (data.denegadas !== undefined && (!Array.isArray(data.denegadas) || data.denegadas.some(k => typeof k !== "string"))) {
        throw new Error("No se pudieron verificar las restricciones de la persona");
      }
      if (data.interruptores !== undefined && (!data.interruptores || typeof data.interruptores !== "object" || Array.isArray(data.interruptores) || Object.values(data.interruptores).some(v => typeof v !== "boolean"))) {
        throw new Error("No se pudieron verificar los ajustes de la persona");
      }
      if (data.alcances !== undefined && (!data.alcances || typeof data.alcances !== "object" || Array.isArray(data.alcances) || Object.values(data.alcances).some(v => v !== null && !["all", "subordinates", "self", "none"].includes(v)))) {
        throw new Error("No se pudo verificar el alcance de los permisos");
      }
      return data;
    },
  });
}
