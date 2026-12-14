import { describe, it, expect } from "vitest";
import { cuotaFija, pagablesPorHoras, periodoAnterior, periodoDe, periodoSiguiente, sinPagar, FRECUENCIAS, type LineaHoras, type LineaPlanilla } from "@/lib/planilla";
import migracion from "../../../../supabase/migrations/20261209140000_planilla_periodo_pago_moneda.sql?raw";

// PLANILLA pieza 6 (09/12/2026): período por persona, pagar por horas y pagado por persona.

describe("planilla: cada dos semanas", () => {
  it("son 14 días de lunes a domingo, contando desde el lunes 5 de enero de 2026 (igual que la base)", () => {
    expect(periodoDe("2026-01-05", "catorcenal")).toEqual({ desde: "2026-01-05", hasta: "2026-01-18" });
    expect(periodoDe("2026-01-18", "catorcenal")).toEqual({ desde: "2026-01-05", hasta: "2026-01-18" });
    expect(periodoDe("2026-01-19", "catorcenal")).toEqual({ desde: "2026-01-19", hasta: "2026-02-01" });
    expect(periodoDe("2026-01-04", "catorcenal")).toEqual({ desde: "2025-12-22", hasta: "2026-01-04" });
    expect(periodoDe("2026-11-02", "catorcenal")).toEqual({ desde: "2026-10-26", hasta: "2026-11-08" });
  });
  it("anterior y siguiente no se saltan ni repiten días", () => {
    const p = periodoDe("2026-11-02", "catorcenal");
    expect(periodoSiguiente(p, "catorcenal")).toEqual({ desde: "2026-11-09", hasta: "2026-11-22" });
    expect(periodoAnterior(p, "catorcenal")).toEqual({ desde: "2026-10-12", hasta: "2026-10-25" });
  });
  it("las otras frecuencias siguen igual", () => {
    expect(periodoDe("2026-11-10", "quincenal")).toEqual({ desde: "2026-11-01", hasta: "2026-11-15" });
    expect(periodoDe("2026-11-10", "semanal")).toEqual({ desde: "2026-11-09", hasta: "2026-11-15" });
    expect(periodoDe("2026-11-10", "mensual")).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
  });
  it("el sueldo fijo se parte igual que en la base", () => {
    expect(cuotaFija(3600000, "mensual")).toBe(3600000);
    expect(cuotaFija(3600000, "quincenal")).toBe(1800000);
    expect(cuotaFija(3600000, "catorcenal")).toBe(1661538.46);
    expect(cuotaFija(3600000, "semanal")).toBe(830769.23);
  });
  it("se ofrecen las cuatro, de la más corta a la más larga", () => {
    expect(FRECUENCIAS).toEqual(["semanal", "catorcenal", "quincenal", "mensual"]);
  });
});

describe("planilla: a quién falta pagar y a quién se puede pagar por horas", () => {
  const linea = (x: Partial<LineaPlanilla>): LineaPlanilla => ({ user_id: "u", nombre: "N", tipo: "hora", monto: 1, moneda: "USD", horas_seg: 0, dias: 0, tardes: 0, faltas: 0, total: 10, partes: [], falta: null, ...x });
  it("falta pagar a quien tiene algo que cobrar y no está marcado", () => {
    const faltan = sinPagar([linea({ user_id: "a" }), linea({ user_id: "b", pagada_at: "2026-11-16T10:00:00Z" }), linea({ user_id: "c", total: 0 }), linea({ user_id: "d", total: null })]);
    expect(faltan.map((l) => l.user_id)).toEqual(["a"]);
  });
  const horas = (x: Partial<LineaHoras>): LineaHoras => ({ user_id: "u", nombre: "N", monto: 1, moneda: "USD", horas_seg: 3600, extra_seg: 0, total: 10, partes: [], falta: null, choque: null, ...x });
  it("por horas no se paga a quien ya cobró, ya está en planilla, no tiene sueldo o no tiene nada que cobrar", () => {
    const si = pagablesPorHoras([horas({ user_id: "a" }), horas({ user_id: "b", choque: "pago_horas" }), horas({ user_id: "c", choque: "planilla" }),
      horas({ user_id: "d", falta: "sueldo_empieza_despues" }), horas({ user_id: "e", total: 0 })]);
    expect(si.map((l) => l.user_id)).toEqual(["a"]);
  });
});

describe("planilla pieza 6: guardas de la base", () => {
  const sinComentarios = migracion.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("las tablas nuevas están cerradas a la app", () => {
    for (const tabla of ["planilla_frecuencias", "planilla_pagos_horas"]) {
      expect(migracion).toContain(`alter table public.${tabla} enable row level security`);
      expect(migracion).toContain(`revoke all on public.${tabla} from anon, authenticated`);
    }
  });
  it("ninguna función queda abierta a quien no tiene sesión", () => {
    const funciones = [...migracion.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    expect(funciones.length).toBeGreaterThan(12);
    for (const f of new Set(funciones)) expect(migracion, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  });
  it("pagar, quitar un pago, marcar pagado y cambiar el período piden «aprobar»", () => {
    for (const f of ["planilla_horas_pagar", "planilla_horas_quitar", "planilla_linea_pagar", "planilla_frecuencia_poner"]) {
      const cuerpo = migracion.slice(migracion.indexOf(`function public.${f}(`));
      expect(cuerpo.slice(0, cuerpo.indexOf("end $$;")), f).toContain("planilla_puedo('aprobar')");
    }
  });
  it("no toca el reloj, el día guardado, el turno ni Argos", () => {
    expect(sinComentarios).not.toMatch(/(update|delete from|insert into)\s+public\.horas_dia\b/);
    for (const prohibido of ["argos_", "horas_cerrar_dia", "turno_del_dia", "vigilar_marcas", "cowork_"]) expect(sinComentarios, prohibido).not.toContain(prohibido);
  });
  it("no borra pagos: quitar uno lo deja anotado como quitado", () => {
    expect(sinComentarios).not.toMatch(/delete from public\.planilla_pagos_horas/);
    expect(sinComentarios).toContain("quitado_at = now()");
  });
});
