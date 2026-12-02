import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { EleccionPausa, FilaPausaEquipo } from "@/lib/pausasEquipo";

// MODALIDADES DE PAUSA (Alvaro, 19/11/2026): cada empresa define las suyas
// (almuerzo + baño) en Ajustes → Empresa; cada PUESTO trae una y la pausa de una
// persona sale solo de su puesto («nada a mano, todo en los roles»). Quién
// configura la empresa lo decide la función del puesto N:empresa.configurar.
// Un fallo es un fallo: se dice, nunca «no hay modalidades».

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export interface Modalidad {
  id: string; nombre: string; comida_min: number; bano_min: number; activa: boolean; personas: number; puestos: number;
  /** Hora de comida del plan («12:00»), o null si el plan no pone hora. */
  comida_hora?: string | null;
  /** Obligatoria (con margen) o solo recomendada (un recordatorio). */
  comida_obligatoria?: boolean;
  comida_margen_min?: number;
}
export interface ModalidadesEmpresa { puede_editar: boolean; modalidades: Modalidad[] }
export interface PausaDePersona {
  user_id: string;
  modalidad_id: string | null;
  modalidad: string | null;
  comida_min: number;
  bano_min: number;
  origen: "puesto" | "base";
}

export function useModalidades() {
  return useQuery<ModalidadesEmpresa>({
    queryKey: ["pausas-modalidades"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_modalidades_de_mi_empresa");
      if (error) throw new Error(error.message);
      return data as ModalidadesEmpresa;
    },
  });
}

export function usePausasDelEquipo() {
  return useQuery<Map<string, PausaDePersona>>({
    queryKey: ["pausas-del-equipo"],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_del_equipo");
      if (error) throw new Error(error.message);
      return new Map(((data ?? []) as PausaDePersona[]).map((p) => [p.user_id, p]));
    },
  });
}

export function useGuardarModalidad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (m: { id: string | null; nombre: string; comida_min: number; bano_min: number; activa: boolean; hora: string | null; obligatoria: boolean; margen: number }) => {
      const { error } = await db.rpc("pausas_modalidad_guardar", {
        _id: m.id, _nombre: m.nombre.trim(), _comida: m.comida_min, _bano: m.bano_min, _activa: m.activa,
        _hora: m.hora, _obligatoria: m.obligatoria, _margen: m.margen,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["pausas-modalidades"] });
      void qc.invalidateQueries({ queryKey: ["pausas-del-equipo"] });
    },
  });
}

/** ¿Puede entrar a Ajustes → Empresa? (dueño o función del puesto). Un fallo = no. */
export function usePuedoConfigurarEmpresa() {
  return useQuery<boolean>({
    queryKey: ["puedo-configurar-empresa"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("puedo_configurar_empresa");
      if (error) return false;
      return data === true;
    },
  });
}

/** «30 + 10 min» para mostrar. */
export function textoModalidad(comida: number, bano: number): string {
  return `${comida} + ${bano} min`;
}

/** La pausa pagada que trae MI puesto (almuerzo + baño). null = sin dato: el
 *  texto queda general, nunca un número inventado. */
export function useMiPausa(uid: string | null | undefined) {
  return useQuery<{ comida: number; bano: number } | null>({
    queryKey: ["mi-pausa", uid],
    enabled: !!uid,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("argos_pausas_de", { _uid: uid });
      if (error) throw new Error(error.message);
      const f = (Array.isArray(data) ? data[0] : data) as { comida_min?: unknown; bano_min?: unknown } | null;
      if (!f) return null;
      const comida = Number(f.comida_min), bano = Number(f.bano_min);
      return Number.isFinite(comida) && Number.isFinite(bano) ? { comida, bano } : null;
    },
  });
}

// HORA DE COMIDA (Alvaro, 27/11/2026): la del plan o la que RR. HH. le puso a
// la persona. Cada empresa decide si es recomendada (recordatorio) u
// obligatoria (con margen; fuera de él, Argos lo anota).
export interface ComidaDePersona {
  user_id: string;
  hora: string | null;
  obligatoria: boolean;
  margen_min: number;
  origen: "persona" | "plan" | "ninguna";
  hora_plan: string | null;
}

export function useComidasDelEquipo() {
  return useQuery<Map<string, ComidaDePersona>>({
    queryKey: ["comidas-del-equipo"],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("comidas_del_equipo");
      if (error) throw new Error(error.message);
      return new Map(((data ?? []) as ComidaDePersona[]).map((c) => [c.user_id, c]));
    },
  });
}

export function useGuardarComidaPersona() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { uid: string; hora: string | null }) => {
      const { error } = await db.rpc("comida_persona_guardar", { _uid: v.uid, _hora: v.hora });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["comidas-del-equipo"] }); },
  });
}

// ── AL PASARSE DE UNA PAUSA (Alvaro, 01/12/2026) ─────────────────────────────
// «En el launch no los molestes… ya si se pasaron: si en 10 minutos te desconecto,
// o lo que la empresa ponga.» Reglas de la empresa → margen por Posición →
// excepción por persona. La base vigila (vigilar_pausas) y Argos lo respeta.

export interface ReglasPausas {
  comida_pagada: boolean; desconectar: boolean;
  margen_comida_min: number; margen_bano_min: number;
  avisar_supervisor: boolean; abrir_caso: boolean;
}

export function useReglasPausas() {
  return useQuery<ReglasPausas>({
    queryKey: ["pausas-reglas"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_reglas_de_mi_empresa");
      if (error) throw new Error(error.message);
      return ((data ?? []) as ReglasPausas[])[0];
    },
  });
}

