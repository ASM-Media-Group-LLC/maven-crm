// REPORTES DE HORAS (planilla, pieza 5; copiado de Hubstaff, docs/horarios-y-horas.md §23).
// De los datos que da la base (reporte_horas) a la tabla que se ve, se exporta y se
// envía. Sin nada de Deno ni del navegador: lo usan igual la pantalla y el correo
// programado, así el archivo que llega es el mismo que se ve.

export type TipoReporte = "totales" | "debe" | "actividad";
export type Agrupar = "dia" | "persona";

export interface PersonaReporte {
  user_id: string; nombre: string; avatar_url?: string | null;
  tipo: "hora" | "fijo" | null; monto: number | null; moneda: string | null;
}
export interface DiaReporte {
  user_id: string; dia: string; seg: number; extra_seg: number; a_mano_seg: number;
  estado: string | null; entrada: string | null; salida: string | null;
  trabajo_seg: number; pausa_seg: number; descuento_seg: number; tarde_min: number;
  tarifa: number | null; moneda: string | null; valor: number | null;
}
export interface DatosReporte {
  desde: string; hasta: string; gestor: boolean;
  extra: { modo: "no" | "dia" | "semana"; desde_h: number; factor: number };
  personas: PersonaReporte[]; dias: DiaReporte[];
}

/** Una celda: lo que se lee y, si es un número, su valor para sumar en Excel. */
export interface Celda { t: string; n?: number }
export interface Columna { k: string; etq: string; num?: boolean }
export interface FilaTabla { k: string; grupo?: boolean; celdas: Celda[] }
export interface NumeroGrande { k: string; etq: string; valor: string; sub?: string }
export interface Barra { k: string; etq: string; seg: number }
export interface TablaReporte {
  columnas: Columna[]; filas: FilaTabla[]; totales: Celda[] | null;
  numeros: NumeroGrande[]; barras: Barra[];
}

/** Los textos fijos de la tabla. La pantalla pasa los de su idioma; el correo, español. */
export interface TextosReporte {
  persona: string; dia: string; normales: string; extra: string; total: string; tarifa: string; monto: string;
  entrada: string; salida: string; trabajado: string; pausa: string; aMano: string; aPagar: string; tardanza: string;
  totalFila: string; sueldoFijo: string; porHora: string;
  nPersonas: string; nHoras: string; nPromedio: string; nPausa: string; nMonto: string; nAMano: string; nTardes: string;
  subFaltas: string;
}
export const TEXTOS_ES: TextosReporte = {
  persona: "Persona", dia: "Día", normales: "Horas normales", extra: "Horas extra", total: "Horas totales",
  tarifa: "Tarifa", monto: "Monto", entrada: "Entrada", salida: "Salida", trabajado: "Trabajado", pausa: "Pausa",
  aMano: "A mano", aPagar: "A pagar", tardanza: "Tardanza", totalFila: "Total", sueldoFijo: "Sueldo fijo",
  porHora: "la hora", nPersonas: "Personas que trabajaron", nHoras: "Horas", nPromedio: "Promedio por persona",
  nPausa: "Pausa", nMonto: "Lo que se debe", nAMano: "Puesto a mano", nTardes: "Tardanzas", subFaltas: "faltas",
};

// ── Cómo se dicen las cosas ───────────────────────────────────────────────────────
/** «7 h 58 min», «45 min», «8 h». Cero es «—» (una celda vacía se lee mejor que «0 min»). */
export function horasDe(seg: number): string {
  const min = Math.round(Math.abs(seg) / 60);
  if (min === 0) return "—";
  const h = Math.floor(min / 60), m = min % 60;
  const t = h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
  return seg < 0 ? `−${t}` : t;
}
const decimales = (seg: number) => Math.round((seg / 3600) * 100) / 100;
const celdaHoras = (seg: number): Celda => ({ t: horasDe(seg), n: decimales(seg) });
const VACIA: Celda = { t: "" };

