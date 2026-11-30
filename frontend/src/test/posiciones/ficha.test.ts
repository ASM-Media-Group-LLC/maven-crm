import { describe, expect, it } from "vitest";
import { chipsDe, type PosicionFicha } from "@/components/posiciones/PestanasFicha";
import { CATALOGO_POSICIONES } from "@/lib/posiciones/catalogo";
import { posiciones } from "@/lib/i18n/posiciones";

// LA FICHA DE CADA POSICIÓN (Alvaro, 30/11/2026).

const sql = Object.values(import.meta.glob("../../../../supabase/migrations/20261130182627_posiciones_ficha.sql", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>)[0] ?? "";

const base: PosicionFicha = { id: "p", nombre: "Chatter", descripcion: null, activa: true, acceso_total: false, checks: {} };

describe("pastillas de la tarjeta", () => {
  it("dicen lo clave y a qué pestaña llevan", () => {
    const c = chipsDe({ ...base, pide_camara: true, pide_pantalla: false, registra_horas: false, solo_navegador: true, debe_cowork: false, tipo_horario: "opciones" });
    expect(c.map((x) => [x.k, x.pestana])).toEqual([
      ["posiciones.ficha.chip.argos", "monitoreo"],
      ["posiciones.ficha.chip.noMarca", "horario"],
      ["posiciones.ficha.chip.opciones", "horario"],
      ["posiciones.ficha.chip.navegador", "monitoreo"],
      ["posiciones.ficha.chip.sinCowork", "monitoreo"],
    ]);
  });
  it("sin datos de monitoreo no inventa «Sin Argos»", () => {
    expect(chipsDe(base)).toEqual([]);
  });
  it("RR. HH., acceso total e inactiva", () => {
    const k = chipsDe({ ...base, activa: false, acceso_total: true, checks: { "N:rrhh.es": true } }).map((x) => x.k);
    expect(k).toEqual(["posiciones.ficha.chip.inactiva", "posiciones.ficha.chip.admin", "posiciones.ficha.chip.rrhh"]);
  });
});

describe("RR. HH. como permiso de la Posición", () => {
  it("está en el catálogo del frontend con su texto", () => {
    const claves = CATALOGO_POSICIONES.flatMap((s) => s.grupos.flatMap((g) => g.filas.flatMap((f) => f.funciones.map((x) => x.clave))));
    expect(claves).toContain("N:rrhh.es");
    expect(posiciones["posiciones.c.es_de_rrhh"].es).toMatch(/RR\. HH\./);
  });
  it("es_rh acepta el nombre viejo o el permiso (nadie pierde nada)", () => {
    expect(sql).toMatch(/lower\(ur\.role\) in \('hhrr','rrhh'\)\)\s*or public\.tiene_funcion\(_uid, 'N:rrhh\.es'\)/);
  });
  it("entra en los catálogos de la base sin reescribirlos a mano", () => {
    for (const f of ["posiciones_funciones_catalogo", "posicion_clave_valida", "posicion_clave_es_mando"]) {
      expect(sql).toContain(`pg_get_functiondef('public.${f}'::regproc)`);
    }
  });
});

describe("deshabilitados y nivel de mando", () => {
  it("quien está deshabilitado no sale en Argos ni en Shift", () => {
    expect(sql).toMatch(/create or replace function public\.argos_vigilables[\s\S]*m\.deshabilitada/);
  });
  it("solo el Dueño cambia el nivel y nunca a Admin", () => {
    expect(sql).toMatch(/posicion_nivel_guardar[\s\S]*tenant_owners[\s\S]*'gerencia', 'supervisor', 'miembro'/);
    expect(sql).toMatch(/if v_admin then raise exception/);
  });
  it("funciones con search_path", () => {
    const definer = sql.match(/security definer(?![^\n]*search_path)[^\n]*\n(?!\s*set search_path)/gi) ?? [];
    expect(definer).toEqual([]);
  });
});
