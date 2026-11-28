import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { EstadoRevision, OpcionHorario, TipoHorario, TipoHorarioPersona, TipoRaro } from "@/lib/tipoHorario";

// TIPOS DE HORARIO (Alvaro, 28/11/2026): lo que la app lee y guarda de
// 20261129000000_tipos_de_horario.sql. Si la migración todavía no está aplicada,
// las lecturas fallan y quien las usa sigue como antes (todos Fijo): nunca se
// inventa un tipo que la base no dijo.

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

const tipoValido = (x: unknown): TipoHorario => (x === "opciones" || x === "libre" ? x : "fijo");
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
function opciones(x: unknown): OpcionHorario[] {
  if (!Array.isArray(x)) return [];
  return x.map((o: Record<string, unknown>) => ({
    id: typeof o.id === "string" ? o.id : undefined,
    nombre: String(o.nombre ?? ""),
    entrada: String(o.entrada ?? "").slice(0, 5),
    salida: String(o.salida ?? "").slice(0, 5),
    dias: Array.isArray(o.dias) ? (o.dias as unknown[]).map(Number).filter((n) => Number.isInteger(n)) : [],
  }));
}

export interface TipoDePersona extends TipoHorarioPersona {
  origen: "persona" | "posicion" | "ninguno";
  /** Lo propio de la persona (null = como su Posición). */
  tipoPropio: TipoHorario | null;
  maxSemanaPropio: number | null;
  maxDiaPropio: number | null;
  muyTardePropio: number | null;
  opcionesPropias: boolean;
  /** El tipo de su Posición (para «Como su Posición»). */
  tipoPosicion: TipoHorario;
}

/** El tipo de horario de varias personas. Falla = null (quien lo usa sigue como antes). */
export async function cargarTiposDeHorario(ids: string[]): Promise<Map<string, TipoDePersona> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await db.rpc("tipos_de_horario_de", { _ids: ids });
  if (error) return null;
  const m = new Map<string, TipoDePersona>();
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    m.set(String(r.user_id), {
      tipo: tipoValido(r.tipo),
      horasMaxSemana: num(r.horas_max_semana),
      horasMaxDia: num(r.horas_max_dia),
      horasMuyTarde: num(r.horas_muy_tarde),
      opciones: opciones(r.opciones),
      toleranciaMin: num(r.tolerancia_min) ?? 5,
      minutosAntes: num(r.minutos_antes) ?? 15,
      origen: r.origen === "persona" || r.origen === "posicion" ? r.origen : "ninguno",
      tipoPropio: r.tipo_propio == null ? null : tipoValido(r.tipo_propio),
      maxSemanaPropio: num(r.max_semana_propio),
      maxDiaPropio: num(r.max_dia_propio),
      muyTardePropio: num(r.muy_tarde_propio),
      opcionesPropias: r.opciones_propias === true,
      tipoPosicion: tipoValido(r.tipo_posicion),
    });
  }
  return m;
}

export function useTiposDeHorario(ids: string[]) {
  const clave = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["tipos-de-horario", clave],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: () => cargarTiposDeHorario(ids),
  });
}

/** Lo que se guarda de un tipo de horario (Posición o persona). */
export interface GuardarTipo {
  tipo: TipoHorario | null;
  maxSemana: number | null;
  maxDia: number | null;
  muyTarde: number | null;
  /** null = (persona) usar los de su Posición. */
  opciones: OpcionHorario[] | null;
}
const opcionesParaGuardar = (o: OpcionHorario[] | null) =>
  o == null ? null : o.map((x) => ({ nombre: x.nombre.trim(), entrada: x.entrada, salida: x.salida, dias: x.dias }));

export function useGuardarHorarioPersona() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: GuardarTipo & { uid: string }) => {
      const { error } = await db.rpc("persona_horario_guardar", {
        _uid: x.uid, _tipo: x.tipo, _max_semana: x.maxSemana, _max_dia: x.maxDia, _muy_tarde: x.muyTarde,
        _opciones: opcionesParaGuardar(x.opciones),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["tipos-de-horario"] }); },
  });
}

export interface HorarioDePosicion {
  tipo: TipoHorario; horasMaxSemana: number | null; horasMaxDia: number | null; horasMuyTarde: number | null;
  opciones: OpcionHorario[]; puede: boolean;
}

export function usePosicionHorario(posicion: string | null) {
  return useQuery<HorarioDePosicion | null>({
    queryKey: ["posicion-horario", posicion],
    enabled: !!posicion,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("posicion_horario_de", { _posicion: posicion });
      if (error) throw new Error(error.message);
      if (!data) return null;
      const d = data as Record<string, unknown>;
      return {
        tipo: tipoValido(d.tipo), horasMaxSemana: num(d.horas_max_semana), horasMaxDia: num(d.horas_max_dia),
        horasMuyTarde: num(d.horas_muy_tarde), opciones: opciones(d.opciones), puede: d.puede === true,
      };
    },
  });
}

