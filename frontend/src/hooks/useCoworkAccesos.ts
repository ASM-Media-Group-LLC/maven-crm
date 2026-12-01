import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// ACCESOS DE COWORK ASIGNADOS (Alvaro, 30/11/2026, etapa 2 «como BLU e Infloww»).
// Ver la migración 20261201010000_cowork_accesos_asignados.sql.

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export type TipoAcceso = "area" | "cowork" | "sala";
export interface Acceso { tipo: TipoAcceso; ref_id: string }
export interface SalaCw { id: string; nombre: string; area_id: string | null }
export interface CoworkCw { id: string; nombre: string; area_id: string | null; salas: SalaCw[] }
export interface PosicionCw { id: string; nombre: string; todas: boolean; acceso_total: boolean; accesos: Acceso[] }
export interface DatosCw {
  puede_areas: boolean; puede_posiciones: boolean;
  areas: { id: string; nombre: string }[]; coworks: CoworkCw[]; posiciones: PosicionCw[];
}
export interface ExtraCw extends Acceso { id: string; modo: "dar" | "quitar"; vence_at: string | null; vencido: boolean; dado_por: string | null }
export interface PersonaCw {
  puede_editar: boolean; todas: boolean;
  de_posicion: (Acceso & { posicion: string })[];
  extras: ExtraCw[]; visibles: string[];
}

async function llamar<T = unknown>(f: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(f, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const CLAVE_CW = ["cowork-accesos"] as const;

export function useDatosCowork() {
  return useQuery<DatosCw>({ queryKey: CLAVE_CW, staleTime: 30_000, queryFn: () => llamar<DatosCw>("cowork_accesos_datos") });
}

export function useCoworkDePersona(persona: string) {
  return useQuery<PersonaCw>({
    queryKey: ["cowork-persona", persona],
    staleTime: 15_000,
    queryFn: () => llamar<PersonaCw>("persona_cowork_datos", { _persona: persona }),
  });
}

function useRefrescar() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: CLAVE_CW });
    void qc.invalidateQueries({ queryKey: ["cowork-persona"] });
  };
}

export function useAreaDeCowork() {
  const r = useRefrescar();
  return useMutation({
    mutationFn: (x: { tipo: "cowork" | "sala"; id: string; area: string | null }) =>
      llamar("cowork_area_guardar", { _tipo: x.tipo, _id: x.id, _area: x.area }),
    onSuccess: r,
  });
}

export function useGuardarCoworkPuesto() {
  const r = useRefrescar();
  return useMutation({
    mutationFn: (x: { posicion: string; todas: boolean; accesos: Acceso[] }) =>
      llamar("posicion_cowork_guardar", { _posicion: x.posicion, _todas: x.todas, _accesos: x.accesos }),
    onSuccess: r,
  });
}

export function useDarCowork() {
  const r = useRefrescar();
  return useMutation({
    mutationFn: (x: { persona: string; tipo: TipoAcceso; ref: string; modo: "dar" | "quitar"; vence: string | null }) =>
      llamar("persona_cowork_guardar", { _persona: x.persona, _tipo: x.tipo, _ref: x.ref, _modo: x.modo, _vence: x.vence }),
    onSuccess: r,
  });
}

export function useBorrarExtraCowork() {
  const r = useRefrescar();
  return useMutation({ mutationFn: (id: string) => llamar("persona_cowork_borrar", { _id: id }), onSuccess: r });
}

/** El nombre de un acceso para mostrarlo («Área Chatters», «CHATTERS KASH», «PLUS 3 · CHATTERS KASH»). */
export function nombreAcceso(d: DatosCw | undefined, a: Acceso): string {
  if (!d) return "…";
  if (a.tipo === "area") return d.areas.find((x) => x.id === a.ref_id)?.nombre ?? "—";
  if (a.tipo === "cowork") return d.coworks.find((x) => x.id === a.ref_id)?.nombre ?? "—";
  for (const c of d.coworks) {
    const s = c.salas.find((x) => x.id === a.ref_id);
    if (s) return `${s.nombre} · ${c.nombre}`;
  }
  return "—";
}

/** Las opciones para elegir: áreas, Coworks y salas, con su clave «tipo:id». */
export function opcionesAcceso(d: DatosCw | undefined): { grupo: TipoAcceso; valor: string; texto: string }[] {
  if (!d) return [];
  return [
    ...d.areas.map((a) => ({ grupo: "area" as const, valor: `area:${a.id}`, texto: a.nombre })),
    ...d.coworks.map((c) => ({ grupo: "cowork" as const, valor: `cowork:${c.id}`, texto: c.nombre })),
    ...d.coworks.flatMap((c) => c.salas.map((s) => ({ grupo: "sala" as const, valor: `sala:${s.id}`, texto: `${s.nombre} · ${c.nombre}` }))),
  ];
}

export function deValor(v: string): Acceso | null {
  const [tipo, ref_id] = v.split(":");
  return (tipo === "area" || tipo === "cowork" || tipo === "sala") && ref_id ? { tipo, ref_id } : null;
}
