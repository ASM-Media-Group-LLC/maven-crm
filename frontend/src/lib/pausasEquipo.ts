// PAUSAS DEL EQUIPO (Alvaro, 02/12/2026): cuántos minutos de comida y de baño tiene
// cada persona, en UN SOLO lugar.
//
// La base decide (argos_pausas_de: persona > Posición > base) y de ahí salen la
// pantalla de pausa, el menú, el pago y Argos. Aquí está el espejo para mostrarlo y
// las cuentas que la pantalla hace con lo que devuelve la base. Puro, para probarlo.

export interface FilaPausaEquipo {
  user_id: string;
  nombre: string;
  avatar_url: string | null;
  posicion: string | null;
  posicion_modalidad_id: string | null;
  posicion_modalidad: string | null;
  posicion_comida_min: number | null;
  posicion_bano_min: number | null;
  persona_modalidad_id: string | null;
  persona_comida_min: number | null;
  persona_bano_min: number | null;
  comida_min: number | null;
  bano_min: number | null;
  origen: string | null;
  soy_yo: boolean;
}

/** Lo que RR. HH. elige para una o varias personas. Todo null = «Como su Posición». */
export interface EleccionPausa {
  modalidadId: string | null;
  comida: number | null;
  bano: number | null;
}

export const COMO_SU_POSICION: EleccionPausa = { modalidadId: null, comida: null, bano: null };

export interface ModalidadCorta { id: string; nombre: string; comida_min: number; bano_min: number }

export type OrigenPausa = "persona" | "minutos" | "posicion" | "base";

export interface PausaEfectiva {
  comida: number;
  bano: number;
  origen: OrigenPausa;
  /** Nombre de la modalidad que rige («1 hora»), o null si son minutos propios. */
  modalidad: string | null;
}

/** Valores por defecto de la base cuando no hay nada (pausa_reglas_de). */
export const BASE_COMIDA_MIN = 30;
export const BASE_BANO_MIN = 10;

/**
 * La pausa que le toca a alguien: la modalidad que RR. HH. le eligió, si no sus
 * minutos propios, si no la de su Posición, y si no la base de la empresa.
 * Es el mismo orden que argos_pausas_de en la base.
 */
export function pausaEfectiva(f: FilaPausaEquipo, modalidades: readonly ModalidadCorta[]): PausaEfectiva {
  const elegida = f.persona_modalidad_id ? modalidades.find((m) => m.id === f.persona_modalidad_id) : undefined;
  if (elegida) return { comida: elegida.comida_min, bano: elegida.bano_min, origen: "persona", modalidad: elegida.nombre };
  // Eligió una modalidad que ya no está en la lista (se desactivó): manda lo que dice la base.
  if (f.persona_modalidad_id) {
    return { comida: f.comida_min ?? BASE_COMIDA_MIN, bano: f.bano_min ?? BASE_BANO_MIN, origen: "persona", modalidad: null };
  }
  if (f.persona_comida_min != null || f.persona_bano_min != null) {
    return {
      comida: f.persona_comida_min ?? f.posicion_comida_min ?? BASE_COMIDA_MIN,
      bano: f.persona_bano_min ?? f.posicion_bano_min ?? BASE_BANO_MIN,
      origen: "minutos",
      modalidad: null,
    };
  }
  if (f.posicion_modalidad_id && f.posicion_comida_min != null) {
    return { comida: f.posicion_comida_min, bano: f.posicion_bano_min ?? BASE_BANO_MIN, origen: "posicion", modalidad: f.posicion_modalidad };
  }
  return {
    comida: f.posicion_comida_min ?? BASE_COMIDA_MIN,
    bano: f.posicion_bano_min ?? BASE_BANO_MIN,
    origen: "base",
    modalidad: null,
  };
}

/** Nadie cambia su propia pausa (la base también lo niega). */
export function sePuedeElegir(f: FilaPausaEquipo): boolean {
  return !f.soy_yo;
}

/** Quita de una selección a quien no se puede cambiar (uno mismo). */
export function seleccionValida(ids: Iterable<string>, filas: readonly FilaPausaEquipo[]): string[] {
  const propias = new Set(filas.filter((f) => !sePuedeElegir(f)).map((f) => f.user_id));
  return [...new Set(ids)].filter((id) => !propias.has(id));
}

/** El lunes de la semana de `fecha` (desde ahí se recalcula la semana). */
export function lunesDeLaSemana(fecha: Date): Date {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const dia = d.getDay(); // 0 = domingo
  d.setDate(d.getDate() - (dia === 0 ? 6 : dia - 1));
  return d;
}

/**
 * El tope de la pausa en curso, en minutos contados desde que ESTA pausa arrancó, con
 * UNA fuente:
 *  1. `venceAt` de la base (mi_pausa: su tiempo del día según su Posición o lo que
 *     eligió RR. HH., menos lo ya usado), si llegó y es de esta pausa;
 *  2. si no, el tope que dio el servidor al abrir la pausa (`limiteMin`);
 *  3. sin ninguno, null: no se inventa un tope.
 * La pantalla de pausa, los relojes de la barra, el aviso de voz y el menú usan esta
 * misma cuenta, así que nunca dicen números distintos.
 */
export function topeDeEstaPausa(p: {
  venceAt?: string | null;
  /** Cuándo arrancó la pausa según la base (mi_pausa.inicio). */
  inicioBase?: string | null;
  /** Cuándo arrancó según esta pantalla (epoch ms). */
  inicioLocal: number;
  limiteMin?: number | null;
}): number | null {
  if (p.venceAt) {
    const v = Date.parse(p.venceAt);
    const ini = p.inicioBase ? Date.parse(p.inicioBase) : NaN;
    // Solo si la pausa de la base es ESTA (al abrir otra, la respuesta vieja aún puede estar).
    if (Number.isFinite(v) && Number.isFinite(ini) && Math.abs(ini - p.inicioLocal) <= 120_000) {
      return Math.max(0, (v - p.inicioLocal) / 60_000);
    }
  }
  return p.limiteMin ?? null;
}

/** Segundos que le quedan (NEGATIVO si se pasó), o null sin tope. */
export function restanteDePausa(topeMin: number | null, transcurridoSeg: number): number | null {
  return topeMin == null ? null : Math.round(topeMin * 60 - transcurridoSeg);
}

/** Minutos redondos para mostrar («Te quedan 7 min», «Te pasaste 3 min»). */
export function minutosDe(seg: number): number {
  return Math.max(0, Math.ceil(Math.abs(seg) / 60));
}
