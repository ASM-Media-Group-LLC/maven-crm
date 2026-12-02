import { describe, expect, it } from "vitest";
import {
  type FilaPausaEquipo, lunesDeLaSemana, minutosDe, pausaEfectiva, restanteDePausa, seleccionValida, topeDeEstaPausa,
} from "@/lib/pausasEquipo";
import { CATALOGO_POSICIONES } from "@/lib/posiciones/catalogo";

// PAUSAS DEL EQUIPO (02/12/2026): una sola fuente de «cuántos minutos de comida tiene
// esta persona» (persona > Posición > empresa) y una sola cuenta de lo que le queda.

const mods = [
  { id: "m60", nombre: "1 hora", comida_min: 60, bano_min: 10 },
  { id: "m30", nombre: "30 minutos", comida_min: 30, bano_min: 10 },
  { id: "m0", nombre: "Sin pausa", comida_min: 0, bano_min: 0 },
];
const fila = (x: Partial<FilaPausaEquipo> = {}): FilaPausaEquipo => ({
  user_id: "u1", nombre: "Persona", avatar_url: null, posicion: "Marketing",
  posicion_modalidad_id: "m30", posicion_modalidad: "30 minutos", posicion_comida_min: 30, posicion_bano_min: 10,
  persona_modalidad_id: null, persona_comida_min: null, persona_bano_min: null,
  comida_min: 30, bano_min: 10, origen: "puesto", soy_yo: false, ...x,
});

describe("la pausa que le toca: persona > Posición > empresa", () => {
  it("sin elección de RR. HH., la de su Posición", () => {
    expect(pausaEfectiva(fila(), mods)).toEqual({ comida: 30, bano: 10, origen: "posicion", modalidad: "30 minutos" });
  });
  it("la modalidad que eligió RR. HH. gana a la Posición", () => {
    expect(pausaEfectiva(fila({ persona_modalidad_id: "m60" }), mods)).toEqual({ comida: 60, bano: 10, origen: "persona", modalidad: "1 hora" });
  });
  it("minutos propios: lo que falte sale de la Posición", () => {
    expect(pausaEfectiva(fila({ persona_comida_min: 45 }), mods)).toEqual({ comida: 45, bano: 10, origen: "minutos", modalidad: null });
  });
  it("sin Posición ni elección: la base de la empresa", () => {
    const f = fila({ posicion_modalidad_id: null, posicion_modalidad: null, posicion_comida_min: null, posicion_bano_min: null });
    expect(pausaEfectiva(f, mods)).toEqual({ comida: 30, bano: 10, origen: "base", modalidad: null });
  });
  it("«Sin pausa» de la Posición es 0, no la base", () => {
    expect(pausaEfectiva(fila({ posicion_modalidad_id: "m0", posicion_comida_min: 0, posicion_bano_min: 0 }), mods).comida).toBe(0);
  });
});

describe("nadie cambia su propia pausa", () => {
  it("la selección descarta a uno mismo y los repetidos", () => {
    const filas = [fila({ user_id: "yo", soy_yo: true }), fila({ user_id: "a" }), fila({ user_id: "b" })];
    expect(seleccionValida(["yo", "a", "a", "b"], filas)).toEqual(["a", "b"]);
  });
});

describe("lo que le queda: una sola cuenta", () => {
  const inicio = Date.parse("2026-12-02T18:12:00Z");
  it("manda el vencimiento de la base (1 hora de comida: a los 53 min le quedan 7)", () => {
    const tope = topeDeEstaPausa({ venceAt: "2026-12-02T19:12:00Z", inicioBase: "2026-12-02T18:12:00Z", inicioLocal: inicio, limiteMin: 30 });
    expect(tope).toBe(60);
    expect(restanteDePausa(tope, 53 * 60)).toBe(7 * 60);
    expect(minutosDe(7 * 60)).toBe(7);
  });
  it("una respuesta vieja de otra pausa no cuenta: usa el tope del servidor", () => {
    expect(topeDeEstaPausa({ venceAt: "2026-12-02T15:00:00Z", inicioBase: "2026-12-02T14:00:00Z", inicioLocal: inicio, limiteMin: 60 })).toBe(60);
  });
  it("sin nada, no inventa un tope", () => {
    expect(topeDeEstaPausa({ inicioLocal: inicio })).toBeNull();
    expect(restanteDePausa(null, 100)).toBeNull();
  });
  it("pasarse da negativo y se dice en minutos redondos", () => {
    expect(restanteDePausa(60, 63 * 60 + 10)).toBe(-190);
    expect(minutosDe(-190)).toBe(4);
  });
});

describe("la semana se recalcula desde el lunes", () => {
  it("miércoles 2/12 → lunes 30/11; domingo 6/12 → lunes 30/11", () => {
    expect(lunesDeLaSemana(new Date(2026, 11, 2)).getDate()).toBe(30);
    expect(lunesDeLaSemana(new Date(2026, 11, 6)).getDate()).toBe(30);
    expect(lunesDeLaSemana(new Date(2026, 10, 30)).getDate()).toBe(30);
  });
});

describe("el permiso y la base", () => {
  const migs = import.meta.glob("../../../../supabase/migrations/20261202210127_pausas_del_equipo.sql", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  const sql = Object.values(migs)[0] ?? "";

  it("el permiso está en Ajustes → Posiciones", () => {
    const claves = CATALOGO_POSICIONES.flatMap((s) => s.grupos.flatMap((g) => g.filas.flatMap((f) => f.funciones.map((x) => x.clave))));
    expect(claves).toContain("N:pausas.equipo");
  });
  it("solo Dueño o N:pausas.equipo, y nadie la suya (en la base)", () => {
    expect(sql).not.toBe("");
    expect(sql).toContain("public.es_dueno((select auth.uid())) or public.tiene_funcion((select auth.uid()), 'N:pausas.equipo')");
    expect(sql).toMatch(/function public\.pausas_equipo_asignar[\s\S]*not public\.puedo_cambiar_pausas_equipo\(\)[\s\S]*\(select auth\.uid\(\)\) = any\(_uids\)/);
    expect(sql).toMatch(/function public\.pausas_excepcion_guardar[\s\S]*_uid = \(select auth\.uid\(\)\)/);
    expect(sql).toContain("revoke insert, update, delete on public.pausas_excepcion_persona from anon, authenticated;");
  });
  it("la elección de la persona entra en argos_pausas_de (la fuente única)", () => {
    expect(sql).toMatch(/function public\.argos_pausas_de\(_uid uuid\)[\s\S]*pausas_modalidades em on em\.id = e\.modalidad_id/);
  });
  it("una pausa doble no se cuenta dos veces", () => {
    expect(sql).toContain("public.pausas_tramos(v_uid, least(v_t.inicio, v_m.inicio), now())");
    expect(sql).toContain("before insert on public.cowork_breaks");
  });
  it("«Descuento» es solo lo que se pasó, la comida no pagada no", () => {
    expect(sql).toContain("greatest(0, v_pausa - least(v_pausa, least(v_bano, coalesce(v_bano_min, 10) * 60)");
  });
});
