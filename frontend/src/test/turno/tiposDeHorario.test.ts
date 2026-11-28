import { describe, expect, it } from "vitest";
import { armarFila, instanteBogota, type EntradaPersona } from "@/lib/turnoTabla";
import { horasValidas, opcionQueCuenta, opcionesValidas, ultimaOpcionDelDia, type OpcionHorario } from "@/lib/tipoHorario";
import { armarHoyDelEquipo, minutosTarde } from "@/lib/llegadas";
import { CATALOGO_POSICIONES } from "@/lib/posiciones/catalogo";
import type { FilaDondeEsta } from "@/hooks/useDondeEsta";

// TIPOS DE HORARIO (Alvaro, 28/11/2026): Fijo (igual que hoy) · Elige entre varios
// (cuenta el horario que YA EMPEZÓ) · Full flexible (nunca tarde ni falta).

const sql = Object.values(import.meta.glob("../../../../supabase/migrations/20261129000000_tipos_de_horario.sql", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>)[0] ?? "";
const edge = Object.values(import.meta.glob("../../../../supabase/functions/detectar-tardanzas/index.ts", {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>)[0] ?? "";

const DIA = "2026-11-28"; // sábado
const h = (hhmm: string, dia = DIA) => instanteBogota(dia, hhmm);
const AM_PM: OpcionHorario[] = [
  { nombre: "AM", entrada: "08:00", salida: "16:00", dias: [0, 1, 2, 3, 4, 5, 6] },
  { nombre: "PM", entrada: "16:00", salida: "00:00", dias: [0, 1, 2, 3, 4, 5, 6] },
];

function persona(p: Partial<EntradaPersona> = {}): EntradaPersona {
  return {
    userId: "u1",
    nombre: "Ana",
    horario: { entrada: "08:00:00", salida: "16:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 30, banoMin: 10 },
    segmentos: [],
    pausas: [],
    avisos: [],
    marcas: [],
    ...p,
  };
}
const conMarca = (hhmm: string, tipo: EntradaPersona["tipoHorario"]) => persona({
  marcas: [{ inicio: h(hhmm), fin: h(hhmm) + 4 * 3_600_000, cierre: "manual" }],
  segmentos: [{ estado: "activo", inicio: h(hhmm), fin: h(hhmm) + 4 * 3_600_000 }],
  tipoHorario: tipo,
});
const FIN = instanteBogota("2026-11-29", "12:00");

describe("el horario que cuenta («el que ya empezó»)", () => {
  it("los ejemplos del dueño: 13:00 → AM 5 h tarde; 15:45 → PM a tiempo; 16:10 → PM 10 min", () => {
    expect(opcionQueCuenta(h("13:00"), AM_PM, 15)?.nombre).toBe("AM");
    expect(opcionQueCuenta(h("15:45"), AM_PM, 15)?.nombre).toBe("PM");
    expect(opcionQueCuenta(h("16:10"), AM_PM, 15)?.nombre).toBe("PM");
  });
  it("antes de todos: el primero del día (temprano, no tarde)", () => {
    expect(opcionQueCuenta(h("06:00"), AM_PM, 15)?.nombre).toBe("AM");
  });
  it("un horario de ayer que no ha terminado también «ya empezó»", () => {
    const noche: OpcionHorario[] = [{ nombre: "Noche", entrada: "22:00", salida: "06:00", dias: [6] }];
    const w = opcionQueCuenta(h("01:00", "2026-11-29"), noche, 15);
    expect(w?.nombre).toBe("Noche");
    expect(w?.dia).toBe(DIA);
  });
  it("sin entrada: el que termina más tarde (la falta se juzga al acabar todos)", () => {
    expect(ultimaOpcionDelDia(DIA, AM_PM)?.nombre).toBe("PM");
  });
  it("valida horarios y horas", () => {
    expect(opcionesValidas(AM_PM)).toBe(true);
    expect(opcionesValidas([{ nombre: "", entrada: "08:00", salida: "16:00", dias: [1] }])).toBe(false);
    expect(opcionesValidas([{ nombre: "X", entrada: "08:00", salida: "08:00", dias: [1] }])).toBe(false);
    expect(opcionesValidas([{ nombre: "X", entrada: "08:00", salida: "16:00", dias: [] }])).toBe(false);
    expect(opcionesValidas([{ nombre: "X", entrada: "24:00", salida: "08:00", dias: [1] }])).toBe(false);
    expect(opcionesValidas([{ nombre: "X", entrada: "16:00", salida: "00:00", dias: [1] }])).toBe(true);
    expect(horasValidas("", 1, 24)).toBeNull();
    expect(horasValidas("8", 1, 24)).toBe(8);
    expect(horasValidas("30", 1, 24)).toBe("mal");
  });
});

describe("Shift según el tipo", () => {
  it("Fijo (o sin tipo) da exactamente lo mismo que antes", () => {
    const antes = armarFila(DIA, conMarca("08:20", undefined), FIN);
    const fijo = armarFila(DIA, conMarca("08:20", { tipo: "fijo", opciones: AM_PM, minutosAntes: 15 }), FIN);
    expect(fijo).toEqual(antes);
    expect(antes.tardeMin).toBe(20);
  });
  it("Full flexible: nunca tarde ni «no vino», sin horario", () => {
    const f = armarFila(DIA, conMarca("13:00", { tipo: "libre", opciones: [], minutosAntes: 15 }), FIN);
    expect(f.tipoHorario).toBe("libre");
    expect(f.tardeMin).toBeNull();
    expect(f.noVino).toBe(false);
    expect(f.entrada).toBeNull();
    const nada = armarFila(DIA, persona({ tipoHorario: { tipo: "libre", opciones: [], minutosAntes: 15 } }), FIN);
    expect(nada.noVino).toBe(false);
  });
  it("Elige entre varios: tarde contra el horario que contó, con su tolerancia", () => {
    const tipo = { tipo: "opciones" as const, opciones: AM_PM, minutosAntes: 15 };
    expect(armarFila(DIA, conMarca("13:00", tipo), FIN)).toMatchObject({ opcionNombre: "AM", tardeMin: 300 });
    expect(armarFila(DIA, conMarca("15:45", tipo), FIN)).toMatchObject({ opcionNombre: "PM", tardeMin: null });
    expect(armarFila(DIA, conMarca("16:05", tipo), FIN)).toMatchObject({ opcionNombre: "PM", tardeMin: null });
    expect(armarFila(DIA, conMarca("16:10", tipo), FIN)).toMatchObject({ opcionNombre: "PM", tardeMin: 10 });
  });
  it("Elige entre varios: «no vino» solo cuando ya acabaron todos", () => {
    const p = persona({ tipoHorario: { tipo: "opciones", opciones: AM_PM, minutosAntes: 15 } });
    expect(armarFila(DIA, p, h("17:00")).noVino).toBe(false);
    expect(armarFila(DIA, p, FIN).noVino).toBe(true);
  });
});

describe("tolerancia de la empresa y tablero del inicio", () => {
  it("la tolerancia por defecto sigue siendo 5; la empresa puede poner otra", () => {
    const llego = new Date(h("08:10")).toISOString();
    expect(minutosTarde("08:00", llego)).toBe(10);
    expect(minutosTarde("08:00", llego, 20)).toBeNull();
  });
  it("a quien no es Fijo no se le cuenta tarde ni falta en el inicio", () => {
    const fila = (id: string): FilaDondeEsta => ({ user_id: id, nombre: id, equipo: null, entrada: "08:00:00", salida: "16:00:00", estado: "no_ha_entrado", estado_desde: null } as unknown as FilaDondeEsta);
    const llegadas = new Map([["a", new Date(h("09:00")).toISOString()]]);
    const r = armarHoyDelEquipo([fila("a"), fila("b")], llegadas, new Map(), null, 600, { flexibles: new Set(["a", "b"]) });
    expect(r.tarde).toEqual([]);
    expect(r.faltan).toEqual([]);
    const fijo = armarHoyDelEquipo([fila("a"), fila("b")], llegadas, new Map(), null, 600);
    expect(fijo.tarde.length).toBe(1);
    expect(fijo.faltan.length).toBe(1);
  });
});

describe("la migración", () => {
  it("se leyó", () => { expect(sql.length).toBeGreaterThan(1000); });
  it("Fijo: turno_del_dia_fijo es la copia y turno_del_dia la usa", () => {
    expect(sql).toMatch(/create or replace function public\.turno_del_dia_fijo/);
    expect(sql).toMatch(/return query select x\.inicio, x\.fin from public\.turno_del_dia_fijo\(_uid, _dia\) x;/);
  });
  it("con varias Posiciones manda la más flexible", () => {
    expect(sql).toMatch(/when 'libre' then 0 when 'opciones' then 1 else 2 end/);
  });
  it("los 15 minutos fijos salen del ajuste de la empresa", () => {
    expect(sql).toMatch(/minutos_antes integer not null default 15/);
    expect(sql).toMatch(/tolerancia_min integer not null default 5/);
    expect(sql).not.toMatch(/now\(\) < v_t\.inicio - interval '15 minutes'/);
  });
  it("el pago se parchea sin tocar a Fijo y se detiene si el texto cambió", () => {
    expect(sql).toMatch(/if v_ajuste <> 0 then a_pagar_seg := greatest\(0, a_pagar_seg \+ v_ajuste\); end if;/);
    expect(sql).toMatch(/raise exception 'argos_gracia_calculo cambió/);
  });
  it("tablas nuevas con RLS y funciones con search_path", () => {
    for (const t of ["horario_tipo_persona", "horario_opciones", "horario_empresa", "horario_revisiones"]) {
      expect(sql).toContain(`alter table public.${t} enable row level security`);
    }
    const definer = sql.match(/security definer(?![^\n]*search_path)[^\n]*\n(?!\s*set search_path)/gi) ?? [];
    expect(definer).toEqual([]);
  });
  it("decidir avisa a la persona con una prioridad válida", () => {
    expect(sql).toMatch(/'horario_revision'[\s\S]*'medium', 'new', 'personal'/);
  });
  it("el permiso nuevo está en el catálogo de la base y del frontend", () => {
    expect(sql).toContain("N:horarios.flexibles");
    const claves = CATALOGO_POSICIONES.flatMap((s) => s.grupos.flatMap((g) => g.filas.flatMap((f) => f.funciones.map((x) => x.clave))));
    expect(claves).toContain("N:horarios.flexibles");
  });
  it("«elige entre varios» sin horarios es Fijo en todos lados (un solo tipo efectivo)", () => {
    expect(sql).toMatch(/create or replace function public\.tipo_horario_crudo/);
    expect(sql).toMatch(/when c\.tipo = 'opciones' and not exists \(select 1 from public\.horario_opciones_de\(_uid\)\) then 'fijo'/);
  });
  it("solo dentro de la propia empresa", () => {
    expect(sql).toMatch(/v_tenant is distinct from public\.current_tenant_id\(\)/);
    expect((sql.match(/m\.user_id = _uid and m\.tenant_id = public\.current_tenant_id\(\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  it("la bandeja lee hasta 14 días y la semana una vez por persona", () => {
    expect(sql).toMatch(/least\(_hasta, _desde \+ 13\)/);
    expect(sql).not.toMatch(/_desde \+ 30/);
    expect(sql).toMatch(/create or replace function public\.horario_raros_horas_rango/);
    expect(sql).toMatch(/maven\.horario_sin_ajuste/);
  });
  it("horas válidas de 00:00 a 23:59", () => {
    expect(sql).toContain("^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$");
  });
  it("el correo de tardanzas salta a quien no es Fijo y usa la tolerancia de la empresa", () => {
    expect(edge).toContain('admin.rpc("horario_no_fijos")');
    expect(edge).toMatch(/if \(noFijo\.has\(p\.id\)\) continue;/);
    expect(edge).toMatch(/tolEmpresa\.get\(tenant\) \?\? 5/);
  });
});
