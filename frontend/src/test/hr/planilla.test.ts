import { describe, expect, it } from "vitest";
import {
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
