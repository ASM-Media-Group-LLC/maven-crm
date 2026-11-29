// LLEGADAS Y PUNTUALIDAD (Alvaro, 18/11/2026, preguntas y respuestas):
//   · «lo primero que quiero saber es quién llegó tarde, quién llegó, quién va
//     abajo en puntos, quién no está trabajando» → los cuatro atajos del inicio.
//   · Tarde = más de 5 minutos después de su hora de entrada de ese día.
//   · La gráfica de horas totales no decía nada → puntualidad de la semana.
//
// Aquí solo hay cuentas puras (se prueban sin red). Los datos los traen
// hooks/useHoyDelEquipo.ts y hooks/usePuntualidadSemana.ts.

import { tonoDe, type FilaDondeEsta } from "@/hooks/useDondeEsta";
import { a12 } from "@/lib/horaBogota";

/** Minutos de gracia por defecto: llegar 10:05 con entrada 10:00 todavía es a
 *  tiempo. Desde el 28/11/2026 cada empresa pone el suyo (Ajustes → Empresa,
 *  «Minutos de tolerancia para contar tarde»); este es el de quien no puso nada. */
export const TOLERANCIA_TARDE_MIN = 5;

/** Minuto del día (0–1439) en hora de Bogotá de un instante ISO. */
export function minutoBogota(iso: string): number | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const hhmm = new Date(t).toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false });
  const [h, m] = hhmm.split(":").map(Number);
  return (h % 24) * 60 + m;
}

/** Hora de Bogotá de un instante ISO, en am/pm (nunca militar). */
export function horaBogota(iso: string): string {
  return a12(new Date(iso).toLocaleTimeString("en-GB", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false })) ?? "";
}

/** «08:00:00» u «08:00» → minuto del día. */
export function minutoDeHora(hora: string | null | undefined): number | null {
  if (!hora) return null;
  const [h, m] = hora.split(":").map(Number);
  if (!Number.isFinite(h)) return null;
  return h * 60 + (Number.isFinite(m) ? m : 0);
}

/** Minutos tarde (positivo) si pasó la tolerancia; null si llegó a tiempo o no
 *  hay horario. Un turno de noche que «llega» a medianoche no cuenta como tarde
 *  (es la continuación del día anterior). */
export function minutosTarde(entrada: string | null | undefined, llegoIso: string | null | undefined, tolerancia: number = TOLERANCIA_TARDE_MIN): number | null {
  const e = minutoDeHora(entrada);
  if (e == null || !llegoIso) return null;
  const l = minutoBogota(llegoIso);
  if (l == null) return null;
  const dif = l - e;
  return dif > tolerancia ? dif : null;
}

/** ¿Su turno de hoy todavía no empieza? */
export function esMasTarde(entradaMin: number | null, ahoraMin: number): boolean {
  return entradaMin != null && entradaMin > ahoraMin;
}

/** De qué día es un turno (20/11/2026: «un turno que cruza la medianoche es del
 *  día en que empieza»): el día de Bogotá de su marca de entrada, corrido 30 min
 *  para que quien marca a las 11:45 p. m. un turno de las 12:00 a. m. cuente al
 *  día siguiente. */
