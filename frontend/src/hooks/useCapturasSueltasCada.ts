// Cada cuánto se toma el pantallazo fuera de Cowork: lo elige cada empresa
// (monitor_config.capturas_sueltas_min; Alvaro, 14/12/2026). Va en su propia
// consulta: si la columna todavía no existe, vale el valor por defecto y nada
// más de Argos se entera.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CADA_MIN_DEFECTO, cadaMinValido } from "@/lib/pantallazosSueltos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };
const CLAVE = ["capturas-sueltas-cada"];

export function useCapturasSueltasCada(habilitado = true) {
  return useQuery({
    queryKey: CLAVE,
    enabled: habilitado,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<number> => {
      const { data, error } = await sinTipar.from("monitor_config").select("capturas_sueltas_min").eq("id", 1).maybeSingle();
      if (error || !data) return CADA_MIN_DEFECTO;
      return cadaMinValido(data.capturas_sueltas_min);
    },
  });
}

export function useGuardarCapturasSueltasCada() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (cadaMin: number) => {
      const { error } = await sinTipar.from("monitor_config")
        .update({ capturas_sueltas_min: cadaMinValido(cadaMin), updated_at: new Date().toISOString() }).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: CLAVE }),
  });
}
