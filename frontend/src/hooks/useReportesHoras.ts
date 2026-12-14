import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Frecuencia, Periodo } from "@/lib/planilla";
import type { DatosReporte, RangoNombre, TipoReporte } from "@/lib/reportesHoras";

// REPORTES DE HORAS (planilla, pieza 5). Todo pasa por funciones de la base
// (reporte_*), que vuelven a revisar quién puede ver a quién y quién ve montos.
// Un fallo es un fallo: se dice, nunca «no hay horas».

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export type FormatoEnvio = "csv" | "pdf";
export type CadaCuanto = "diario" | "semanal" | "mensual";
export interface ReporteProgramado {
  id: string; reporte: TipoReporte; nombre: string; correos: string[]; mensaje: string; formato: FormatoEnvio;
  rango: RangoNombre; frecuencia: CadaCuanto; dia_semana: number; dia_mes: number; hora: number;
  uids: string[] | null; activo: boolean; proxima_at: string; ultimo_at: string | null; ultimo_error: string | null; por: string | null;
}
export interface InicioReportes { puedo_enviar: boolean; frecuencia: Frecuencia; programados: ReporteProgramado[] }
export type ProgramadoNuevo = Omit<ReporteProgramado, "id" | "proxima_at" | "ultimo_at" | "ultimo_error" | "por"> & { id: string | null };

export function useInicioReportes() {
  return useQuery<InicioReportes>({
    queryKey: ["reportes-inicio"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("reportes_inicio");
      if (error) throw new Error(error.message);
      const i = data as InicioReportes;
      return { ...i, programados: i.programados ?? [] };
    },
  });
}

export function useReporteHoras(p: Periodo | null) {
  return useQuery<DatosReporte>({
    queryKey: ["reporte-horas", p?.desde, p?.hasta],
    enabled: !!p,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("reporte_horas", { _desde: p!.desde, _hasta: p!.hasta, _uids: null });
      if (error) throw new Error(error.message);
      const d = data as DatosReporte;
      return { ...d, personas: d.personas ?? [], dias: d.dias ?? [] };
    },
  });
}

export function useProgramarReporte() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: ProgramadoNuevo) => {
      const { error } = await db.rpc("reporte_programar", {
        _id: r.id, _reporte: r.reporte, _nombre: r.nombre, _correos: r.correos, _mensaje: r.mensaje, _formato: r.formato,
        _rango: r.rango, _frecuencia: r.frecuencia, _dia_semana: r.dia_semana, _dia_mes: r.dia_mes, _hora: r.hora,
        _uids: r.uids, _activo: r.activo,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reportes-inicio"] }),
  });
}

export function useQuitarProgramado() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("reporte_programado_quitar", { _id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reportes-inicio"] }),
  });
}

export interface EnvioAhora { reporte: TipoReporte; desde: string; hasta: string; uids: string[] | null; correos: string[]; mensaje: string; formato: FormatoEnvio }
export function useEnviarReporte() {
  return useMutation({
    mutationFn: async (e: EnvioAhora) => {
      const { data: sesion } = await supabase.auth.getSession();
      const token = sesion.session?.access_token;
      if (!token) throw new Error("Sin sesión");
      const { data, error } = await supabase.functions.invoke("reportes-enviar", { body: e, headers: { Authorization: `Bearer ${token}` } });
      const r = (data ?? {}) as { ok?: boolean; error?: string };
      if (error || !r.ok) throw new Error(r.error || error?.message || "no-salio");
    },
  });
}
