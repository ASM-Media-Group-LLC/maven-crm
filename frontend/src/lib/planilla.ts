// PLANILLA (Alvaro, 08/12/2026; docs/horarios-y-horas.md §3.4 y §12–16). Las cuentas
// de pantalla que no tocan la base: qué período toca, cómo se dicen las horas y el
// dinero, y qué paso sigue. La base (planilla_*) hace cumplir todo lo demás.

export type Frecuencia = "semanal" | "catorcenal" | "quincenal" | "mensual";
/** Del menos al más espaciado; así se ofrecen en pantalla. */
export const FRECUENCIAS: Frecuencia[] = ["semanal", "catorcenal", "quincenal", "mensual"];
export type Estado = "abierta" | "revision" | "aprobada" | "congelada" | "pagada";
export type TipoSueldo = "hora" | "fijo";
export type Falta = "sin_sueldo" | "sueldo_empieza_despues" | "dos_monedas";

export interface Periodo { desde: string; hasta: string }

/** Una parte del total de una persona. La suma de los `valor` ES el total. */
export interface ParteLinea {
  que: "horas" | "extra" | "doble" | "feriado_trabajado" | "feriado" | "sobre_limite" | "ausencia" | "ausencia_no_pagada" | "fijo" | "falta_fijo" | "ajuste" | "minimo";
  seg?: number; tarifa?: number; factor?: number; dias?: number; nombre?: string; pct?: number; id?: string; valor: number;
}
export interface LineaPlanilla {
  user_id: string; nombre: string;
  tipo: TipoSueldo | null; monto: number | null; moneda: string | null;
  horas_seg: number; dias: number; tardes: number; faltas: number; extra_seg?: number;
  total: number | null; partes: ParteLinea[]; falta: Falta | null;
  /** Pieza 6: pagado por persona (solo en la foto de un período ya aprobado). */
  pagada_at?: string | null; pagada_fecha?: string | null; pagada_nota?: string | null;
}
export interface PlanillaVista {
  desde: string; hasta: string; estado: Estado; terminado: boolean;
  pagada_fecha: string | null; pagada_nota: string | null;
  /** Personas a las que ya se les pagaron por horas días de este período. */
  ya_por_horas?: string[];
  /** Aprobada o congelada y sin nadie pagado: quien aprueba la puede reabrir. Si la base
   *  todavía no lo dice (no tiene la pieza), no se ofrece. */
  puedo_reabrir?: boolean;
  lineas: LineaPlanilla[];
}

export type ExtraModo = "no" | "dia" | "semana";
export type Signo = "suma" | "resta";
export type ComoSuma = "monto" | "porcentaje";
export type CuandoSuma = "una" | "cada" | "primera_mes";
export interface SumaPlanilla {
  id: string; user_id: string; persona: string; nombre: string; signo: Signo; como: ComoSuma; monto: number;
  cuando: CuandoSuma; desde: string; hasta: string | null; creado_at: string; por: string | null;
}
export interface TotalMoneda { moneda: string; total: number; personas: number }
export interface PeriodoPagado {
  desde: string; hasta: string; estado: Estado; pagada_fecha: string | null; pagada_nota: string | null;
  por: string | null; personas: number; pagadas?: number; totales: TotalMoneda[];
}
export interface PagoUnico { id: string; user_id?: string; persona?: string; monto: number; moneda: string; fecha: string; nota: string; por?: string | null }
/** Un pago por horas ya anotado (pieza 6). */
export interface PagoPorHoras {
  id: string; user_id?: string; persona?: string; desde: string; hasta: string; horas_seg: number;
  total: number; moneda: string; fecha: string; nota: string | null; por?: string | null; partes?: ParteLinea[];
}
export interface RegistroPagos { periodos: PeriodoPagado[]; unicos: PagoUnico[]; por_horas: PagoPorHoras[] }
/** Lo que se le pagaría por horas a una persona en unas fechas. */
export interface LineaHoras {
  user_id: string; nombre: string; monto: number | null; moneda: string | null; horas_seg: number; extra_seg: number | null;
  total: number; partes: ParteLinea[]; falta: Falta | null; choque: "pago_horas" | "planilla" | null;
}
export interface HorasVista { desde: string; hasta: string; terminado: boolean; puedo_pagar: boolean; lineas: LineaHoras[] }
export interface GrupoFrecuencia { frecuencia: Frecuencia; personas: number; es_empresa: boolean }
export interface FrecuenciasLista {
  empresa: Frecuencia; puedo_cambiar: boolean; grupos: GrupoFrecuencia[];
  personas: Array<{ user_id: string; nombre: string; avatar_url: string | null; frecuencia: Frecuencia }>;
}
export interface ReciboMio { desde: string; hasta: string; estado: Estado; pagada_fecha: string | null; pagada_nota: string | null; linea: LineaPlanilla }
export interface MiPago {
  sueldo: { tipo: TipoSueldo; monto: number; moneda: string; desde: string } | null;
  actual: { desde: string; hasta: string; linea: LineaPlanilla | null };
  recibos: ReciboMio[]; unicos: PagoUnico[]; por_horas: PagoPorHoras[]; frecuencia?: Frecuencia;
}

