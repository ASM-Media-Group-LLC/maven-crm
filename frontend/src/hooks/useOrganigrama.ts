import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// EL ORGANIGRAMA DE GRUPOS (Alvaro, 30/11/2026: «todo tiene que ser como BLU e
// Infloww»). Grupos anidados; cada persona en uno. Ver la migración
// 20261130230000_organigrama_grupos.sql.

type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: { message: string } | null }> };
const db = supabase as unknown as RpcDb;

export interface GrupoOrg { id: string; nombre: string; padre_id: string | null; orden: number }
export interface PersonaOrg {
  id: string; nombre: string | null; avatar_url: string | null; grupo_id: string | null; dueno: boolean; posiciones: string[];
}
export interface Organigrama { puede_editar: boolean; yo: string; grupos: GrupoOrg[]; personas: PersonaOrg[] }

export const CLAVE_ORGANIGRAMA = ["organigrama"] as const;

export function useOrganigrama() {
  return useQuery<Organigrama>({
    queryKey: CLAVE_ORGANIGRAMA,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await db.rpc("organigrama_de_mi_empresa");
      if (error) throw new Error(error.message);
      return data as Organigrama;
    },
  });
}

function useCambio<T>(fn: (x: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { void qc.invalidateQueries({ queryKey: CLAVE_ORGANIGRAMA }); },
  });
}

async function llamar(f: string, args: Record<string, unknown>) {
  const { error } = await db.rpc(f, args);
  if (error) throw new Error(error.message);
}

export const useGuardarGrupo = () =>
  useCambio((x: { id: string | null; nombre: string; padre: string | null }) =>
    llamar("grupo_guardar", { _id: x.id, _nombre: x.nombre.trim(), _padre: x.padre }));

export const useBorrarGrupo = () => useCambio((id: string) => llamar("grupo_borrar", { _id: id }));

export const useGrupoDePersona = () =>
  useCambio((x: { persona: string; grupo: string | null }) =>
    llamar("persona_grupo_guardar", { _persona: x.persona, _grupo: x.grupo }));

/** Los grupos en orden de árbol, con su profundidad (para pintar sangría y el select). */
export function enArbol(grupos: GrupoOrg[]): { g: GrupoOrg; nivel: number }[] {
  const hijos = new Map<string | null, GrupoOrg[]>();
  for (const g of grupos) hijos.set(g.padre_id, [...(hijos.get(g.padre_id) ?? []), g]);
  for (const l of hijos.values()) l.sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));
  const ids = new Set(grupos.map((g) => g.id));
  const out: { g: GrupoOrg; nivel: number }[] = [];
  const visto = new Set<string>();
  const bajar = (padre: string | null, nivel: number) => {
    for (const g of hijos.get(padre) ?? []) {
      if (visto.has(g.id)) continue;
      visto.add(g.id);
      out.push({ g, nivel });
      bajar(g.id, nivel + 1);
    }
  };
  bajar(null, 0);
  // Un grupo cuyo padre no llegó (no debería pasar) va igual, arriba.
  for (const g of grupos) if (!visto.has(g.id) && (!g.padre_id || !ids.has(g.padre_id))) { visto.add(g.id); out.push({ g, nivel: 0 }); bajar(g.id, 1); }
  return out;
}

/** Los ids de un grupo y todos los que cuelgan de él. */
export function grupoYDebajo(grupos: GrupoOrg[], id: string): Set<string> {
  const s = new Set([id]);
  let crecio = true;
  while (crecio) {
    crecio = false;
    for (const g of grupos) if (g.padre_id && s.has(g.padre_id) && !s.has(g.id)) { s.add(g.id); crecio = true; }
  }
  return s;
}
