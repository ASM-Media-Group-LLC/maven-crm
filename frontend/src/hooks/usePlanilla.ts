import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ComoSuma, CuandoSuma, Estado, ExtraModo, ExtrasLista, Frecuencia, FrecuenciasLista, TipoExtra, HorasVista, MiPago, Periodo, PlanillaVista, RegistroPagos, Signo, SumaPlanilla, TipoSueldo } from "@/lib/planilla";

// PLANILLA (Alvaro, 08/12/2026): todo pasa por funciones de la base (planilla_*), que
// vuelven a revisar quién puede. Las tablas están cerradas: desde aquí no se leen.
// Un fallo es un fallo: se dice, nunca «no hay planilla».

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export interface AjustesPlanilla {
  frecuencia: Frecuencia; dias_revision: number; moneda: string;
  puedo_gestionar: boolean; puedo_aprobar: boolean;
  extra_modo: ExtraModo; extra_desde_h: number; extra_factor: number; fijo_descuenta_falta: boolean;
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
      if (!fila) return null;
      return { ...fila, extra_modo: fila.extra_modo ?? "no", extra_desde_h: Number(fila.extra_desde_h ?? 8), extra_factor: Number(fila.extra_factor ?? 1.5), fijo_descuenta_falta: !!fila.fijo_descuenta_falta };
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
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["planilla-ver"] });
      void qc.invalidateQueries({ queryKey: ["hoja-ver"] });
    },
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

// ── Parte 2: reglas, sumas y descuentos, pagos y «Mi pago» ─────────────────────
const refrescarCuentas = (qc: ReturnType<typeof useQueryClient>) => {
  for (const k of ["planilla-ver", "planilla-sumas", "planilla-pagos", "planilla-mia"]) void qc.invalidateQueries({ queryKey: [k] });
};

export function usePonerReglas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { extra_modo: ExtraModo; extra_desde_h: number; extra_factor: number; fijo_descuenta_falta: boolean }) => {
      const { error } = await db.rpc("planilla_reglas_poner", {
        _extra_modo: x.extra_modo, _extra_desde_h: x.extra_desde_h, _extra_factor: x.extra_factor, _fijo_descuenta_falta: x.fijo_descuenta_falta,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-ajustes"] }); refrescarCuentas(qc); },
  });
}

export function useSumas(activo: boolean) {
  return useQuery<SumaPlanilla[]>({
    queryKey: ["planilla-sumas"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_sumas_lista");
      if (error) throw new Error(error.message);
      return ((data ?? []) as SumaPlanilla[]).map((a) => ({ ...a, monto: Number(a.monto) }));
    },
  });
}

export function usePonerSuma() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uids: string[]; nombre: string; signo: Signo; como: ComoSuma; monto: number; cuando: CuandoSuma; desde: string; hasta: string | null }) => {
      const { error } = await db.rpc("planilla_suma_poner", {
        _uids: x.uids, _nombre: x.nombre.trim(), _signo: x.signo, _como: x.como, _monto: x.monto, _cuando: x.cuando, _desde: x.desde, _hasta: x.hasta || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => refrescarCuentas(qc),
  });
}

export function useQuitarSuma() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("planilla_suma_quitar", { _id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => refrescarCuentas(qc),
  });
}

export function usePagos(activo: boolean) {
  return useQuery<RegistroPagos>({
    queryKey: ["planilla-pagos"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_pagos");
      if (error) throw new Error(error.message);
      const r = (data ?? {}) as Partial<RegistroPagos>;
      return { periodos: r.periodos ?? [], unicos: r.unicos ?? [], por_horas: r.por_horas ?? [] };
    },
  });
}

export function usePagoUnico() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uids: string[]; monto: number; moneda: string; fecha: string; nota: string }) => {
      const { error } = await db.rpc("planilla_pago_unico_poner", { _uids: x.uids, _monto: x.monto, _moneda: x.moneda, _fecha: x.fecha, _nota: x.nota.trim() });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => refrescarCuentas(qc),
  });
}

