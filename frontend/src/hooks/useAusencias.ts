import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// AUSENCIAS (09/12/2026, planilla pieza 4): vacaciones, permisos, incapacidades.
// Todo pasa por funciones de la base (las tablas están cerradas a la app).

type RpcDb = { rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export type EstadoAusencia = "pendiente" | "aprobada" | "negada" | "cancelada";
export interface TipoAusencia { id: string; nombre: string; pagada: boolean; dias_ano: number | null; activo: boolean }
export interface AjustesAusencias { puedo_gestionar: boolean; tengo_equipo: boolean; tipos: TipoAusencia[] }
export interface Ausencia {
  id: string; user_id: string; nombre: string; avatar_url: string | null; tipo_id: string; tipo: string; pagada: boolean;
  desde: string; hasta: string; completo: boolean; horas_dia: number; dias: number; nota: string | null; estado: EstadoAusencia;
  creado_at: string; decidida_nota: string | null; decidida_por_nombre: string | null; es_mia: boolean; puedo_decidir: boolean;
}
export interface SaldoAusencia { tipo_id: string; nombre: string; pagada: boolean; dias_ano: number | null; usados: number; pendientes: number }

async function leer<R>(fn: string, args?: Record<string, unknown>): Promise<R> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as R;
}

export function useAjustesAusencias() {
  return useQuery<AjustesAusencias | null>({ queryKey: ["ausencias-ajustes"], staleTime: 60_000, queryFn: () => leer<AjustesAusencias | null>("ausencias_ajustes") });
}
export function useAusencias(desde: string, hasta: string) {
  return useQuery<Ausencia[]>({
    queryKey: ["ausencias-lista", desde, hasta], staleTime: 30_000,
    queryFn: async () => (await leer<Ausencia[] | null>("ausencias_lista", { _desde: desde, _hasta: hasta })) ?? [],
  });
}
export function useSaldoAusencias(uid: string | null, ano: number) {
  return useQuery<SaldoAusencia[]>({
    queryKey: ["ausencias-saldo", uid, ano], enabled: !!uid, staleTime: 30_000,
    queryFn: async () => (await leer<SaldoAusencia[] | null>("ausencias_saldo", { _uid: uid, _ano: ano })) ?? [],
  });
}

function mutacion<X>(fn: string, args: (x: X) => Record<string, unknown>) {
  return function useMutacion() {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: (x: X) => leer<unknown>(fn, args(x)),
      onSuccess: () => {
        for (const k of ["ausencias-ajustes", "ausencias-lista", "ausencias-saldo", "planilla-ver", "planilla-mia"]) void qc.invalidateQueries({ queryKey: [k] });
      },
    });
  };
}
export const usePedirAusencia = mutacion<{ uid: string | null; tipo: string; desde: string; hasta: string; completo: boolean; horas_dia: number; nota: string }>(
  "ausencia_pedir", (x) => ({ _uid: x.uid, _tipo: x.tipo, _desde: x.desde, _hasta: x.hasta, _completo: x.completo, _horas_dia: x.horas_dia, _nota: x.nota }));
export const useDecidirAusencia = mutacion<{ id: string; aprobar: boolean; nota?: string }>(
  "ausencia_decidir", (x) => ({ _id: x.id, _aprobar: x.aprobar, _nota: x.nota ?? null }));
export const useCancelarAusencia = mutacion<string>("ausencia_cancelar", (id) => ({ _id: id }));
export const usePonerTipoAusencia = mutacion<{ id: string | null; nombre: string; pagada: boolean; dias_ano: number | null; activo: boolean }>(
  "ausencia_tipo_poner", (x) => ({ _id: x.id, _nombre: x.nombre, _pagada: x.pagada, _dias_ano: x.dias_ano, _activo: x.activo }));