export function dineroDe(valor: number, moneda: string, idioma = "es"): string {
  const sinCentavos = Number.isInteger(valor) && Math.abs(valor) >= 10_000;
  const n = new Intl.NumberFormat(idioma === "en" ? "en-US" : "es-CO", {
    minimumFractionDigits: sinCentavos ? 0 : 2, maximumFractionDigits: sinCentavos ? 0 : 2,
  }).format(valor);
  return `$${n} ${moneda}`;
}
const redondo = (v: number) => Math.round(v * 100) / 100;

function fechaUtc(f: string): Date {
  const [a, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}
/** «lun 8 dic». */
export function diaCorto(f: string, idioma = "es"): string {
  return new Intl.DateTimeFormat(idioma, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(fechaUtc(f)).replace(/\./g, "").replace(",", "");
}
/** «8» con el día de la semana arriba: para las columnas de «Totales por día». */
function diaDeColumna(f: string, idioma: string): string {
  return new Intl.DateTimeFormat(idioma, { weekday: "short", day: "numeric", timeZone: "UTC" })
    .format(fechaUtc(f)).replace(/\./g, "").replace(",", "");
}
function horaDe(iso: string | null, idioma: string): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat(idioma, { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }).format(new Date(iso));
}
/** Todos los días del rango, uno por uno. */
export function diasDelRango(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  const fin = fechaUtc(hasta).getTime();
  for (let x = fechaUtc(desde); x.getTime() <= fin && dias.length < 100; x = new Date(x.getTime() + 86_400_000)) {
    dias.push(x.toISOString().slice(0, 10));
  }
  return dias;
}

/** Varias monedas no se suman: «$461,00 USD · $1.800.000 COP». */
function montosPorMoneda(dias: DiaReporte[], idioma: string): string {
  const m = new Map<string, number>();
  for (const d of dias) if (d.valor != null && d.moneda) m.set(d.moneda, redondo((m.get(d.moneda) ?? 0) + Number(d.valor)));
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([mon, v]) => dineroDe(v, mon, idioma)).join(" · ");
}
const suma = (dias: DiaReporte[], campo: "seg" | "extra_seg" | "a_mano_seg" | "pausa_seg" | "trabajo_seg") =>
  dias.reduce((s, d) => s + Number(d[campo] ?? 0), 0);

// ── Los tres reportes ─────────────────────────────────────────────────────────────
export interface OpcionesReporte { agrupar?: Agrupar; idioma?: string; ocultas?: string[] }

export function armarReporte(tipo: TipoReporte, datos: DatosReporte, tx: TextosReporte = TEXTOS_ES, op: OpcionesReporte = {}): TablaReporte {
  const idioma = op.idioma ?? "es";
  const nombres = new Map(datos.personas.map((p) => [p.user_id, p]));
  const dias = datos.dias.filter((d) => nombres.has(d.user_id));
  const conTiempo = [...new Set(dias.filter((d) => d.seg > 0).map((d) => d.user_id))];
  const hayExtra = datos.extra.modo !== "no" || dias.some((d) => d.extra_seg > 0);
  const hayMontos = dias.some((d) => d.valor != null) || datos.personas.some((p) => p.tipo != null);
  const total = suma(dias, "seg");

  let t: TablaReporte;
  if (tipo === "totales") t = totalesPorDia(datos, dias, nombres, tx, idioma, hayExtra);
  else if (tipo === "debe") t = loQueSeDebe(dias, nombres, tx, idioma, op.agrupar ?? "dia", hayExtra, hayMontos);
  else t = tiempoYActividad(dias, nombres, tx, idioma, op.agrupar ?? "dia");

  if (tipo === "totales") {
    t.numeros = [
      { k: "personas", etq: tx.nPersonas, valor: String(conTiempo.length) },
      { k: "horas", etq: tx.nHoras, valor: horasDe(total) },
      { k: "promedio", etq: tx.nPromedio, valor: horasDe(conTiempo.length ? total / conTiempo.length : 0) },
      { k: "pausa", etq: tx.nPausa, valor: horasDe(suma(dias, "pausa_seg")) },
    ];
  } else if (tipo === "debe") {
    t.numeros = [
      { k: "horas", etq: tx.nHoras, valor: horasDe(total), sub: hayExtra ? `${tx.extra}: ${horasDe(suma(dias, "extra_seg"))}` : undefined },
      ...(hayMontos ? [{ k: "monto", etq: tx.nMonto, valor: montosPorMoneda(dias, idioma) || "—" }] : []),
    ];
  } else {
    const faltas = dias.filter((d) => d.estado === "falto").length;
    t.numeros = [
      { k: "horas", etq: tx.nHoras, valor: horasDe(total) },
      { k: "mano", etq: tx.nAMano, valor: horasDe(suma(dias, "a_mano_seg")) },
      { k: "tardes", etq: tx.nTardes, valor: String(dias.filter((d) => d.estado === "tarde").length), sub: `${faltas} ${tx.subFaltas}` },
    ];
  }
  return quitarColumnas(t, op.ocultas ?? []);
}

