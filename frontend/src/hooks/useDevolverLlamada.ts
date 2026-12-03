import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// DEVOLVER UNA LLAMADA PERDIDA (Alvaro, 02/12/2026): quien no puede llamar sí
// puede devolverle la llamada a quien lo llamó, dentro de 30 minutos. La base
// decide (puedo_devolver_llamada) y el candado de calls lo vuelve a revisar.
// Sin persona (grupo, o ya puede llamar) no se pregunta. Si la consulta falla,
// no se muestra el botón: el «no» por defecto es el de siempre (cerrado).

const cliente = supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> };

const CADA_MS = 60_000;

export function useDevolverLlamada(aQuien: string | null | undefined): boolean {
  const [puede, setPuede] = useState<{ a: string; si: boolean } | null>(null);
  useEffect(() => {
    if (!aQuien) return;
    let vivo = true;
    const leer = async () => {
      try {
        const { data, error } = await cliente.rpc("puedo_devolver_llamada", { _a: aQuien });
        if (vivo && !error) setPuede({ a: aQuien, si: data === true });
      } catch { /* sin respuesta: queda lo último que se supo */ }
    };
    void leer();
    const id = window.setInterval(() => { if (document.visibilityState !== "hidden") void leer(); }, CADA_MS);
    return () => { vivo = false; window.clearInterval(id); };
  }, [aQuien]);
  return !!aQuien && puede?.a === aQuien && puede.si;
}
