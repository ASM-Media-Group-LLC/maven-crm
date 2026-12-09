import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { ConteoPestana } from "@/lib/correo/pestanas";

// LAS REGLAS DEL CORREO de cada persona (tabla mail_reglas), como los filtros de
// Gmail: «si el remitente / asunto / texto contiene X → va a esta pestaña y/o
// recibe esta etiqueta». Las aplica la base al llegar cada correo; acá solo se
// crean, cambian y borran, y se pide rehacer lo que ya llegó.

export interface ReglaDeCorreo {
  id: string;
  de: string;
  asunto: string;
  contiene: string;
  /** "principal" = siempre en Principal; "maven" = Avisos de Maven; otro = pestaña propia. */
  categoria: string | null;
  labelId: string | null;
  activa: boolean;
}

export type ReglaEditable = Omit<ReglaDeCorreo, "id">;

// `types.ts` es generado y todavía no conoce esta tabla ni sus funciones.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any; rpc: (f: string) => any };

const deFila = (f: Record<string, unknown>): ReglaDeCorreo => ({
  id: f.id as string,
  de: (f.de as string) ?? "",
  asunto: (f.asunto as string) ?? "",
  contiene: (f.contiene as string) ?? "",
  categoria: (f.categoria as string | null) ?? null,
  labelId: (f.label_id as string | null) ?? null,
  activa: f.activa !== false,
});

const aFila = (r: ReglaEditable) => ({
  de: r.de.trim(),
  asunto: r.asunto.trim(),
  contiene: r.contiene.trim(),
  categoria: r.categoria?.trim() || null,
  label_id: r.labelId,
  activa: r.activa,
});

/** ¿Falta la migración? Entonces no hay reglas ni pestañas, y el correo sigue igual. */
const faltaLaTabla = (mensaje: string | undefined) => /mail_reglas|mail_conteo_pestanas|schema cache|does not exist/i.test(mensaje ?? "");

export function useReglasCorreo() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["mail-reglas", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ReglaDeCorreo[]> => {
      const { data, error } = await sinTipar.from("mail_reglas")
        .select("id, de, asunto, contiene, categoria, label_id, activa")
        .order("created_at", { ascending: true });
      if (error) {
        if (faltaLaTabla(error.message)) return [];
        throw new Error(error.message);
      }
      return ((data ?? []) as Record<string, unknown>[]).map(deFila);
    },
  });
}

/** No leídos y total de cada pestaña de MIS Recibidos. null = todavía no hay pestañas en la base. */
export function useConteoPestanas(activo: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["mail-pestanas", user?.id],
    enabled: !!user && activo,
    staleTime: 30_000,
    queryFn: async (): Promise<ConteoPestana[] | null> => {
      const { data, error } = await sinTipar.rpc("mail_conteo_pestanas");
      if (error) {
        if (faltaLaTabla(error.message)) return null;
        throw new Error(error.message);
      }
      return ((data ?? []) as Record<string, unknown>[]).map((f) => ({
        categoria: f.categoria as string,
        noLeidos: Number(f.no_leidos ?? 0),
        total: Number(f.total ?? 0),
      }));
    },
  });
}

/** Crear, cambiar o borrar una regla. Con `aplicarALoQueYaLlego`, la base rehace
 *  las pestañas y etiquetas de los Recibidos de la persona con sus reglas de ahora. */
export function useGuardarRegla() {
  const qc = useQueryClient();
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ["mail-reglas"] });
    void qc.invalidateQueries({ queryKey: ["mail-pestanas"] });
    void qc.invalidateQueries({ queryKey: ["mail-messages"] });
    void qc.invalidateQueries({ queryKey: ["mail-message-labels"] });
  };
  const reordenar = async () => {
    const { error } = await sinTipar.rpc("mail_reordenar_mis_recibidos");
    if (error) throw new Error(error.message);
  };
  const guardar = useMutation({
    mutationFn: async (p: { id?: string; regla: ReglaEditable; aplicarALoQueYaLlego: boolean }) => {
      const q = p.id
        ? sinTipar.from("mail_reglas").update(aFila(p.regla)).eq("id", p.id)
        : sinTipar.from("mail_reglas").insert(aFila(p.regla));
      const { error } = await q;
      if (error) throw new Error(error.message);
      if (p.aplicarALoQueYaLlego) await reordenar();
    },
    onSuccess: refrescar,
  });
  const borrar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await sinTipar.from("mail_reglas").delete().eq("id", id);
      if (error) throw new Error(error.message);
      // Sin la regla, lo que ella había ordenado vuelve a donde le toca.
      await reordenar();
    },
    onSuccess: refrescar,
  });
  return { guardar, borrar };
}