export function useGuardarReglasPausas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (r: ReglasPausas) => {
      const { error } = await db.rpc("pausas_reglas_guardar", {
        _comida_pagada: r.comida_pagada, _desconectar: r.desconectar,
        _margen_comida: r.margen_comida_min, _margen_bano: r.margen_bano_min,
        _avisar_supervisor: r.avisar_supervisor, _abrir_caso: r.abrir_caso,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["pausas-reglas"] }); },
  });
}

export interface MargenesModalidad {
  id: string; nombre: string; comida_min: number; bano_min: number;
  margen_comida_min: number | null; margen_bano_min: number | null;
}

export function useMargenesModalidades() {
  return useQuery<MargenesModalidad[]>({
    queryKey: ["pausas-margenes-modalidades"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_margenes_de_modalidades");
      if (error) throw new Error(error.message);
      return (data ?? []) as MargenesModalidad[];
    },
  });
}

export function useGuardarMargenesModalidad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (m: { id: string; comida: number | null; bano: number | null }) => {
      const { error } = await db.rpc("pausas_modalidad_margenes_guardar", { _id: m.id, _margen_comida: m.comida, _margen_bano: m.bano });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["pausas-margenes-modalidades"] }); },
  });
}

export interface ExcepcionPausas {
  comida_min: number | null; bano_min: number | null;
  margen_comida_min: number | null; margen_bano_min: number | null; nota: string | null;
}

export function useExcepcionPausas(uid: string | null) {
  return useQuery<ExcepcionPausas | null>({
    queryKey: ["pausas-excepcion", uid],
    enabled: !!uid,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_excepcion_de", { _uid: uid });
      if (error) throw new Error(error.message);
      return ((data ?? []) as ExcepcionPausas[])[0] ?? null;
    },
  });
}

export function useGuardarExcepcionPausas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (e: { uid: string } & ExcepcionPausas) => {
      const { error } = await db.rpc("pausas_excepcion_guardar", {
        _uid: e.uid, _comida: e.comida_min, _bano: e.bano_min,
        _margen_comida: e.margen_comida_min, _margen_bano: e.margen_bano_min, _nota: e.nota ?? "",
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: (_d, e) => {
      void qc.invalidateQueries({ queryKey: ["pausas-excepcion", e.uid] });
      void qc.invalidateQueries({ queryKey: ["pausas-del-equipo"] });
    },
  });
}

/** Mi pausa abierta según la base: cuándo se acaba y cuándo se marca salida. */
export interface MiPausa {
  kind: string; grupo: "comida" | "bano"; inicio: string; limite_min: number; margen_min: number;
  vence_at: string; corta_at: string; desconectar: boolean;
}

export function usePausaAbierta(activa: boolean) {
  return useQuery<MiPausa | null>({
    queryKey: ["pausa-abierta"],
    enabled: activa,
    staleTime: 20_000,
    refetchInterval: activa ? 90_000 : false,
    queryFn: async () => {
      const { data, error } = await db.rpc("mi_pausa");
      if (error) throw new Error(error.message);
      return ((data ?? []) as MiPausa[])[0] ?? null;
    },
  });
}

/** Las pausas abiertas de mi gente (supervisor): cuándo se le acaba a cada uno. */
export interface PausaDeMiGente {
  user_id: string; kind: string; grupo: "comida" | "bano"; inicio: string; limite_min: number;
  vence_at: string; corta_at: string; desconectar: boolean;
}

export function usePausasDeMiGente(activo: boolean) {
  return useQuery<Map<string, PausaDeMiGente>>({
    queryKey: ["pausas-de-mi-gente"],
    enabled: activo,
    staleTime: 20_000,
    refetchInterval: activo ? 30_000 : false,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_de_mi_gente");
      if (error) throw new Error(error.message);
      return new Map(((data ?? []) as PausaDeMiGente[]).map((p) => [p.user_id, p]));
    },
  });
}

// ── PAUSAS DEL EQUIPO (Alvaro, 02/12/2026) ──────────────────────────────────
// RR. HH. decide quién tiene 1 hora, 30 minutos o sin pausa. Por defecto, lo de su
// Posición. Solo el Dueño y quien tenga N:pausas.equipo; nadie cambia la suya (la
// base lo vuelve a revisar en pausas_equipo_asignar).

/** ¿Puede cambiar las pausas del equipo? Un fallo = no (la base vuelve a mirar). */
export function usePuedoCambiarPausasEquipo() {
  return useQuery<boolean>({
    queryKey: ["puedo-cambiar-pausas-equipo"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("puedo_cambiar_pausas_equipo");
      if (error) return false;
      return data === true;
    },
  });
}

export function usePausasEquipo(activo: boolean) {
  return useQuery<FilaPausaEquipo[]>({
    queryKey: ["pausas-equipo-lista"],
    enabled: activo,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("pausas_equipo_lista");
      if (error) throw new Error(error.message);
      return (data ?? []) as FilaPausaEquipo[];
    },
  });
}

export function useAsignarPausasEquipo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { uids: string[] } & EleccionPausa) => {
      const { data, error } = await db.rpc("pausas_equipo_asignar", {
        _uids: v.uids, _modalidad_id: v.modalidadId, _comida: v.comida, _bano: v.bano,
      });
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
    onSuccess: () => {
      for (const k of ["pausas-equipo-lista", "pausas-del-equipo", "mi-pausa", "pausa-abierta", "pausas-de-mi-gente", "pausas-excepcion"]) {
        void qc.invalidateQueries({ queryKey: [k] });
      }
    },
  });
}
