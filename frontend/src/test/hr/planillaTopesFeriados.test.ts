import { describe, it, expect } from "vitest";
import { textoDeParte, valorDeParte } from "@/components/hr/PiezasPlanilla";
import migracion from "../../../../supabase/migrations/20261209090000_planilla_limites_extra_feriados.sql?raw";

// PLANILLA pieza 3 (09/12/2026): topes de horas, hora doble y feriados.

const t = ((clave: string, v?: Record<string, unknown>) => `${clave}${v ? JSON.stringify(v) : ""}`) as never;

describe("planilla: las partes nuevas del pago", () => {
  it("cada parte nueva tiene su propio texto (no cae en «mínimo»)", () => {
    for (const que of ["doble", "feriado_trabajado", "feriado", "sobre_limite"] as const) {
      const texto = textoDeParte({ que, seg: 3600, tarifa: 10, factor: 2, nombre: "Navidad", valor: 20 }, "USD", t, "es");
      expect(texto, que).not.toContain("parteMinimo");
    }
    expect(textoDeParte({ que: "feriado", seg: 28800, tarifa: 10, nombre: "Navidad", valor: 80 }, "USD", t, "es")).toContain("Navidad");
  });
  it("lo ganado va sin signo; lo que pasó del tope vale cero", () => {
    expect(valorDeParte({ que: "doble", valor: 20 }, "USD", "es")).not.toMatch(/^[+−]/);
    expect(valorDeParte({ que: "feriado", valor: 80 }, "USD", "es")).not.toMatch(/^[+−]/);
    expect(valorDeParte({ que: "sobre_limite", valor: 0 }, "USD", "es")).toMatch(/0/);
  });
});

describe("planilla pieza 3: guardas de la base", () => {
  const sinComentarios = migracion.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("las tres tablas están cerradas a la app", () => {
    for (const tabla of ["planilla_reglas_mas", "planilla_limites", "planilla_feriados"]) {
      expect(migracion).toContain(`alter table public.${tabla} enable row level security`);
    }
    expect(migracion).toContain("revoke all on public.planilla_reglas_mas, public.planilla_limites, public.planilla_feriados from anon, authenticated");
  });
  it("ninguna función queda abierta a quien no tiene sesión", () => {
    const funciones = [...migracion.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    expect(funciones.length).toBeGreaterThan(8);
    for (const f of new Set(funciones)) expect(migracion, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  });
  it("el tope no toca el reloj, el día guardado ni Argos", () => {
    expect(sinComentarios).not.toMatch(/(update|delete from|insert into)\s+public\.horas_dia\b/);
    for (const prohibido of ["argos_", "horas_cerrar_dia", "turno_del_dia", "vigilar_marcas", "cowork_"]) expect(sinComentarios, prohibido).not.toContain(prohibido);
  });
  it("las horas salen de la hoja de horas (pieza 2), no directo del día guardado", () => {
    expect(sinComentarios).toContain("public.horas_dia_pagables(");
    expect(sinComentarios).not.toMatch(/from public\.horas_dia\b/);
  });
});
