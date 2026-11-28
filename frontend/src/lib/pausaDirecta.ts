import { supabase } from "@/integrations/supabase/client";

// PAUSA DIRECTA (28/11/2026: «cuando le ponen pausa… no reacciona»). La tarjeta
// del turno le pedía la pausa a Cowork y, si Cowork no estaba abierto, esperaba
// a que se abriera: a los supervisores (trabajan desde el Hub, sin sala) nunca
// les llegaba. Ahora, sin Cowork abierto, va directo al servidor. Archivo aparte
// para no meter todo useCoworkSession en el menú, que se carga siempre.

/** Abre (kind) o cierra (null) la pausa en el servidor. */
export async function pausaEnElServidor(kind: "bano" | "break" | "almuerzo" | null): Promise<void> {
  const { data, error } = await supabase.functions.invoke("cowork-session", {
    body: kind ? { action: "startBreak", kind } : { action: "endBreak" },
  });
  if (error) throw new Error((data as { error?: string } | null)?.error ?? error.message);
  if ((data as { error?: string } | null)?.error) throw new Error((data as { error: string }).error);
}
