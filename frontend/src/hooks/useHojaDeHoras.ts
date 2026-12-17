import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Periodo } from "@/lib/planilla";

// HOJA DE HORAS (Alvaro, 09/12/2026; copiada de Hubstaff, docs/horarios-y-horas.md §20).
// Todo pasa por funciones de la base (hoja_*), que vuelven a revisar quién puede.
// Las tablas están cerradas. Un fallo es un fallo: se dice, nunca «no hay horas».

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export type TiempoAMano = "no" | "pedir" | "libre";
export type EstadoAjuste = "pendiente" | "aprobado" | "negado";
export type EstadoHoja = "enviada" | "aprobada" | "negada";
export interface ConfigHoja { aprobacion: boolean; tiempo_a_mano: TiempoAMano; motivo_obligatorio: boolean }
export interface AjustesHoja extends ConfigHoja { motivos: string[]; puedo_ajustar: boolean; periodo: Periodo }
export interface AjusteDeTiempo {
  id: string; segundos: number; desde: string | null; hasta: string | null; es_pausa: boolean;
  motivo: string | null; nota: string | null; estado: EstadoAjuste;
  pedido_por: string; pedido_por_nombre: string | null; creado_at: string;
  decidido_at: string | null; decidido_nota: string | null; decidido_por_nombre: string | null;
}
export interface DiaDeHoja {
  dia: string; estado: "a_tiempo" | "tarde" | "falto" | "sin_horario" | null;
  horario_inicio: string | null; horario_fin: string | null; entrada: string | null; salida: string | null;
  trabajo_seg: number; pausa_seg: number; descuento_seg: number; tarde_min: number;
  guardado_seg: number; ajuste_seg: number; total_seg: number; bloqueado: boolean; ajustes: AjusteDeTiempo[];
  /** En qué va la planilla de ese día para esa persona. Solo le llega a quien gestiona. */
  planilla?: "aprobada" | "congelada" | "pagada" | null;
}
export interface HojaEnviada { desde: string; hasta: string; estado: EstadoHoja; enviada_at: string; decidida_at: string | null; nota: string | null; decidida_por_nombre: string | null }
export interface HojaDeHoras { gestiono: boolean; config: ConfigHoja; dias: DiaDeHoja[]; hojas: HojaEnviada[] }
export interface FilaBandeja {
  user_id: string; nombre: string; avatar_url: string | null; horas_seg: number; a_mano_seg: number; dias: number;
  tardes: number; faltas: number; pendientes: number; hoja: { estado: EstadoHoja; enviada_at: string; nota: string | null } | null;
}

const refrescar = (qc: QueryClient) => Promise.all([
  qc.invalidateQueries({ queryKey: ["hoja-ver"] }), qc.invalidateQueries({ queryKey: ["hoja-bandeja"] }),
  qc.invalidateQueries({ queryKey: ["hoja-ajustes"] }), qc.invalidateQueries({ queryKey: ["planilla-ver"] }),
  qc.invalidateQueries({ queryKey: ["planilla-mia"] }),
]);

export function useAjustesHoja() {
  return useQuery<AjustesHoja>({
    queryKey: ["hoja-ajustes"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("hoja_ajustes_empresa");
      if (error) throw new Error(error.message);
      const a = data as AjustesHoja;
      return { ...a, motivos: a.motivos ?? [] };
    },
  });
}

export function useHoja(uid: string | null | undefined, p: Periodo | null) {
  return useQuery<HojaDeHoras>({
    queryKey: ["hoja-ver", uid, p?.desde, p?.hasta],
    enabled: !!uid && !!p,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("hoja_ver", { _uid: uid, _desde: p!.desde, _hasta: p!.hasta });
      if (error) throw new Error(error.message);
      const h = data as HojaDeHoras;
      return { ...h, dias: (h.dias ?? []).map((d) => ({ ...d, ajustes: d.ajustes ?? [] })), hojas: h.hojas ?? [] };
    },
  });
}

export function useBandejaHojas(p: Periodo | null) {
  return useQuery<FilaBandeja[]>({
    queryKey: ["hoja-bandeja", p?.desde, p?.hasta],
    enabled: !!p,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("hojas_bandeja", { _desde: p!.desde, _hasta: p!.hasta });
      if (error) throw new Error(error.message);
      return (data as FilaBandeja[]) ?? [];
    },
  });
}

function accion<A>(fn: string, args: (a: A) => Record<string, unknown>) {
  return function useAccion() {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: async (a: A) => {
        const { error } = await db.rpc(fn, args(a));
        if (error) throw new Error(error.message);
      },
      onSuccess: () => refrescar(qc),
    });
  };
}

export const usePonerTiempo = accion<{ uid: string; dia: string; segundos: number; motivo: string; nota: string; desde?: string | null; hasta?: string | null }>(
  "hoja_ajuste_poner", (a) => ({ _uid: a.uid, _dia: a.dia, _segundos: a.segundos, _motivo: a.motivo || null, _nota: a.nota.trim() || null, _desde: a.desde ?? null, _hasta: a.hasta ?? null }));
export const useDecidirTiempo = accion<{ id: string; aprobar: boolean; nota?: string }>(
  "hoja_ajuste_decidir", (a) => ({ _id: a.id, _aprobar: a.aprobar, _nota: a.nota?.trim() || null }));
export const useQuitarTiempo = accion<{ id: string }>("hoja_ajuste_quitar", (a) => ({ _id: a.id }));
export const useEnviarHoja = accion<{ dia: string }>("hoja_enviar", (a) => ({ _dia: a.dia }));
export const useRetirarHoja = accion<{ dia: string }>("hoja_retirar", (a) => ({ _dia: a.dia }));
export const useDecidirHoja = accion<{ uid: string; dia: string; aprobar: boolean; nota?: string }>(
  "hoja_decidir", (a) => ({ _uid: a.uid, _dia: a.dia, _aprobar: a.aprobar, _nota: a.nota?.trim() || null }));
export const usePonerConfigHoja = accion<ConfigHoja & { motivos: string[] | null }>(
  "hoja_config_poner", (a) => ({ _aprobacion: a.aprobacion, _tiempo_a_mano: a.tiempo_a_mano, _motivo_obligatorio: a.motivo_obligatorio, _motivos: a.motivos }));