/** La suma de las partes de una línea, a 2 decimales. */
export const sumaDePartes = (l: Pick<LineaPlanilla, "partes">) => Math.round(l.partes.reduce((s, p) => s + Number(p.valor), 0) * 100) / 100;
/** «Que cuadre»: el total de la línea es la suma de sus partes (o no hay total). */
export const cuadra = (l: LineaPlanilla) => l.total == null || sumaDePartes(l) === Math.round(Number(l.total) * 100) / 100;

/** La parte del sueldo fijo (que es AL MES) que toca a un período. Igual que la base. */
export function cuotaFija(montoMes: number, f: Frecuencia): number {
  const v = f === "mensual" ? montoMes : f === "quincenal" ? montoMes / 2 : f === "catorcenal" ? (montoMes * 12) / 26 : (montoMes * 12) / 52;
  return Math.round(v * 100) / 100;
}

/** Los pagos únicos agrupados: mismo día, misma nota, mismo monto y moneda = un pago a varias personas. */
export function agruparUnicos(unicos: PagoUnico[]): Array<{ clave: string; fecha: string; nota: string; monto: number; moneda: string; por: string | null; personas: string[]; total: number }> {
  const m = new Map<string, { clave: string; fecha: string; nota: string; monto: number; moneda: string; por: string | null; personas: string[]; total: number }>();
  for (const u of unicos) {
    const clave = `${u.fecha}|${u.nota}|${u.monto}|${u.moneda}`;
    const g = m.get(clave) ?? { clave, fecha: u.fecha, nota: u.nota, monto: Number(u.monto), moneda: u.moneda, por: u.por ?? null, personas: [], total: 0 };
    g.personas.push(u.persona ?? "—"); g.total = Math.round((g.total + Number(u.monto)) * 100) / 100;
    m.set(clave, g);
  }
  return [...m.values()].sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export const PASOS: Estado[] = ["abierta", "revision", "aprobada", "congelada", "pagada"];

// ── Fechas (siempre «AAAA-MM-DD», sin zona horaria: son días de calendario) ──────
const p2 = (n: number) => String(n).padStart(2, "0");
const iso = (a: number, m: number, d: number) => `${a}-${p2(m)}-${p2(d)}`;
const partes = (f: string) => f.split("-").map(Number) as [number, number, number];
const finDeMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const sumarDias = (f: string, n: number) => {
  const [a, m, d] = partes(f);
  const x = new Date(Date.UTC(a, m - 1, d + n));
  return iso(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
};

/** El período de pago en el que cae un día. Semanal: de lunes a domingo. Dos veces al
 *  mes: 1–15 y 16–fin de mes. Cada dos semanas: 14 días. Mensual: el mes entero. */
export function periodoDe(dia: string, frecuencia: Frecuencia): Periodo {
  const [a, m, d] = partes(dia);
  if (frecuencia === "mensual") return { desde: iso(a, m, 1), hasta: iso(a, m, finDeMes(a, m)) };
  if (frecuencia === "quincenal") {
    return d <= 15 ? { desde: iso(a, m, 1), hasta: iso(a, m, 15) } : { desde: iso(a, m, 16), hasta: iso(a, m, finDeMes(a, m)) };
  }
  if (frecuencia === "catorcenal") {
    // Cada dos semanas: 14 días de lunes a domingo, contando desde el lunes 5/01/2026 (igual que la base).
    const dias = Math.round((Date.UTC(a, m - 1, d) - Date.UTC(2026, 0, 5)) / 86_400_000);
    const desde14 = sumarDias("2026-01-05", Math.floor(dias / 14) * 14);
    return { desde: desde14, hasta: sumarDias(desde14, 13) };
  }
  const dow = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7; // lunes = 0
  const desde = sumarDias(dia, -dow);
  return { desde, hasta: sumarDias(desde, 6) };
}
export const periodoAnterior = (p: Periodo, f: Frecuencia): Periodo => periodoDe(sumarDias(p.desde, -1), f);
export const periodoSiguiente = (p: Periodo, f: Frecuencia): Periodo => periodoDe(sumarDias(p.hasta, 1), f);

/** Hoy en Bogotá (la zona de la planilla) como «AAAA-MM-DD». */
export function hoyBogota(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/** «1 – 15 dic» · «16 – 30 nov» · «29 dic – 4 ene». */
export function etiquetaPeriodo(p: Periodo, idioma = "es"): string {
  const [a1, m1, d1] = partes(p.desde); const [a2, m2, d2] = partes(p.hasta);
  const mes = (a: number, m: number) => new Intl.DateTimeFormat(idioma, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, 1))).replace(".", "");
  return m1 === m2 && a1 === a2 ? `${d1} – ${d2} ${mes(a2, m2)}` : `${d1} ${mes(a1, m1)} – ${d2} ${mes(a2, m2)}`;
}
/** «15 dic»; con año, «15 dic 2026» (para sueldos e historial, que cruzan años). */
export function etiquetaDia(f: string, idioma = "es", conAnio = false): string {
  const [a, m, d] = partes(f);
  if (!a || !m || !d) return "";
  const t = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, d))).replace(".", "");
  return conAnio ? `${t} ${a}` : t;
}
export const diaDespues = (f: string, n: number) => sumarDias(f, n);

