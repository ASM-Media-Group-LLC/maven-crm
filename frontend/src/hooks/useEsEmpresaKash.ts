import { SUPABASE_URL } from "@/lib/conexionSupabase";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// «KASH (INTERNO)» SOLO EN KASH (Alvaro, 04/12/2026): lo interno de la agencia
// (contenido, ventas, chatters, creadoras) existe solo en la empresa 1, Kash,
// donde se prueba todo. Ninguna otra empresa debe verlo, ni su Admin (que por
// ser Admin «puede» todo). Mientras no se sepa, no se muestra.
export const TENANT_KASH = "30869615-f579-4981-8a1f-dbebc61eae2d";

const rpc = supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown; error: { message: string } | null }> };

export function useMenuKash() {
  const q = useQuery({
    queryKey: ["current-tenant-id"],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await rpc.rpc("current_tenant_id");
      if (error) throw new Error(error.message);
      return typeof data === "string" ? data : null;
    },
  });
  return {
    esEmpresaKash: q.data === TENANT_KASH,
    // En la recuperación se repone únicamente el acceso a prácticas.
    // Nunca decidir por nombre de empresa, dominio del usuario o URL del navegador.
    kashRecuperada: esKashRecuperada(q.data, SUPABASE_URL),
  };
}

export function esKashRecuperada(empresa: string | undefined | null, proyecto: string | undefined) {
  return empresa === "a33442d8-d927-4274-82b0-cd7707312c33" &&
    proyecto?.replace(/\/+$/, "") === "https://clfiofmiayxkekzagryc.supabase.co";
}
