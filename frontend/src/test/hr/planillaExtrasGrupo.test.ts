import { describe, it, expect } from "vitest";
import { lunesSiguiente, numeroCorto } from "@/lib/planilla";
import { textoDeParte } from "@/components/hr/PiezasPlanilla";
import { resumenRegla } from "@/pages/hr/planilla/ExtrasGrupo";
import migracion from "../../../../supabase/migrations/20261209170000_planilla_horas_extra_por_grupo.sql?raw";

// PLANILLA pieza 7 (09/12/2026): horas extra por reglas con nombre, como Hubstaff.

const t = ((clave: string, v?: Record<string, unknown>) => `${clave}${v ? JSON.stringify(v) : ""}`) as never;

describe("planilla: reglas de horas extra por grupo", () => {
  it("propone empezar el lunes que viene, como Hubstaff", () => {
    expect(lunesSiguiente("2026-12-09")).toBe("2026-12-14"); // miércoles → lunes siguiente
    expect(lunesSiguiente("2026-12-14")).toBe("2026-12-21"); // lunes → el de la semana que viene
    expect(lunesSiguiente("2026-12-13")).toBe("2026-12-14"); // domingo → mañana
  });
  it("los números cortos van con coma en español", () => {
    expect(numeroCorto(1.5, "es")).toBe("1,5");
    expect(numeroCorto(44, "es")).toBe("44");
    expect(numeroCorto(0.5, "en")).toBe("0.5");
  });
  it("el resumen dice si es por día o por semana", () => {
    expect(resumenRegla({ tipo: "semana", desde_h: 44, factor: 2 }, t, "es")).toContain("resumenSemana");
    expect(resumenRegla({ tipo: "dia", desde_h: 9, factor: 1.5 }, t, "es")).toContain("resumenDia");
  });
  it("la parte de extra lleva el nombre de su regla; sin regla, igual que antes", () => {
    expect(textoDeParte({ que: "extra", seg: 3600, tarifa: 10, factor: 2, nombre: "Grupo 44 horas", valor: 20 }, "USD", t, "es")).toMatch(/^Grupo 44 horas · /);
    expect(textoDeParte({ que: "extra", seg: 3600, tarifa: 10, factor: 1.5, valor: 15 }, "USD", t, "es")).toMatch(/^hr\.planilla\.parteExtra/);
  });
});

describe("planilla pieza 7: guardas de la base", () => {
  const sinComentarios = migracion.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("las dos tablas están cerradas a la app", () => {
    for (const tabla of ["planilla_extras", "planilla_extras_gente"]) {
      expect(migracion).toContain(`alter table public.${tabla} enable row level security`);
      expect(migracion).toContain(`revoke all on public.${tabla} from anon, authenticated`);
    }
  });
  it("ninguna función queda abierta a quien no tiene sesión", () => {
    const funciones = [...migracion.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    expect(funciones.length).toBeGreaterThan(5);
    for (const f of new Set(funciones)) expect(migracion, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  });
  it("crear y archivar piden «aprobar»", () => {
    for (const f of ["planilla_extra_poner", "planilla_extra_archivar"]) {
      const cuerpo = migracion.slice(migracion.indexOf(`function public.${f}(`));
      expect(cuerpo.slice(0, cuerpo.indexOf("end $$;")), f).toContain("planilla_puedo('aprobar')");
    }
  });
  it("una persona y una Posición van en una sola regla de cada tipo", () => {
    expect(migracion).toContain("on public.planilla_extras_gente (tenant_id, tipo, user_id) where user_id is not null and activa");
    expect(migracion).toContain("on public.planilla_extras_gente (tenant_id, tipo, posicion_id) where posicion_id is not null and activa");
  });
  it("no toca el reloj, el día guardado, el turno ni Argos", () => {
    expect(sinComentarios).not.toMatch(/(update|delete from|insert into)\s+public\.horas_dia\b/);
    for (const prohibido of ["argos_", "horas_cerrar_dia", "turno_del_dia", "vigilar_marcas", "cowork_"]) expect(sinComentarios, prohibido).not.toContain(prohibido);
  });
});
