import { supabase } from "@/integrations/supabase/client";
import type { AlcanceDatos } from "@/lib/posiciones/catalogo";

// GUARDAR LOS PERMISOS DE UNA POSICIÓN (07/12/2026).
// Antes se usaba `posicion_aplicar_revision`, que solo acepta 5 campos; la
// pantalla le mandaba también registra_horas/comida/bano y la base lo rechazaba
// SIEMPRE («Configuración de permisos inválida»): prender o apagar algo por
// Posición no se guardaba nunca. `posicion_guardar` es la misma función que esa
// llamaba por dentro y sí acepta todo; con _plantilla = null cambia una existente.

export interface PermisosDePosicion {
  id: string;
  updated_at: string;
  checks: Record<string, boolean>;
  alcances: Record<string, AlcanceDatos> | undefined;
  acceso_total: boolean;
  todas_creadoras: boolean;
  modalidad_id?: string | null;
  registra_horas?: boolean | null;
  registra_comida?: boolean | null;
  registra_bano?: boolean | null;
}

type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: { updated_at?: string } | null; error: { message: string } | null }>;

/** Guarda la configuración entera (con el cambio ya puesto). Devuelve la fila guardada. */
export async function guardarPermisosPosicion(pos: PermisosDePosicion, cambio: Partial<Omit<PermisosDePosicion, "id" | "updated_at">> = {}) {
  const x = { ...pos, ...cambio };
  // Se llama sobre `supabase` (no suelta): rpc necesita su `this`.
  const { data, error } = await (supabase as unknown as { rpc: Rpc }).rpc("posicion_guardar", {
    _id: pos.id, _revision: pos.updated_at, _plantilla: null,
    _cambios: {
      checks: x.checks, alcances: x.alcances ?? {}, acceso_total: x.acceso_total, todas_creadoras: x.todas_creadoras,
      modalidad_id: x.modalidad_id ?? null, registra_horas: x.registra_horas ?? null, registra_comida: x.registra_comida ?? null, registra_bano: x.registra_bano ?? null,
    },
  });
  if (error) throw new Error(error.message);
  if (!data?.updated_at) throw new Error("sin confirmar");
  return data;
}

/** El cambio de una sola casilla: null = quitarla (como si nunca se hubiera marcado). */
export function conCasilla(checks: Record<string, boolean>, clave: string, valor: boolean | null) {
  const n = { ...checks };
  if (valor === null) delete n[clave]; else n[clave] = valor;
  return n;
}