type Nombres = Map<string, PersonaReporte>;
const porNombre = (n: Nombres) => (a: string, b: string) => (n.get(a)?.nombre ?? "").localeCompare(n.get(b)?.nombre ?? "") || a.localeCompare(b);

// 1. Totales por día: una fila por persona y una columna por día. El que sirve para pagar por fuera.
function totalesPorDia(datos: DatosReporte, dias: DiaReporte[], nombres: Nombres, tx: TextosReporte, idioma: string, hayExtra: boolean): TablaReporte {
  const rango = diasDelRango(datos.desde, datos.hasta);
  const cols = rango.length <= 31 ? rango : [];      // un rango largo no cabe día por día: solo los totales
  const columnas: Columna[] = [
    { k: "persona", etq: tx.persona },
    ...cols.map((d) => ({ k: `d:${d}`, etq: diaDeColumna(d, idioma), num: true })),
    { k: "normales", etq: tx.normales, num: true },
    ...(hayExtra ? [{ k: "extra", etq: tx.extra, num: true }] : []),
    { k: "total", etq: tx.total, num: true },
  ];
  const porPersona = new Map<string, DiaReporte[]>();
  for (const d of dias) { const l = porPersona.get(d.user_id) ?? []; l.push(d); porPersona.set(d.user_id, l); }
  const uids = [...porPersona.keys()].filter((u) => suma(porPersona.get(u)!, "seg") > 0).sort(porNombre(nombres));
  const fila = (k: string, nombre: string, ds: DiaReporte[]): Celda[] => {
    const x = suma(ds, "extra_seg"), s = suma(ds, "seg");
    return [
      { t: nombre },
      ...cols.map((d) => celdaHoras(ds.filter((y) => y.dia === d).reduce((a, y) => a + y.seg, 0))),
      celdaHoras(s - x), ...(hayExtra ? [celdaHoras(x)] : []), celdaHoras(s),
    ];
  };
  const filas = uids.map((u) => ({ k: u, celdas: fila(u, nombres.get(u)?.nombre ?? "—", porPersona.get(u)!) }));
  const deLosQueSalen = dias.filter((d) => uids.includes(d.user_id));
  return {
    columnas, filas, totales: filas.length ? fila("total", tx.totalFila, deLosQueSalen) : null, numeros: [],
    barras: uids.map((u) => ({ k: u, etq: nombres.get(u)?.nombre ?? "—", seg: suma(porPersona.get(u)!, "seg") }))
      .sort((a, b) => b.seg - a.seg).slice(0, 12),
  };
}

function tarifaDe(d: DiaReporte | undefined, p: PersonaReporte | undefined, tx: TextosReporte, idioma: string): Celda {
  if (d?.tarifa != null && d.moneda) return { t: `${dineroDe(Number(d.tarifa), d.moneda, idioma)} ${tx.porHora}`, n: Number(d.tarifa) };
  if (p?.tipo === "fijo") return { t: tx.sueldoFijo };
  if (p?.tipo === "hora" && p.monto != null && p.moneda) return { t: `${dineroDe(Number(p.monto), p.moneda, idioma)} ${tx.porHora}`, n: Number(p.monto) };
  return { t: "—" };
}

