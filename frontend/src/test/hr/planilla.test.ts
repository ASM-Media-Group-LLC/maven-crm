import { describe, expect, it } from "vitest";
import {
  agruparUnicos, cuadra, cuotaFija, sumaDePartes,
  dinero, etiquetaDia, etiquetaPeriodo, frenoDelPaso, horasHumanas, leerMonto, lineasQueFrenan, periodoAnterior, periodoDe,
  periodoSiguiente, siguientePaso, totalesPorMoneda, type LineaPlanilla, type PlanillaVista,
} from "@/lib/planilla";

const linea = (x: Partial<LineaPlanilla>): LineaPlanilla => ({
  user_id: "u", nombre: "X", tipo: "hora", monto: 4, moneda: "USD", horas_seg: 3600, dias: 1, tardes: 0, faltas: 0,
  total: 4, partes: [], falta: null, ...x,
});
const vista = (x: Partial<PlanillaVista>): PlanillaVista => ({
  desde: "2026-11-01", hasta: "2026-11-15", estado: "abierta", terminado: true, pagada_fecha: null, pagada_nota: null, lineas: [], ...x,
});

describe("planilla: períodos", () => {
  it("dos veces al mes: 1–15 y 16–fin de mes", () => {
    expect(periodoDe("2026-12-08", "quincenal")).toEqual({ desde: "2026-12-01", hasta: "2026-12-15" });
    expect(periodoDe("2026-12-16", "quincenal")).toEqual({ desde: "2026-12-16", hasta: "2026-12-31" });
    expect(periodoDe("2027-02-20", "quincenal")).toEqual({ desde: "2027-02-16", hasta: "2027-02-28" });
  });
  it("mensual: el mes entero, también febrero bisiesto", () => {
    expect(periodoDe("2028-02-10", "mensual")).toEqual({ desde: "2028-02-01", hasta: "2028-02-29" });
  });
  it("semanal: de lunes a domingo, cruzando el año", () => {
    expect(periodoDe("2026-12-08", "semanal")).toEqual({ desde: "2026-12-07", hasta: "2026-12-13" });
    expect(periodoDe("2027-01-01", "semanal")).toEqual({ desde: "2026-12-28", hasta: "2027-01-03" });
    expect(periodoDe("2026-12-13", "semanal")).toEqual({ desde: "2026-12-07", hasta: "2026-12-13" });
  });
  it("anterior y siguiente encadenan sin huecos", () => {
    const p = periodoDe("2026-12-08", "quincenal");
    expect(periodoAnterior(p, "quincenal")).toEqual({ desde: "2026-11-16", hasta: "2026-11-30" });
    expect(periodoSiguiente(p, "quincenal")).toEqual({ desde: "2026-12-16", hasta: "2026-12-31" });
    expect(periodoSiguiente(periodoDe("2026-12-20", "mensual"), "mensual")).toEqual({ desde: "2027-01-01", hasta: "2027-01-31" });
  });
  it("la etiqueta se lee como persona", () => {
    expect(etiquetaPeriodo({ desde: "2026-12-01", hasta: "2026-12-15" })).toBe("1 – 15 dic");
    expect(etiquetaPeriodo({ desde: "2026-12-28", hasta: "2027-01-03" })).toBe("28 dic – 3 ene");
    expect(etiquetaDia("2026-12-17")).toBe("17 dic");
    expect(etiquetaDia("2025-12-17", "es", true)).toBe("17 dic 2025");
  });
});

describe("planilla: horas y dinero", () => {
  it("horas humanas, sin «216 h 01»", () => {
    expect(horasHumanas(88 * 3600)).toBe("88 h");
    expect(horasHumanas(7.5 * 3600)).toBe("7 h 30 min");
    expect(horasHumanas(45 * 60)).toBe("45 min");
    expect(horasHumanas(0)).toBe("0 min");
  });
  it("dinero con su moneda; los montos grandes enteros sin centavos", () => {
    expect(dinero(461, "USD")).toBe("$461,00 USD");
    expect(dinero(69.75, "USD")).toBe("$69,75 USD");
    expect(dinero(1800000, "COP")).toBe("$1.800.000 COP");
  });
  it("los totales nunca mezclan monedas", () => {
    const t = totalesPorMoneda([
      linea({ total: 69.75 }), linea({ total: 90 }), linea({ total: 1800000, moneda: "COP", tipo: "fijo" }),
      linea({ total: null, moneda: null, falta: "sin_sueldo" }),
    ]);
    expect(t).toEqual([{ moneda: "COP", total: 1800000, personas: 1 }, { moneda: "USD", total: 159.75, personas: 2 }]);
  });
  it("leer un monto escrito a mano", () => {
    expect(leerMonto("4,50")).toBe(4.5);
    expect(leerMonto("4.50")).toBe(4.5);
    expect(leerMonto("$ 1.800.000")).toBe(1800000);
    expect(leerMonto("1,800,000.50")).toBe(1800000.5);
    expect(leerMonto("1.800")).toBe(1800);
    expect(leerMonto("20")).toBe(20);
    expect(leerMonto("abc")).toBeNull();
    expect(leerMonto("-5")).toBeNull();
    expect(leerMonto("")).toBeNull();
  });
});

