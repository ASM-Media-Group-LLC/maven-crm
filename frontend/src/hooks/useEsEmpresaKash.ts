import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// «KASH (INTERNO)» SOLO EN KASH (Alvaro, 04/12/2026): lo interno de la agencia
// (contenido, ventas, chatters, creadoras) existe solo en la empresa 1, Kash,
// donde se prueba todo. Ninguna otra empresa debe verlo, ni su Admin (que por
// ser Admin «puede» todo). Mientras no se sepa, no se muestra.
export const TENANT_KASH = "30869615-f579-4981-8a1f-dbebc61eae2d";

const rpc = supabase as unknown as { rpc: (f: string) => Promise<{ data: unknown; error: { message: string } | null }> };

export function useEsEmpresaKash(): boolean {
  const q = useQuery({
    queryKey: ["current-tenant-id"],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await rpc.rpc("current_tenant_id");
      if (error) throw new Error(error.message);
      return typeof data === "string" ? data : null;
    },
  });
  return q.data === TENANT_KASH;
}