export function diaDelTurno(inicioIso: string): string {
  return new Date(Date.parse(inicioIso) + 30 * 60_000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

/** CUÁNDO LLEGÓ CADA UNO HOY (20/11/2026: «está todo mezclado, de hoy y de
 *  ayer»). Manda su marca de entrada del turno de hoy (lo mismo que usa Argos).
 *  Quien no marca (los que no están obligados) usa su primera entrada a Cowork,
 *  pero no si es la cola del turno de anoche: tiene que ser desde una hora antes
 *  de su entrada de hoy. */
export function llegadasDeHoy(
  hoy: string,
  marcas: Array<{ user_id: string; inicio: string }>,
  primerIngreso: Map<string, string>,
  entradaDe: (userId: string) => string | null,
): Map<string, string> {
  const m = new Map<string, string>();
  for (const x of marcas) {
    if (diaDelTurno(x.inicio) !== hoy) continue;
    const antes = m.get(x.user_id);
    if (!antes || Date.parse(x.inicio) < Date.parse(antes)) m.set(x.user_id, x.inicio);
  }
  const conMarca = new Set(marcas.filter((x) => diaDelTurno(x.inicio) === hoy).map((x) => x.user_id));
  for (const [uid, iso] of primerIngreso) {
    if (conMarca.has(uid) || m.has(uid)) continue;
    const e = minutoDeHora(entradaDe(uid));
    const l = minutoBogota(iso);
    if (e != null && l != null && l < e - 60) continue; // la cola de anoche
    m.set(uid, iso);
  }
  return m;
}

export interface PersonaDeHoy {
  userId: string;
  nombre: string;
  equipo: string | null;
  /** Hora de entrada de su horario de hoy, «HH:MM». */
  entrada: string | null;
  /** La misma entrada como minuto del día (para saber si su turno ya empezó). */
  entradaMin: number | null;
  /** Salida de su horario de hoy, «HH:MM» (am/pm). */
  salida: string | null;
  /** ¿Su horario está confirmado por RR. HH.? null = no se pudo leer. */
  confirmado: boolean | null;
  /** Primera vez que entró a Cowork hoy (ISO). */
  llegoAt: string | null;
  tardeMin: number | null;
  estado: string;
  estadoDesde: string | null;
  /** Nota del día 0–100 (la misma del expediente), o null si aún no hay. */
  nota: number | null;
}

export interface HoyDelEquipo {
  /** Los que ya entraron hoy, en orden de llegada. */
  llegaron: PersonaDeHoy[];
  /** Los que debían estar y todavía no entran. */
  faltan: PersonaDeHoy[];
  /** Los que tienen turno hoy pero todavía no les toca (20/11/2026): ni faltan ni llegaron. */
  entranMasTarde: PersonaDeHoy[];
  /** Todos los que tienen turno hoy, por hora de entrada (Horarios de hoy). */
  conTurno: PersonaDeHoy[];
  /** Los que hoy no tienen turno (descanso o sin horario). */
  sinTurno: PersonaDeHoy[];
  /** Los que entraron con más de 5 min de retraso, el más tarde primero. */
  tarde: PersonaDeHoy[];
  /** En su turno y no están trabajando: fuera de Cowork, sin pantalla, sin cámara… */
  noTrabajan: PersonaDeHoy[];
  /** Con nota hoy, de la más baja a la más alta. */
  porNota: PersonaDeHoy[];
}

/** Arma los cuatro atajos a partir de dónde está cada uno, la hora a la que
 *  entró cada quien hoy y la nota del día. */
export function armarHoyDelEquipo(
  donde: FilaDondeEsta[],
  llegadas: Map<string, string>,
  notas: Map<string, number | null>,
  /** Quiénes tienen el horario confirmado (19/11/2026). Sin confirmar: ni tarde ni
   *  falta. null = no se pudo leer → se mide como antes. */
  confirmados: Set<string> | null = null,
  /** Minuto del día de ahora en Bogotá (para «entran más tarde»). */
  ahoraMin: number = minutoBogota(new Date().toISOString()) ?? 0,
  /** Tolerancia de la empresa y quiénes no son Fijo (28/11/2026): a ellos ni tarde
   *  ni falta aquí; lo raro de su día se revisa en «Revisar flexibles». */
  extra: { tolerancia?: number; flexibles?: Set<string> | null } = {},
): HoyDelEquipo {
  const tol = extra.tolerancia ?? TOLERANCIA_TARDE_MIN;
  const cuenta = (uid: string) => (!confirmados || confirmados.has(uid)) && !extra.flexibles?.has(uid);
  const personas: PersonaDeHoy[] = donde.map((f) => {
    const llegoAt = llegadas.get(f.user_id) ?? null;
    return {
      userId: f.user_id,
      nombre: f.nombre ?? "—",
      equipo: f.equipo,
      entrada: f.entrada ? a12(f.entrada.slice(0, 5)) : null,
      entradaMin: minutoDeHora(f.entrada),
      salida: f.salida ? a12(f.salida.slice(0, 5)) : null,
      confirmado: confirmados ? confirmados.has(f.user_id) : null,
      llegoAt,
      tardeMin: cuenta(f.user_id) ? minutosTarde(f.entrada, llegoAt, tol) : null,
      estado: f.estado,
      estadoDesde: f.estado_desde,
      nota: notas.get(f.user_id) ?? null,
    };
  });
  const llegaron = personas.filter((p) => p.llegoAt)
    .sort((a, b) => Date.parse(a.llegoAt!) - Date.parse(b.llegoAt!));
  const faltan = personas.filter((p) => !p.llegoAt && p.estado === "no_ha_entrado" && cuenta(p.userId));
  const entranMasTarde = personas
    .filter((p) => !p.llegoAt && p.estado !== "no_ha_entrado" && esMasTarde(p.entradaMin, ahoraMin))
    .sort((a, b) => (a.entradaMin ?? 0) - (b.entradaMin ?? 0));
  const tarde = llegaron.filter((p) => p.tardeMin != null).sort((a, b) => b.tardeMin! - a.tardeMin!);
  // Mismo criterio que Presencia: rojo y naranja en su turno (gris = fuera de turno).
  const noTrabajan = personas.filter((p) => {
    const tono = tonoDe(p.estado);
    return tono === "rojo" || tono === "naranja";
  });
  const porNota = personas.filter((p) => p.nota != null).sort((a, b) => a.nota! - b.nota!);
  const conTurno = personas.filter((p) => p.entradaMin != null).sort((a, b) => (a.entradaMin ?? 0) - (b.entradaMin ?? 0));
  const sinTurno = personas.filter((p) => p.entradaMin == null);
  return { llegaron, faltan, entranMasTarde, conTurno, sinTurno, tarde, noTrabajan, porNota };
}

export interface DiaPuntual {
  dia: string;
  esHoy: boolean;
  /** Cuántos con horario ese día entraron. */
  llegaron: number;
  tarde: Array<{ userId: string; nombre: string; entrada: string; llegoAt: string; tardeMin: number }>;
}

/** Cuenta, día por día, quién entró tarde según su horario de ese día. */
export function contarPuntualidad(
  dias: string[],
  hoy: string,
  filas: Array<{ dia: string; user_id: string; nombre: string | null; primer_ingreso: string | null }>,
  entradaDe: (dia: string, userId: string) => string | null,
  tolerancia: number = TOLERANCIA_TARDE_MIN,
): DiaPuntual[] {
  return dias.map((dia) => {
    const delDia = filas.filter((f) => f.dia?.slice(0, 10) === dia && f.primer_ingreso);
    const tarde: DiaPuntual["tarde"] = [];
    let llegaron = 0;
    for (const f of delDia) {
      const entrada = entradaDe(dia, f.user_id);
      if (!entrada) continue;
      llegaron++;
      const min = minutosTarde(entrada, f.primer_ingreso, tolerancia);
      if (min != null) tarde.push({ userId: f.user_id, nombre: f.nombre ?? "—", entrada: a12(entrada.slice(0, 5)) ?? entrada.slice(0, 5), llegoAt: f.primer_ingreso!, tardeMin: min });
    }
    tarde.sort((a, b) => b.tardeMin - a.tardeMin);
    return { dia, esHoy: dia === hoy, llegaron, tarde };
  });
}
