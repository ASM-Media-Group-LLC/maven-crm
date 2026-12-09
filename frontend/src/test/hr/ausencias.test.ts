import { describe, it, expect } from "vitest";
import { textoDeParte, valorDeParte } from "@/components/hr/PiezasPlanilla";
import migracion from "../../../../supabase/migrations/20261209100000_ausencias.sql?raw";
import pagina from "../../pages/hr/Ausencias.tsx?raw";

// AUSENCIAS (09/12/2026, planilla pieza 4).

const t = ((clave: string, v?: Record<string, unknown>) => `${clave}${v ? JSON.stringify(v) : ""}`) as never;
const sinComentarios = migracion.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe("ausencias: guardas de la base", () => {
  it("las dos tablas están cerradas a la app", () => {
    for (const tabla of ["ausencias_tipos", "ausencias"]) expect(migracion).toContain(`alter table public.${tabla} enable row level security`);
    expect(migracion).toContain("revoke all on public.ausencias_tipos, public.ausencias from anon, authenticated");
  });
  it("ninguna función queda abierta a quien no tiene sesión", () => {
    const funciones = [...migracion.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    expect(funciones.length).toBeGreaterThan(10);
    for (const f of new Set(funciones)) expect(migracion, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  });
  it("lo único que se ajusta de Argos es una línea en turno_del_dia, y solo si encuentra dónde", () => {
    expect(sinComentarios).toContain("if public.ausencia_cubre(_uid, _dia) then return; end if;");
    expect(sinComentarios).toContain("raise exception 'turno_del_dia cambió");
    expect(sinComentarios).toContain("if position('ausencia_cubre' in def) > 0 then return; end if;");
    expect(sinComentarios).not.toMatch(/create or replace function public\.turno_del_dia\b/);
    for (const prohibido of ["argos_", "horas_cerrar_dia", "vigilar_marcas", "cowork_"]) expect(sinComentarios, prohibido).not.toContain(prohibido);
    expect(sinComentarios).not.toMatch(/(update|delete from|insert into)\s+public\.horas_dia\b/);
  });
  it("solo la ausencia APROBADA y de día completo quita el turno", () => {
    const cubre = sinComentarios.slice(sinComentarios.indexOf("function public.ausencia_cubre"), sinComentarios.indexOf("revoke all on function public.ausencia_cubre"));
    expect(cubre).toContain("a.estado = 'aprobada'");
    expect(cubre).toContain("a.completo");
  });
});

describe("ausencias: pantalla y planilla", () => {
  it("las partes nuevas del pago tienen su texto", () => {
    expect(textoDeParte({ que: "ausencia", nombre: "Vacaciones", dias: 5, seg: 144000, tarifa: 10, valor: 400 }, "USD", t, "es")).toContain("Vacaciones");
    expect(textoDeParte({ que: "ausencia_no_pagada", dias: 3, valor: -360000 }, "COP", t, "es")).toContain("parteAusenciaNoPagada");
    expect(valorDeParte({ que: "ausencia", valor: 400 }, "USD", "es")).not.toMatch(/^[+−]/);
    expect(valorDeParte({ que: "ausencia_no_pagada", valor: -360000 }, "COP", "es")).toMatch(/^−/);
  });
  it("nadie decide la suya desde la pantalla, y solo se cancela lo vigente", () => {
    expect(pagina).toContain('a.estado === "pendiente" && a.puedo_decidir && !a.es_mia');
    expect(pagina).toContain("a.puedo_decidir && !a.es_mia);");
    expect(pagina).toContain('vigente && (a.puedo_decidir || (a.es_mia && a.estado === "pendiente"))');
  });
});