// 2. Lo que se debe: por día (o por persona), horas normales, extra, totales y monto.
function loQueSeDebe(dias: DiaReporte[], nombres: Nombres, tx: TextosReporte, idioma: string, agrupar: Agrupar, hayExtra: boolean, hayMontos: boolean): TablaReporte {
  const con = dias.filter((d) => d.seg > 0);
  const columnas: Columna[] = [
    { k: "persona", etq: agrupar === "dia" ? tx.persona : tx.dia },
    ...(hayMontos ? [{ k: "tarifa", etq: tx.tarifa }] : []),
    { k: "normales", etq: tx.normales, num: true },
    ...(hayExtra ? [{ k: "extra", etq: tx.extra, num: true }] : []),
    { k: "total", etq: tx.total, num: true },
    ...(hayMontos ? [{ k: "monto", etq: tx.monto, num: true }] : []),
  ];
  const medidas = (ds: DiaReporte[], tarifa: Celda, etq: string): Celda[] => {
    const x = suma(ds, "extra_seg"), s = suma(ds, "seg");
    const unaMoneda = new Set(ds.filter((d) => d.valor != null).map((d) => d.moneda)).size === 1;
    const monto = montosPorMoneda(ds, idioma);
    return [
      { t: etq }, ...(hayMontos ? [tarifa] : []), celdaHoras(s - x), ...(hayExtra ? [celdaHoras(x)] : []), celdaHoras(s),
      ...(hayMontos ? [monto ? { t: monto, ...(unaMoneda ? { n: redondo(ds.reduce((a, d) => a + Number(d.valor ?? 0), 0)) } : {}) } : { t: "—" }] : []),
    ];
  };
  const filas: FilaTabla[] = [];
  for (const [clave, ds] of agrupados(con, agrupar, nombres)) {
    const titulo = agrupar === "dia" ? diaCorto(clave, idioma) : (nombres.get(clave)?.nombre ?? "—");
    filas.push({ k: `g:${clave}`, grupo: true, celdas: medidas(ds, agrupar === "persona" ? tarifaDe(undefined, nombres.get(clave), tx, idioma) : VACIA, titulo) });
    for (const d of ds) {
      const etq = agrupar === "dia" ? (nombres.get(d.user_id)?.nombre ?? "—") : diaCorto(d.dia, idioma);
      filas.push({ k: `${d.user_id}:${d.dia}`, celdas: medidas([d], tarifaDe(d, nombres.get(d.user_id), tx, idioma), etq) });
    }
  }
  return { columnas, filas, totales: con.length ? medidas(con, VACIA, tx.totalFila) : null, numeros: [], barras: barrasPorDia(con, idioma) };
}

// 3. Tiempo y actividad: cuándo entró y salió, lo trabajado, la pausa, lo puesto a mano y lo que se paga.
function tiempoYActividad(dias: DiaReporte[], nombres: Nombres, tx: TextosReporte, idioma: string, agrupar: Agrupar): TablaReporte {
  const columnas: Columna[] = [
    { k: "persona", etq: agrupar === "dia" ? tx.persona : tx.dia },
    { k: "entrada", etq: tx.entrada }, { k: "salida", etq: tx.salida },
    { k: "trabajado", etq: tx.trabajado, num: true }, { k: "pausa", etq: tx.pausa, num: true },
    { k: "mano", etq: tx.aMano, num: true }, { k: "pagar", etq: tx.aPagar, num: true },
    { k: "tardanza", etq: tx.tardanza, num: true },
  ];
  const tarde = (min: number): Celda => (min > 0 ? { t: horasDe(min * 60), n: min } : { t: "—", n: 0 });
  const medidas = (ds: DiaReporte[], etq: string, uno?: DiaReporte): Celda[] => [
    { t: etq },
    uno ? { t: horaDe(uno.entrada, idioma) } : VACIA, uno ? { t: horaDe(uno.salida, idioma) } : VACIA,
    celdaHoras(suma(ds, "trabajo_seg")), celdaHoras(suma(ds, "pausa_seg")), celdaHoras(suma(ds, "a_mano_seg")),
    celdaHoras(suma(ds, "seg")), tarde(ds.reduce((a, d) => a + Number(d.tarde_min ?? 0), 0)),
  ];
  const filas: FilaTabla[] = [];
  for (const [clave, ds] of agrupados(dias, agrupar, nombres)) {
    filas.push({ k: `g:${clave}`, grupo: true, celdas: medidas(ds, agrupar === "dia" ? diaCorto(clave, idioma) : (nombres.get(clave)?.nombre ?? "—")) });
    for (const d of ds) {
      filas.push({ k: `${d.user_id}:${d.dia}`, celdas: medidas([d], agrupar === "dia" ? (nombres.get(d.user_id)?.nombre ?? "—") : diaCorto(d.dia, idioma), d) });
    }
  }
  return { columnas, filas, totales: dias.length ? medidas(dias, tx.totalFila) : null, numeros: [], barras: barrasPorDia(dias, idioma) };
}

