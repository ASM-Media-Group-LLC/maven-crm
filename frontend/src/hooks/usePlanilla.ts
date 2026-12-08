import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Estado, Frecuencia, Periodo, PlanillaVista, TipoSueldo } from "@/lib/planilla";

// PLANILLA (Alvaro, 08/12/2026): todo pasa por funciones de la base (planilla_*), que
// vuelven a revisar quién puede. Las tablas están cerradas: desde aquí no se leen.
// Un fallo es un fallo: se dice, nunca «no hay planilla».

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export interface AjustesPlanilla {
  frecuencia: Frecuencia; dias_revision: number; moneda: string;
  puedo_gestionar: boolean; puedo_aprobar: boolean;
}
export interface CambioSueldo { id: string; tipo: TipoSueldo; monto: number; moneda: string; desde: string; nota: string | null; creado_at: string; por: string | null }
export interface SueldoPersona {
  user_id: string; nombre: string; avatar_url: string | null; posicion: string | null;
  tipo: TipoSueldo | null; monto: number | null; moneda: string | null; desde: string | null;
  historial: CambioSueldo[]; soy_yo: boolean;
}

/** ¿Me toca la planilla? Para el menú: si falla, no sale. */
export function usePuedoPlanilla() {
  return useQuery<boolean>({
    queryKey: ["planilla-puedo"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_puedo", { _que: "gestionar" });
      if (error) return false;
      return data === true;
    },
  });
}

/** Cada cuánto se paga y qué puedo hacer yo. Sin permiso viene vacío (null). */
export function useAjustesPlanilla() {
  return useQuery<AjustesPlanilla | null>({
    queryKey: ["planilla-ajustes"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_ajustes");
      if (error) throw new Error(error.message);
      const fila = (Array.isArray(data) ? data[0] : data) as AjustesPlanilla | undefined;
      return fila ?? null;
    },
  });
}

export function usePlanilla(p: Periodo | null) {
  return useQuery<PlanillaVista>({
    queryKey: ["planilla-ver", p?.desde, p?.hasta],
    enabled: !!p,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_ver", { _desde: p!.desde, _hasta: p!.hasta });
      if (error) throw new Error(error.message);
      const v = data as PlanillaVista;
      return { ...v, lineas: (v.lineas ?? []).map((l) => ({ ...l, partes: l.partes ?? [] })) };
    },
  });
}

export function useAvanzarPlanilla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { periodo: Periodo; a: Estado; fecha?: string | null; nota?: string | null }) => {
      const { error } = await db.rpc("planilla_avanzar", {
        _desde: x.periodo.desde, _hasta: x.periodo.hasta, _a: x.a, _fecha: x.fecha ?? null, _nota: x.nota?.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-ver"] }); },
  });
}

export function useSueldos(activo: boolean) {
  return useQuery<SueldoPersona[]>({
    queryKey: ["planilla-sueldos"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_sueldos_lista");
      if (error) throw new Error(error.message);
      return ((data ?? []) as SueldoPersona[]).map((s) => ({ ...s, historial: s.historial ?? [] }));
    },
  });
}

export function usePonerSueldo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uid: string; tipo: TipoSueldo; monto: number; moneda: string; desde: string; nota: string }) => {
      const { error } = await db.rpc("planilla_sueldo_poner", {
        _uid: x.uid, _tipo: x.tipo, _monto: x.monto, _moneda: x.moneda, _desde: x.desde, _nota: x.nota.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["planilla-sueldos"] });
      void qc.invalidateQueries({ queryKey: ["planilla-ver"] });
    },
  });
}

export function usePonerAjustesPlanilla() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { frecuencia: Frecuencia; dias_revision: number; moneda: string }) => {
      const { error } = await db.rpc("planilla_ajustes_poner", { _frecuencia: x.frecuencia, _dias_revision: x.dias_revision, _moneda: x.moneda });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-ajustes"] }); },
  });
}