// ── Horas y dinero ─────────────────────────────────────────────────────────────
/** Horas humanas: «88 h», «7 h 30 min», «45 min» (memoria numeros-humanos). */
export function horasHumanas(seg: number): string {
  const min = Math.round(Math.max(0, seg) / 60);
  const h = Math.floor(min / 60), m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Dinero con su moneda: «$461,00 USD», «$1.800.000 COP» (sin centavos si es entero grande). */
export function dinero(valor: number, moneda: string, idioma = "es"): string {
  const sinCentavos = Number.isInteger(valor) && Math.abs(valor) >= 10_000;
  const n = new Intl.NumberFormat(idioma === "en" ? "en-US" : "es-CO", {
    minimumFractionDigits: sinCentavos ? 0 : 2, maximumFractionDigits: sinCentavos ? 0 : 2,
  }).format(valor);
  return `$${n} ${moneda}`;
}

/** Los totales de la planilla, uno por moneda (nunca se suman monedas distintas). */
export function totalesPorMoneda(lineas: LineaPlanilla[]): Array<{ moneda: string; total: number; personas: number }> {
  const m = new Map<string, { total: number; personas: number }>();
  for (const l of lineas) {
    if (l.total == null || !l.moneda) continue;
    const x = m.get(l.moneda) ?? { total: 0, personas: 0 };
    x.total = Math.round((x.total + Number(l.total)) * 100) / 100; x.personas += 1;
    m.set(l.moneda, x);
  }
  return [...m.entries()].map(([moneda, x]) => ({ moneda, ...x })).sort((a, b) => a.moneda.localeCompare(b.moneda));
}

/** Quiénes frenan la aprobación: tienen horas y les falta algo del sueldo. */
export const lineasQueFrenan = (lineas: LineaPlanilla[]) => lineas.filter((l) => l.falta != null && l.horas_seg > 0);

// ── El paso que sigue ──────────────────────────────────────────────────────────
export interface Siguiente { a: Estado; pide: "gestionar" | "aprobar"; conFecha?: boolean }
export function siguientePaso(estado: Estado): Siguiente | null {
  switch (estado) {
    case "abierta": return { a: "revision", pide: "gestionar" };
    case "revision": return { a: "aprobada", pide: "aprobar" };
    case "aprobada": return { a: "congelada", pide: "aprobar" };
    case "congelada": return { a: "pagada", pide: "aprobar", conFecha: true };
    default: return null;
  }
}

/** Por qué no se puede dar el paso ahora (o null si se puede). Lo mismo que revisa la base. */
export function frenoDelPaso(v: PlanillaVista, puedo: { gestionar: boolean; aprobar: boolean }): "permiso" | "noTermina" | "faltanSueldos" | null {
  const s = siguientePaso(v.estado);
  if (!s) return null;
  if (!puedo[s.pide]) return "permiso";
  if (s.a === "aprobada") {
    if (!v.terminado) return "noTermina";
    if (lineasQueFrenan(v.lineas).length > 0) return "faltanSueldos";
  }
  return null;
}

/** ¿Se escribió bien un monto? Acepta «4,50», «4.50», «1.800.000» y «1,800,000.50».
 *  Con coma y punto a la vez, el último es el decimal. Con uno solo: repetido o con
 *  justo 3 cifras detrás es de miles («1.800»); si no, es el decimal. */
export function leerMonto(texto: string): number | null {
  const t = texto.replace(/[\s$]/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const comas = (t.match(/,/g) ?? []).length, puntos = (t.match(/\./g) ?? []).length;
  const ultimo = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  let decimalEn = -1;
  if (comas > 0 && puntos > 0) decimalEn = ultimo;
  else if (comas + puntos === 1 && t.length - ultimo - 1 !== 3) decimalEn = ultimo;
  const entero = (decimalEn >= 0 ? t.slice(0, decimalEn) : t).replace(/[.,]/g, "");
  const dec = decimalEn >= 0 ? t.slice(decimalEn + 1) : "";
  const n = Number(entero + (dec ? "." + dec : ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** ¿A quién le falta que le marquen el pago en un período congelado? */
export const sinPagar = (lineas: LineaPlanilla[]) => lineas.filter((l) => l.total != null && Number(l.total) > 0 && !l.pagada_at);

/** Lo que se puede pagar por horas de una lista: con algo que cobrar, sin choque y con sueldo cargado. */
export const pagablesPorHoras = (lineas: LineaHoras[]) => lineas.filter((l) => l.choque == null && l.falta == null && Number(l.total) > 0);

// ─── Pieza 7 (09/12/2026): horas extra por reglas con nombre (copiado de Hubstaff) ─
export type TipoExtra = "dia" | "semana";
export type EstadoExtra = "activa" | "programada" | "archivada";
export interface ReglaExtra {
  id: string; nombre: string; tipo: TipoExtra; desde_h: number; factor: number; empieza: string; archivada_at: string | null;
  estado: EstadoExtra; alcanza: number;
  posiciones: Array<{ id: string; nombre: string }>; personas: Array<{ user_id: string; nombre: string }>;
}
export interface ExtrasLista {
  puedo_cambiar: boolean; hoy: string; reglas: ReglaExtra[];
  posiciones: Array<{ id: string; nombre: string; personas: number }>;
}
/** El lunes que viene (si hoy es lunes, el de la semana siguiente): así propone Hubstaff el inicio. */
export function lunesSiguiente(hoy: string): string {
  const [a, m, d] = hoy.split("-").map(Number);
  const dow = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7; // lunes = 0
  return sumarDias(hoy, 7 - dow);
}
/** «44» / «8,5»: un número corto, con coma en español. */
export const numeroCorto = (n: number, idioma: string) => String(Math.round(Number(n) * 100) / 100).replace(".", idioma === "en" ? "." : ",");
