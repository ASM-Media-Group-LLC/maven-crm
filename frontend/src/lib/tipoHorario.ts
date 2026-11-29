// TIPOS DE HORARIO (Alvaro, 28/11/2026, docs/horario-flexible.md): Fijo (todos
// hoy), «Elige entre varios» (opciones) y «Full flexible» (libre). Regla de oro:
// a quien es Fijo no le cambia nada. Aquí solo hay cuentas puras (se prueban sin
// red); la base hace las mismas en supabase/migrations/20261129023603_tipos_de_horario.sql
// (horario_opcion_de_instante, turno_del_dia).

/** Instante (ms) de «AAAA-MM-DD» + «HH:MM» en Bogotá (UTC−5 todo el año). Igual que
 *  el de lib/turnoTabla.ts (copia para no importarse en círculo). */
function instanteBogota(dia: string, hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return Date.parse(`${dia}T00:00:00-05:00`) + ((h || 0) * 60 + (m || 0)) * 60_000;
}

export type TipoHorario = "fijo" | "opciones" | "libre";
export const TIPOS_HORARIO: TipoHorario[] = ["fijo", "opciones", "libre"];

/** Un horario para elegir: nombre, entrada y salida «HH:MM» y sus días (0 = domingo). */
export interface OpcionHorario {
  id?: string;
  nombre: string;
  entrada: string;
  salida: string;
  dias: number[];
}

export interface TipoHorarioPersona {
  tipo: TipoHorario;
  horasMaxSemana: number | null;
  horasMaxDia: number | null;
  horasMuyTarde: number | null;
  opciones: OpcionHorario[];
  /** Tolerancia para contar tarde (rol → empresa → 5) y minutos antes para marcar. */
  toleranciaMin: number;
  minutosAntes: number;
}

export interface VentanaOpcion { nombre: string; inicio: number; fin: number; dia: string }

const DIA_MS = 24 * 3_600_000;

/** Día «AAAA-MM-DD» ± n. */
function otroDia(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Día de la semana (0 = domingo) de «AAAA-MM-DD». */
export function diaSemana(dia: string): number {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

/** Las ventanas de los horarios de ese día (cruzan la medianoche si la salida es antes). */
export function ventanasDelDia(dia: string, opciones: OpcionHorario[]): VentanaOpcion[] {
  const dow = diaSemana(dia);
  return opciones
    .filter((o) => o.dias.includes(dow))
    .map((o) => {
      const inicio = instanteBogota(dia, o.entrada);
      let fin = instanteBogota(dia, o.salida);
      if (fin <= inicio) fin += DIA_MS;
      return { nombre: o.nombre, inicio, fin, dia };
    })
    .sort((a, b) => a.inicio - b.inicio);
}

/** Día de Bogotá («AAAA-MM-DD») de un instante. */
function diaBogota(ms: number): string {
  return new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * EL HORARIO QUE CUENTA para una entrada a la hora `t` (Alvaro, 28/11/2026): «el
 * que ya empezó». De los horarios de ese día, el de comienzo más tardío que sea
 * <= t + minutos antes; uno de ayer que todavía no termina también ya empezó.
 * Si entró antes de todos, el primero del día (temprano, no tarde).
 * Ej. 8–16 y 16–24: 13:00 → el de 8 (5 h tarde); 15:45 → el de 16 (a tiempo).
 */
export function opcionQueCuenta(t: number, opciones: OpcionHorario[], minutosAntes: number): VentanaOpcion | null {
  const hoy = diaBogota(t);
  const limite = t + minutosAntes * 60_000;
  const candidatos = [
    ...ventanasDelDia(hoy, opciones).filter((w) => w.inicio <= limite),
    ...ventanasDelDia(otroDia(hoy, -1), opciones).filter((w) => w.fin > t),
    ...ventanasDelDia(otroDia(hoy, 1), opciones).filter((w) => w.inicio <= limite),
  ];
  if (candidatos.length) return candidatos.reduce((a, b) => (b.inicio > a.inicio ? b : a));
  return ventanasDelDia(hoy, opciones)[0] ?? null;
}

/** El horario de un día sin entrada todavía: el que termina más tarde (la falta se
 *  juzga al acabar todos). */
export function ultimaOpcionDelDia(dia: string, opciones: OpcionHorario[]): VentanaOpcion | null {
  const ws = ventanasDelDia(dia, opciones);
  if (!ws.length) return null;
  return ws.reduce((a, b) => (b.fin > a.fin ? b : a));
}

/** «HH:MM» de Bogotá de un instante (para pasarle el horario elegido a armarFila). */
export function hhmmBogota(ms: number): string {
  return new Date(ms - 5 * 3_600_000).toISOString().slice(11, 16);
}

/** Valida una lista de horarios: nombre, entrada y salida distintas, al menos un día. */
export function opcionesValidas(opciones: OpcionHorario[]): boolean {
  // 00:00 a 23:59 (medianoche se escribe 00:00, como en la base).
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  const largoBien = (n: number) => n >= 1 && 40 >= n;
  return 10 >= opciones.length && opciones.every((o) =>
    largoBien(o.nombre.trim().length) &&
    hora.test(o.entrada) && hora.test(o.salida) && o.entrada !== o.salida &&
    o.dias.length > 0 && o.dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6));
}

/** Lo escrito en un campo de horas: vacío = null (sin tope / como su Posición), o un
 *  entero entre `min` y `max`; «mal» si no sirve. */
export function horasValidas(texto: string, min: number, max: number): number | null | "mal" {
  const s = texto.trim();
  if (!s) return null;
  if (!/^\d{1,3}$/.test(s)) return "mal";
  const n = Number(s);
  return n >= min && n <= max ? n : "mal";
}

/** Los tipos de días raros que revisa la bandeja «Revisar flexibles». */
export type TipoRaro = "max_semana" | "max_dia" | "fuera_de_horario" | "segundo_horario" | "tarde" | "sin_pantalla" | "olvido";
export type EstadoRevision = "pendiente" | "bien" | "tarde" | "rechazado";