function agrupados(dias: DiaReporte[], agrupar: Agrupar, nombres: Nombres): Array<[string, DiaReporte[]]> {
  const m = new Map<string, DiaReporte[]>();
  for (const d of dias) { const k = agrupar === "dia" ? d.dia : d.user_id; const l = m.get(k) ?? []; l.push(d); m.set(k, l); }
  const orden = porNombre(nombres);
  const claves = [...m.keys()].sort(agrupar === "dia" ? (a, b) => a.localeCompare(b) : orden);
  return claves.map((k) => [k, m.get(k)!.slice().sort((a, b) => (agrupar === "dia" ? orden(a.user_id, b.user_id) : a.dia.localeCompare(b.dia)))]);
}
function barrasPorDia(dias: DiaReporte[], idioma: string): Barra[] {
  const m = new Map<string, number>();
  for (const d of dias) m.set(d.dia, (m.get(d.dia) ?? 0) + d.seg);
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([dia, seg]) => ({ k: dia, etq: diaCorto(dia, idioma), seg }));
}

/** «Columnas»: esconder las que la persona apagó (la primera nunca se esconde). */
export function quitarColumnas(t: TablaReporte, ocultas: string[]): TablaReporte {
  if (!ocultas.length) return t;
  const quedan = t.columnas.map((c, i) => i === 0 || !ocultas.includes(c.k));
  const corta = <X,>(l: X[]) => l.filter((_, i) => quedan[i]);
  return { ...t, columnas: corta(t.columnas), filas: t.filas.map((f) => ({ ...f, celdas: corta(f.celdas) })), totales: t.totales ? corta(t.totales) : null };
}

// ── Exportar ──────────────────────────────────────────────────────────────────────
/** Lo que va en un archivo: las horas como número (7.97) para poder sumarlas; lo demás, como se lee. */
export function aMatriz(t: TablaReporte): Array<Array<string | number>> {
  const linea = (cs: Celda[]) => cs.map((c, i) => (t.columnas[i]?.num && c.n != null ? c.n : c.t));
  return [t.columnas.map((c) => c.etq), ...t.filas.map((f) => linea(f.celdas)), ...(t.totales ? [linea(t.totales)] : [])];
}
/** CSV que Excel abre bien (con marca de orden de bytes y comillas donde hacen falta). */
export function aCsv(t: TablaReporte): string {
  const celda = (v: string | number) => {
    const s = String(v);
    // Una celda que empieza con = + - @ no debe ejecutarse como fórmula al abrirla.
    const seguro = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
  };
  return "﻿" + aMatriz(t).map((l) => l.map(celda).join(",")).join("\r\n") + "\r\n";
}
/** «totales-por-dia_2026-12-01_2026-12-07». */
export function nombreDeArchivo(tipo: TipoReporte, desde: string, hasta: string): string {
  const base = tipo === "totales" ? "totales-por-dia" : tipo === "debe" ? "lo-que-se-debe" : "tiempo-y-actividad";
  return `${base}_${desde}_${hasta}`;
}

/** jsPDF no tiene el signo «−» en su letra de fábrica: en el PDF va el guion. */
export const paraPdf = (s: string) => s.replace(/\u2212/g, "-");

// ── Destinatarios ─────────────────────────────────────────────────────────────────
const CORREO = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
/** De una lista (o un texto con comas) a correos limpios y sin repetir; null si alguno está mal o no hay de 1 a 20. */
export function correosValidos(v: unknown): string[] | null {
  const crudos = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : [];
  const limpios = [...new Set(crudos.map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  if (limpios.length < 1 || limpios.length > 20 || limpios.some((c) => !CORREO.test(c))) return null;
  return limpios;
}