/** ¿Veo «Mi pago»? Para el menú: si falla, no sale. */
export function usePuedoMiPago() {
  return useQuery<boolean>({
    queryKey: ["planilla-mia-puedo"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_mia_puedo");
      if (error) return false;
      return data === true;
    },
  });
}

export function useMiPago(activo: boolean) {
  return useQuery<MiPago>({
    queryKey: ["planilla-mia"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_mia");
      if (error) throw new Error(error.message);
      const m = data as MiPago;
      const limpia = <T extends { partes?: unknown } | null>(l: T): T => (l ? { ...l, partes: (l as { partes?: unknown }).partes ?? [] } : l);
      return {
        sueldo: m.sueldo ?? null,
        actual: { ...m.actual, linea: limpia(m.actual?.linea ?? null) },
        recibos: (m.recibos ?? []).map((r) => ({ ...r, linea: limpia(r.linea) })),
        unicos: m.unicos ?? [],
        por_horas: m.por_horas ?? [],
        frecuencia: m.frecuencia,
      };
    },
  });
}

// ─── Pieza 3 (09/12/2026): topes de horas, hora doble y feriados ────────────────
export type LimiteAccion = "avisar" | "no_pagar";
export interface Tope { semana_h: number | null; dia_h: number | null }
export interface FeriadoPlanilla { id: string; dia: string; nombre: string; cada_ano: boolean; pagado: boolean; horas: number }
export interface ReglasMas {
  doble_desde_h: number | null; doble_factor: number; feriado_factor: number; limite_accion: LimiteAccion; puedo_reglas: boolean;
  limite_empresa: Tope | null;
  limites: Array<Tope & { user_id: string; nombre: string; avatar_url: string | null }>;
  feriados: FeriadoPlanilla[];
}
export interface TopePasado { user_id: string; nombre: string; avatar_url: string | null; que: "dia" | "semana"; dia: string; horas_seg: number; limite_seg: number }

const refrescarReglasMas = (qc: ReturnType<typeof useQueryClient>) => {
  for (const k of ["planilla-reglas-mas", "planilla-topes-pasados"]) void qc.invalidateQueries({ queryKey: [k] });
  refrescarCuentas(qc);
};
function mutacionReglasMas<X>(fn: string, args: (x: X) => Record<string, unknown>) {
  return function useMutacion() {
    const qc = useQueryClient();
    return useMutation({
      mutationFn: async (x: X) => {
        const { error } = await db.rpc(fn, args(x));
        if (error) throw new Error(error.message);
      },
      onSuccess: () => refrescarReglasMas(qc),
    });
  };
}

export function useReglasMas(activo: boolean) {
  return useQuery<ReglasMas | null>({
    queryKey: ["planilla-reglas-mas"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_reglas_mas");
      if (error) throw new Error(error.message);
      return (data ?? null) as ReglasMas | null;
    },
  });
}
export function useTopesPasados(desde: string, hasta: string, activo: boolean) {
  return useQuery<TopePasado[]>({
    queryKey: ["planilla-topes-pasados", desde, hasta],
    enabled: activo,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_limites_pasados", { _desde: desde, _hasta: hasta });
      if (error) throw new Error(error.message);
      return (data ?? []) as TopePasado[];
    },
  });
}
export const usePonerReglasMas = mutacionReglasMas<{ doble_desde_h: number | null; doble_factor: number; feriado_factor: number; limite_accion: LimiteAccion }>(
  "planilla_reglas_mas_poner", (x) => ({ _doble_desde_h: x.doble_desde_h, _doble_factor: x.doble_factor, _feriado_factor: x.feriado_factor, _limite_accion: x.limite_accion }));
export const usePonerTope = mutacionReglasMas<{ uid: string | null; semana_h: number | null; dia_h: number | null }>(
  "planilla_limite_poner", (x) => ({ _uid: x.uid, _semana_h: x.semana_h, _dia_h: x.dia_h }));
export const usePonerFeriado = mutacionReglasMas<{ dia: string; nombre: string; cada_ano: boolean; pagado: boolean; horas: number }>(
  "planilla_feriado_poner", (x) => ({ _dia: x.dia, _nombre: x.nombre, _cada_ano: x.cada_ano, _pagado: x.pagado, _horas: x.horas }));
