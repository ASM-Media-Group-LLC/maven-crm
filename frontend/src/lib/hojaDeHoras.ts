import type { DiaDeHoja, HojaDeHoras, HojaEnviada } from "@/hooks/useHojaDeHoras";
import type { Periodo } from "@/lib/planilla";

// HOJA DE HORAS: las cuentas de pantalla (la base hace cumplir todo lo demás).

/** «1:30», «1,5», «90m», «2h», «2h 15» → segundos. null si no se entiende o es 0. */
export function leerDuracion(raw: string): number | null {
  const v = raw.trim().toLowerCase().replace(/\s+/g, " ");
  if (!v) return null;
  let min: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(v))) min = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = /^(\d{1,2})\s*h(?:\s*(\d{1,2})\s*(?:m|min)?)?$/.exec(v))) min = Number(m[1]) * 60 + Number(m[2] ?? 0);
  else if ((m = /^(\d{1,3})\s*(?:m|min)$/.exec(v))) min = Number(m[1]);
  else if ((m = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(v))) min = Math.round(Number(`${m[1]}.${m[2] ?? "0"}`) * 60);
  if (min == null || min <= 0 || min > 24 * 60) return null;
  return min * 60;
}

/** De dos horas del día («08:00», «10:30») a segundos; null si no hay rango válido. */
export function duracionDeRango(desde: string, hasta: string): number | null {
  const a = /^(\d{2}):(\d{2})/.exec(desde), b = /^(\d{2}):(\d{2})/.exec(hasta);
  if (!a || !b) return null;
  const s = (Number(b[1]) * 60 + Number(b[2]) - Number(a[1]) * 60 - Number(a[2])) * 60;
  return s > 0 ? s : null;
}

export interface TotalesDeHoja { total_seg: number; a_mano_seg: number; dias: number; tardes: number; faltas: number; pendientes: number }
export function totalesDeHoja(dias: DiaDeHoja[]): TotalesDeHoja {
  const t: TotalesDeHoja = { total_seg: 0, a_mano_seg: 0, dias: 0, tardes: 0, faltas: 0, pendientes: 0 };
  for (const d of dias) {
    t.total_seg += d.total_seg; t.a_mano_seg += d.ajuste_seg;
    if (d.total_seg > 0) t.dias += 1;
    if (d.estado === "tarde") t.tardes += 1;
    if (d.estado === "falto") t.faltas += 1;
    t.pendientes += d.ajustes.filter((a) => a.estado === "pendiente").length;
  }
  return t;
}

/** La hoja enviada de ESE período exacto (si la hay). */
export function hojaDelPeriodo(h: Pick<HojaDeHoras, "hojas">, p: Periodo): HojaEnviada | null {
  return h.hojas.find((x) => x.desde === p.desde && x.hasta === p.hasta) ?? null;
}

/** ¿La persona ya puede enviar la hoja de este período? Solo cuando terminó. */
export function periodoTerminado(p: Periodo, hoy: string): boolean {
  return hoy.localeCompare(p.hasta) > 0;
}

/** Los días que vale la pena mostrar: con horario, con horas, con falta o con algo a mano. */
export const diaConAlgo = (d: DiaDeHoja) => d.estado != null || d.total_seg > 0 || d.ajustes.length > 0;