export function useGuardarHorarioPosicion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: GuardarTipo & { posicion: string }) => {
      const { error } = await db.rpc("posicion_horario_guardar", {
        _posicion: x.posicion, _tipo: x.tipo ?? "fijo", _max_semana: x.maxSemana, _max_dia: x.maxDia, _muy_tarde: x.muyTarde,
        _opciones: opcionesParaGuardar(x.opciones ?? []),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, x) => {
      void qc.invalidateQueries({ queryKey: ["posicion-horario", x.posicion] });
      void qc.invalidateQueries({ queryKey: ["tipos-de-horario"] });
    },
  });
}

// ─── Empresa: minutos antes y tolerancia ────────────────────────────────────
export interface HorarioEmpresa { minutosAntes: number; toleranciaMin: number; puedeCambiar: boolean }

/** Lee el ajuste de la empresa. Si falla (o la migración no está), 15 y 5: como hoy. */
export async function cargarHorarioEmpresa(): Promise<HorarioEmpresa> {
  const { data, error } = await db.rpc("horario_de_mi_empresa");
  const d = (error ? {} : (data ?? {})) as Record<string, unknown>;
  return { minutosAntes: num(d.minutos_antes) ?? 15, toleranciaMin: num(d.tolerancia_min) ?? 5, puedeCambiar: d.puede_cambiar === true };
}

export function useHorarioEmpresa() {
  return useQuery({ queryKey: ["horario-empresa"], staleTime: 5 * 60_000, queryFn: cargarHorarioEmpresa });
}

export function useGuardarHorarioEmpresa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { minutosAntes: number; toleranciaMin: number }) => {
      const { error } = await db.rpc("horario_empresa_guardar", { _minutos: x.minutosAntes, _tolerancia: x.toleranciaMin });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["horario-empresa"] }); },
  });
}

// ─── La bandeja «Revisar flexibles» ──────────────────────────────────────────
export interface DiaRaro {
  userId: string; nombre: string; avatarUrl: string | null; tipoHorario: TipoHorario; dia: string;
  tipo: TipoRaro; minutos: number; estado: EstadoRevision; minutosDecididos: number | null; motivo: string | null;
  decididoPor: string | null; decididoAt: string | null; entro: string | null; salio: string | null;
  horasMin: number | null; opcion: string | null;
}

export function useRevisarFlexibles(desde: string, hasta: string, todos: boolean, habilitado = true) {
  return useQuery<DiaRaro[]>({
    queryKey: ["revisar-flexibles", desde, hasta, todos],
    enabled: habilitado,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("horario_revisar_flexibles", { _desde: desde, _hasta: hasta, _todos: todos });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        userId: String(r.user_id), nombre: String(r.nombre ?? "—"), avatarUrl: (r.avatar_url as string | null) ?? null,
        tipoHorario: tipoValido(r.tipo_horario), dia: String(r.dia).slice(0, 10), tipo: r.tipo as TipoRaro,
        minutos: num(r.minutos) ?? 0, estado: (r.estado as EstadoRevision) ?? "pendiente",
        minutosDecididos: num(r.minutos_decididos), motivo: (r.motivo as string | null) ?? null,
        decididoPor: (r.decidido_por_nombre as string | null) ?? null, decididoAt: (r.decidido_at as string | null) ?? null,
        entro: (r.entro as string | null) ?? null, salio: (r.salio as string | null) ?? null,
        horasMin: num(r.horas_min), opcion: (r.opcion as string | null) ?? null,
      }));
    },
  });
}

export function useDecidirRevision() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (x: { uid: string; dia: string; tipo: TipoRaro; estado: Exclude<EstadoRevision, "pendiente">; motivo?: string }) => {
      const { error } = await db.rpc("horario_revision_decidir", {
        _uid: x.uid, _dia: x.dia, _tipo: x.tipo, _estado: x.estado, _motivo: x.motivo?.trim() || null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["revisar-flexibles"] });
      void qc.invalidateQueries({ queryKey: ["raros-de"] });
      void qc.invalidateQueries({ queryKey: ["argos-turno-tabla"] });
    },
  });
}

/** Días raros de varias personas en un rango (Shift y la ficha). Falla = null. */
export async function cargarRarosDe(ids: string[], desde: string, hasta: string): Promise<Array<{ userId: string; dia: string; tipo: TipoRaro; minutos: number; estado: EstadoRevision }> | null> {
  if (!ids.length) return [];
  const { data, error } = await db.rpc("horario_raros_de", { _ids: ids, _desde: desde, _hasta: hasta });
  if (error) return null;
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    userId: String(r.user_id), dia: String(r.dia).slice(0, 10), tipo: r.tipo as TipoRaro,
    minutos: num(r.minutos) ?? 0, estado: (r.estado as EstadoRevision) ?? "pendiente",
  }));
}

export function useRarosDe(ids: string[], desde: string, hasta: string) {
  const clave = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["raros-de", clave, desde, hasta],
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: () => cargarRarosDe(ids, desde, hasta),
  });
}
