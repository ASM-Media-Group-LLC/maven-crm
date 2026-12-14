import { describe, it, expect } from "vitest";
import { diaConAlgo, duracionDeRango, hojaDelPeriodo, leerDuracion, periodoTerminado, totalesDeHoja } from "@/lib/hojaDeHoras";
import type { DiaDeHoja } from "@/hooks/useHojaDeHoras";
import migracion from "../../../../supabase/migrations/20261209080000_hoja_de_horas.sql?raw";

// HOJA DE HORAS (09/12/2026): las cuentas de pantalla y las guardas de la base.

const dia = (x: Partial<DiaDeHoja>): DiaDeHoja => ({
  dia: "2026-12-01", estado: null, horario_inicio: null, horario_fin: null, entrada: null, salida: null,
  trabajo_seg: 0, pausa_seg: 0, descuento_seg: 0, tarde_min: 0, guardado_seg: 0, ajuste_seg: 0, total_seg: 0, bloqueado: false, ajustes: [], ...x,
});
const ajuste = (estado: "pendiente" | "aprobado" | "negado") => ({
  id: estado, segundos: 3600, desde: null, hasta: null, es_pausa: false, motivo: "Otro", nota: null, estado,
  pedido_por: "u", pedido_por_nombre: "U", creado_at: "", decidido_at: null, decidido_nota: null, decidido_por_nombre: null,
});

describe("hoja de horas: escribir cuánto tiempo", () => {
  it("entiende las formas en que la gente lo escribe", () => {
    expect(leerDuracion("1:30")).toBe(5400);
    expect(leerDuracion("1,5")).toBe(5400);
    expect(leerDuracion("1.5")).toBe(5400);
    expect(leerDuracion("2h")).toBe(7200);
    expect(leerDuracion("2h 15")).toBe(8100);
    expect(leerDuracion("2 h 15 min")).toBe(8100);
    expect(leerDuracion("90m")).toBe(5400);
    expect(leerDuracion("45 min")).toBe(2700);
    expect(leerDuracion(" 3 ")).toBe(10800);
  });
  it("lo que no se entiende, cero, o más de un día: nada", () => {
    for (const malo of ["", "abc", "0", "0:00", "25", "1:75", "-2", "24:01"]) expect(leerDuracion(malo), malo).toBeNull();
    expect(leerDuracion("24")).toBe(86400);
  });
  it("de una hora a otra", () => {
    expect(duracionDeRango("14:00", "16:30")).toBe(9000);
    expect(duracionDeRango("16:00", "14:00")).toBeNull();
    expect(duracionDeRango("16:00", "16:00")).toBeNull();
    expect(duracionDeRango("", "16:00")).toBeNull();
  });
});

describe("hoja de horas: los totales", () => {
  it("suman lo de Maven más lo de a mano, y cuentan tardes, faltas y pedidos", () => {
    const t = totalesDeHoja([
      dia({ estado: "a_tiempo", guardado_seg: 28800, total_seg: 28800 }),
      dia({ estado: "tarde", guardado_seg: 25200, ajuste_seg: 3600, total_seg: 28800, ajustes: [ajuste("aprobado"), ajuste("pendiente")] }),
      dia({ estado: "falto" }),
      dia({}),
    ]);
    expect(t).toEqual({ total_seg: 57600, a_mano_seg: 3600, dias: 2, tardes: 1, faltas: 1, pendientes: 1 });
  });
  it("un día vacío no se muestra; con falta o con un pedido, sí", () => {
    expect(diaConAlgo(dia({}))).toBe(false);
    expect(diaConAlgo(dia({ estado: "falto" }))).toBe(true);
    expect(diaConAlgo(dia({ ajustes: [ajuste("pendiente")] }))).toBe(true);
  });
  it("la hoja enviada es la de ese período exacto, y solo se envía al terminar", () => {
    const h = { hojas: [{ desde: "2026-11-16", hasta: "2026-11-30", estado: "aprobada" as const, enviada_at: "", decidida_at: null, nota: null, decidida_por_nombre: null }] };
    expect(hojaDelPeriodo(h, { desde: "2026-11-16", hasta: "2026-11-30" })?.estado).toBe("aprobada");
    expect(hojaDelPeriodo(h, { desde: "2026-12-01", hasta: "2026-12-15" })).toBeNull();
    expect(periodoTerminado({ desde: "2026-12-01", hasta: "2026-12-15" }, "2026-12-15")).toBe(false);
    expect(periodoTerminado({ desde: "2026-12-01", hasta: "2026-12-15" }, "2026-12-16")).toBe(true);
  });
});

describe("hoja de horas: guardas de la base", () => {
  it("las cuatro tablas están cerradas a la app", () => {
    for (const tabla of ["horas_hojas_config", "horas_motivos", "horas_ajustes", "horas_hojas"]) {
      expect(migracion).toContain(`alter table public.${tabla} enable row level security`);
    }
    expect(migracion).toContain("revoke all on public.horas_hojas_config, public.horas_motivos, public.horas_ajustes, public.horas_hojas from anon, authenticated");
  });
  it("ninguna función queda abierta a quien no tiene sesión", () => {
    const funciones = [...migracion.matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]);
    expect(funciones.length).toBeGreaterThan(10);
    for (const f of new Set(funciones)) expect(migracion, f).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon`));
  });
  it("no toca el día guardado ni la cuenta de Argos", () => {
    const sinComentarios = migracion.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(sinComentarios).not.toMatch(/(update|delete from|insert into)\s+public\.horas_dia\b/);
    expect(sinComentarios).not.toContain("argos_gracia_calculo");
    expect(sinComentarios).not.toMatch(/function public\.horas_cerrar_dia/);
  });
});