export const useQuitarFeriado = mutacionReglasMas<string>("planilla_feriado_quitar", (id) => ({ _id: id }));

// ─── Pieza 6 (09/12/2026): período por persona, pagar por horas, pagado por persona ─
export function useFrecuencias(activo: boolean) {
  return useQuery<FrecuenciasLista>({
    queryKey: ["planilla-frecuencias"],
    enabled: activo,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_frecuencias_lista");
      if (error) throw new Error(error.message);
      const r = (data ?? {}) as Partial<FrecuenciasLista>;
      return { empresa: r.empresa ?? "quincenal", puedo_cambiar: r.puedo_cambiar === true, grupos: r.grupos ?? [], personas: r.personas ?? [] };
    },
  });
}

/** frecuencia null = vuelve a la de la empresa. */
export function usePonerFrecuencia() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uid: string; frecuencia: Frecuencia | null }) => {
      const { error } = await db.rpc("planilla_frecuencia_poner", { _uid: x.uid, _frecuencia: x.frecuencia });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-frecuencias"] }); refrescarCuentas(qc); },
  });
}

export function useHorasPorPagar(p: Periodo | null) {
  return useQuery<HorasVista>({
    queryKey: ["planilla-horas", p?.desde, p?.hasta],
    enabled: !!p,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_horas_ver", { _desde: p!.desde, _hasta: p!.hasta });
      if (error) throw new Error(error.message);
      const r = data as HorasVista;
      return { ...r, lineas: (r.lineas ?? []).map((l) => ({ ...l, partes: l.partes ?? [] })) };
    },
  });
}

export function usePagarHoras() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uids: string[]; periodo: Periodo; fecha: string; nota: string }) => {
      const { data, error } = await db.rpc("planilla_horas_pagar", { _uids: x.uids, _desde: x.periodo.desde, _hasta: x.periodo.hasta, _fecha: x.fecha, _nota: x.nota.trim() || null });
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-horas"] }); refrescarCuentas(qc); },
  });
}

export function useQuitarPagoHoras() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.rpc("planilla_horas_quitar", { _id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-horas"] }); refrescarCuentas(qc); },
  });
}

/** Marca (o desmarca) pagada a una persona dentro de un período congelado. */
export function usePagarLinea() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { periodo: Periodo; uid: string; pagada: boolean; fecha?: string; nota?: string }) => {
      const { error } = await db.rpc("planilla_linea_pagar", {
        _desde: x.periodo.desde, _hasta: x.periodo.hasta, _uid: x.uid, _pagada: x.pagada, _fecha: x.fecha ?? null, _nota: x.nota?.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => refrescarCuentas(qc),
  });
}

// ─── Pieza 7 (09/12/2026): horas extra por reglas con nombre ─────────────────
export function useExtras(activo: boolean) {
  return useQuery<ExtrasLista>({
    queryKey: ["planilla-extras"],
    enabled: activo,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("planilla_extras_lista");
      if (error) throw new Error(error.message);
      const r = (data ?? {}) as Partial<ExtrasLista>;
      return { puedo_cambiar: r.puedo_cambiar === true, hoy: r.hoy ?? "", reglas: r.reglas ?? [], posiciones: r.posiciones ?? [] };
    },
  });
}

export function usePonerExtra() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { id: string | null; nombre: string; tipo: TipoExtra; desde_h: number; factor: number; empieza: string; posiciones: string[]; personas: string[] }) => {
      const { data, error } = await db.rpc("planilla_extra_poner", {
        _id: x.id, _nombre: x.nombre.trim(), _tipo: x.tipo, _desde_h: x.desde_h, _factor: x.factor, _empieza: x.empieza,
        _posiciones: x.posiciones, _personas: x.personas,
      });
      if (error) throw new Error(error.message);
      return String(data ?? "");
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-extras"] }); refrescarCuentas(qc); },
  });
}

export function useArchivarExtra() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { id: string; archivar: boolean }) => {
      const { error } = await db.rpc("planilla_extra_archivar", { _id: x.id, _archivar: x.archivar });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["planilla-extras"] }); refrescarCuentas(qc); },
  });
}
