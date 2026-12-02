import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// EL CELULAR NO MARCA TURNO NI CUENTA HORAS (Alvaro, 02/12/2026: «no puede cobrar
// por ser conectado en el teléfono, es prohibido»). Aplica a la app de iPhone y a
// Maven en el navegador del celular. La base lo hace cumplir (turno_no_desde_celular
// con el User-Agent del pedido); esto solo esconde los botones para que nadie los
// toque y le salga un error. Es la MISMA regla del servidor.
export const UA_DE_CELULAR = /(iPhone|iPod|iPad|Android|Mobile|Windows Phone)/i;

export function esDispositivoCelular(ua: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return UA_DE_CELULAR.test(ua);
}

type RpcDb = { rpc: (f: string) => Promise<{ data: unknown; error: { message: string } | null }> };

/** true = en este dispositivo el turno no se marca (celular y su Posición/empresa no
 *  lo permiten). Mientras no se sabe, se toma como bloqueado (lo seguro). */
export function useTurnoBloqueadoEnCelular(): boolean {
  const celular = esDispositivoCelular();
  const q = useQuery({
    queryKey: ["mi-celular-cuenta-horas"],
    enabled: celular,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as RpcDb).rpc("mi_celular_cuenta_horas");
      if (error) throw new Error(error.message);
      return data === true;
    },
  });
  return celular && q.data !== true;
}