describe("planilla: los pasos", () => {
  it("van en orden y el último no tiene siguiente", () => {
    expect(siguientePaso("abierta")).toEqual({ a: "revision", pide: "gestionar" });
    expect(siguientePaso("revision")?.a).toBe("aprobada");
    expect(siguientePaso("aprobada")?.a).toBe("congelada");
    expect(siguientePaso("congelada")).toEqual({ a: "pagada", pide: "aprobar", conFecha: true });
    expect(siguientePaso("pagada")).toBeNull();
  });
  it("quien solo gestiona envía a revisión pero no aprueba", () => {
    const solo = { gestionar: true, aprobar: false };
    expect(frenoDelPaso(vista({ estado: "abierta" }), solo)).toBeNull();
    expect(frenoDelPaso(vista({ estado: "revision" }), solo)).toBe("permiso");
  });
  it("no se aprueba un período que no termina ni con gente sin sueldo", () => {
    const todo = { gestionar: true, aprobar: true };
    expect(frenoDelPaso(vista({ estado: "revision", terminado: false }), todo)).toBe("noTermina");
    const sin = linea({ falta: "sin_sueldo", total: null });
    expect(frenoDelPaso(vista({ estado: "revision", lineas: [sin] }), todo)).toBe("faltanSueldos");
    expect(lineasQueFrenan([sin, linea({ falta: "sin_sueldo", horas_seg: 0 })])).toHaveLength(1);
    expect(frenoDelPaso(vista({ estado: "revision", lineas: [linea({})] }), todo)).toBeNull();
  });
});

describe("planilla: que cuadre", () => {
  const laura = linea({ horas_seg: 46 * 3600, extra_seg: 7200, total: 231.5, partes: [
    { que: "horas", seg: 44 * 3600, tarifa: 4.5, valor: 198 }, { que: "extra", seg: 7200, tarifa: 4.5, factor: 1.5, valor: 13.5 }, { que: "ajuste", nombre: "Bono", valor: 20 }] });
  it("el total de una línea es la suma de sus partes", () => {
    expect(sumaDePartes(laura)).toBe(231.5);
    expect(cuadra(laura)).toBe(true);
    expect(cuadra({ ...laura, total: 231.49 })).toBe(false);
  });
  it("los centavos no se pierden al sumar (0,1 + 0,2)", () => {
    const l = linea({ total: 0.3, partes: [{ que: "horas", valor: 0.1 }, { que: "ajuste", valor: 0.2 }] });
    expect(cuadra(l)).toBe(true);
  });
  it("un descuento mayor que lo ganado queda en cero con su parte «mínimo»", () => {
    const l = linea({ total: 0, partes: [{ que: "horas", valor: 90 }, { que: "ajuste", valor: -500 }, { que: "minimo", valor: 410 }] });
    expect(cuadra(l)).toBe(true);
  });
  it("sin sueldo no hay total que cuadrar", () => {
    expect(cuadra(linea({ total: null, partes: [], falta: "sin_sueldo" }))).toBe(true);
  });
  it("el sueldo fijo es al mes: cada período paga su parte (igual que la base)", () => {
    expect(cuotaFija(3600000, "mensual")).toBe(3600000);
    expect(cuotaFija(3600000, "quincenal")).toBe(1800000);
    expect(cuotaFija(2600, "semanal")).toBe(600);
    // 24 quincenas o 52 semanas dan el año entero (salvo centavos de redondeo).
    expect(cuotaFija(1000, "quincenal") * 24).toBe(12000);
    expect(Math.abs(cuotaFija(1000, "semanal") * 52 - 12000)).toBeLessThan(0.3);
  });
  it("el total del período por moneda es la suma de las líneas de esa moneda", () => {
    const ls = [laura, linea({ total: 190 }), linea({ total: 1800000, moneda: "COP" }), linea({ total: 1900000, moneda: "COP" }), linea({ total: null, moneda: null })];
    const t = totalesPorMoneda(ls);
    for (const x of t) expect(x.total).toBe(ls.filter((l) => l.moneda === x.moneda).reduce((s, l) => s + Number(l.total), 0));
    expect(t.reduce((s, x) => s + x.personas, 0)).toBe(4);
  });
  it("un pago único a varias personas se ve como uno, con su suma", () => {
    const g = agruparUnicos([
      { id: "1", persona: "Laura", monto: 30, moneda: "USD", fecha: "2026-12-02", nota: "Bono por meta" },
      { id: "2", persona: "Andrés", monto: 30, moneda: "USD", fecha: "2026-12-02", nota: "Bono por meta" },
      { id: "3", persona: "Camila", monto: 50000, moneda: "COP", fecha: "2026-12-05", nota: "Viáticos" },
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]).toMatchObject({ nota: "Viáticos", total: 50000, personas: ["Camila"] });
    expect(g[1]).toMatchObject({ nota: "Bono por meta", total: 60, personas: ["Laura", "Andrés"] });
  });
});
