import { describe, expect, it } from "vitest";
import {
  aCsv, aHtml, aJson, aMatriz, armarReporte, aTextoSeparado, FORMATOS, correosValidos, diasDe, horasDe, nombreDeArchivo, rangoDe, rangoValido, TEXTOS_ES,
  type DatosReporte, type DiaReporte,
} from "@/lib/reportesHoras";
import { armarCorreo } from "../../../../supabase/functions/reportes-enviar/correo";

import copiaDelFrente from "@/lib/reporteTabla.ts?raw";
import laDeLaFuncion from "../../../../supabase/functions/reportes-enviar/tabla.ts?raw";

// REPORTES DE HORAS (planilla, pieza 5): el armado de las tres tablas, los archivos y los rangos.

const dia = (user_id: string, d: string, h: number, mas: Partial<DiaReporte> = {}): DiaReporte => ({
  user_id, dia: d, seg: h * 3600, extra_seg: 0, a_mano_seg: 0, estado: "a_tiempo", entrada: `${d}T13:00:00Z`, salida: `${d}T22:00:00Z`,
  trabajo_seg: h * 3600, pausa_seg: 1800, descuento_seg: 0, tarde_min: 0, tarifa: null, moneda: null, valor: null, ...mas,
});
const DATOS: DatosReporte = {
  desde: "2026-12-01", hasta: "2026-12-03", gestor: true, extra: { modo: "dia", desde_h: 8, factor: 1.5 },
  personas: [
    { user_id: "a", nombre: "Ana", tipo: "hora", monto: 10, moneda: "USD" },
    { user_id: "b", nombre: "Beto", tipo: "hora", monto: 20000, moneda: "COP" },
    { user_id: "c", nombre: "Caro", tipo: "fijo", monto: 900, moneda: "USD" },
    { user_id: "d", nombre: "Dani", tipo: null, monto: null, moneda: null },
  ],
  dias: [
    dia("a", "2026-12-01", 10, { extra_seg: 7200, tarifa: 10, moneda: "USD", valor: 110 }),
    dia("a", "2026-12-02", 8, { tarifa: 10, moneda: "USD", valor: 80 }),
    dia("b", "2026-12-01", 6.5, { tarifa: 20000, moneda: "COP", valor: 130000, a_mano_seg: 1800 }),
    dia("c", "2026-12-03", 8),
    dia("c", "2026-12-02", 0, { estado: "falto", entrada: null, salida: null, trabajo_seg: 0, pausa_seg: 0 }),
  ],
};
const textos = (cs: Array<{ t: string }>) => cs.map((c) => c.t);

describe("horas en palabras", () => {
  it("nada de «216 h 01»: horas y minutos, o una raya si es cero", () => {
    expect(horasDe(0)).toBe("—");
    expect(horasDe(2700)).toBe("45 min");
    expect(horasDe(8 * 3600)).toBe("8 h");
    expect(horasDe(7 * 3600 + 58 * 60)).toBe("7 h 58 min");
    expect(horasDe(-1800)).toBe("−30 min");
  });
});

describe("Totales por día", () => {
  const t = armarReporte("totales", DATOS);
  it("una fila por persona que trabajó y una columna por día", () => {
    expect(t.columnas.map((c) => c.k)).toEqual(["persona", "d:2026-12-01", "d:2026-12-02", "d:2026-12-03", "normales", "extra", "total"]);
    expect(t.filas.map((f) => f.celdas[0].t)).toEqual(["Ana", "Beto", "Caro"]);
    expect(textos(t.filas[0].celdas)).toEqual(["Ana", "10 h", "8 h", "—", "16 h", "2 h", "18 h"]);
  });
  it("el total es la suma de las filas", () => {
    expect(textos(t.totales!)).toEqual(["Total", "16 h 30 min", "8 h", "8 h", "30 h 30 min", "2 h", "32 h 30 min"]);
    expect(t.numeros.find((n) => n.k === "personas")!.valor).toBe("3");
    expect(t.numeros.find((n) => n.k === "promedio")!.valor).toBe("10 h 50 min");
  });
  it("las barras van de más a menos horas", () => {
    expect(t.barras.map((b) => b.etq)).toEqual(["Ana", "Caro", "Beto"]);
  });
  it("con más de 31 días quedan solo los totales", () => {
    const largo = armarReporte("totales", { ...DATOS, hasta: "2026-01-15", desde: "2025-12-01" });
    expect(largo.columnas.some((c) => c.k.startsWith("d:"))).toBe(false);
  });
  it("«Columnas» esconde las apagadas, nunca la primera", () => {
    const sin = armarReporte("totales", DATOS, TEXTOS_ES, { ocultas: ["extra", "persona"] });
    expect(sin.columnas.map((c) => c.k)).not.toContain("extra");
    expect(sin.columnas[0].k).toBe("persona");
    expect(sin.filas[0].celdas).toHaveLength(sin.columnas.length);
    expect(sin.totales).toHaveLength(sin.columnas.length);
  });
});

describe("Lo que se debe", () => {
  it("por día: el grupo suma a su gente y no mezcla monedas", () => {
    const t = armarReporte("debe", DATOS);
    expect(t.filas[0].grupo).toBe(true);
    expect(textos(t.filas[0].celdas)).toEqual(["mar 1 dic", "", "14 h 30 min", "2 h", "16 h 30 min", "$130.000 COP · $110,00 USD"]);
    expect(t.filas[0].celdas[5].n).toBeUndefined();           // dos monedas: no hay un número que sumar
    expect(textos(t.filas[1].celdas)).toEqual(["Ana", "$10,00 USD la hora", "8 h", "2 h", "10 h", "$110,00 USD"]);
    expect(t.filas[1].celdas[5].n).toBe(110);
  });
  it("el sueldo fijo no tiene monto por día, y la falta sin horas no sale", () => {
    const t = armarReporte("debe", DATOS);
    const caro = t.filas.filter((f) => f.celdas[0].t === "Caro");
    expect(caro).toHaveLength(1);
    expect(textos(caro[0].celdas).slice(1)).toEqual(["Sueldo fijo", "8 h", "—", "8 h", "—"]);
  });
  it("por persona: el grupo es la persona y adentro van sus días", () => {
    const t = armarReporte("debe", DATOS, TEXTOS_ES, { agrupar: "persona" });
    expect(t.filas.filter((f) => f.grupo).map((f) => f.celdas[0].t)).toEqual(["Ana", "Beto", "Caro"]);
    expect(t.filas[1].celdas[0].t).toBe("mar 1 dic");
    expect(t.numeros.find((n) => n.k === "monto")!.valor).toBe("$130.000 COP · $190,00 USD");
  });
  it("quien no ve montos no tiene columnas de tarifa ni de monto", () => {
    const sin: DatosReporte = {
      ...DATOS, gestor: false, personas: DATOS.personas.map((p) => ({ ...p, tipo: null, monto: null, moneda: null })),
      dias: DATOS.dias.map((d) => ({ ...d, tarifa: null, moneda: null, valor: null })),
    };
    const t = armarReporte("debe", sin);
    expect(t.columnas.map((c) => c.k)).toEqual(["persona", "normales", "extra", "total"]);
    expect(t.numeros.some((n) => n.k === "monto")).toBe(false);
  });
});

describe("Tiempo y actividad", () => {
  const t = armarReporte("actividad", DATOS);
  it("trae entrada, salida, lo trabajado, la pausa, lo de a mano y lo que se paga", () => {
    const beto = t.filas.find((f) => f.celdas[0].t === "Beto")!;
    expect(beto.celdas[1].t).toMatch(/8:00/);
    expect(textos(beto.celdas).slice(3)).toEqual(["6 h 30 min", "30 min", "30 min", "6 h 30 min", "—"]);
  });
  it("la falta sale como día y se cuenta arriba", () => {
    expect(t.filas.some((f) => f.k === "c:2026-12-02")).toBe(true);
    expect(t.numeros.find((n) => n.k === "tardes")!.sub).toBe("1 faltas");
  });
});

describe("archivos", () => {
  const t = armarReporte("totales", DATOS);
  it("en el archivo las horas van como número, para poder sumarlas", () => {
    expect(aMatriz(t)[1]).toEqual(["Ana", 10, 8, 0, 16, 2, 18]);
  });
  it("el CSV abre bien en Excel y no ejecuta fórmulas", () => {
    const malo = armarReporte("totales", { ...DATOS, personas: [{ ...DATOS.personas[0], nombre: '=HYPERLINK("x"), S.A.' }, ...DATOS.personas.slice(1)] });
    const csv = aCsv(malo);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x""), S.A."`);
    expect(csv.split("\r\n")[0]).toContain("Persona,");
  });
  it("el nombre del archivo dice qué es y de cuándo", () => {
    expect(nombreDeArchivo("debe", "2026-12-01", "2026-12-07")).toBe("lo-que-se-debe_2026-12-01_2026-12-07");
  });
});

describe("rangos", () => {
  it("los mismos que la base (miércoles 9 dic 2026)", () => {
    expect(rangoDe("esta_semana", "2026-12-09", "quincenal")).toEqual({ desde: "2026-12-07", hasta: "2026-12-09" });
    expect(rangoDe("semana_pasada", "2026-12-09", "quincenal")).toEqual({ desde: "2026-11-30", hasta: "2026-12-06" });
    expect(rangoDe("mes_pasado", "2026-12-09", "quincenal")).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
    expect(rangoDe("periodo_pasado", "2026-12-09", "quincenal")).toEqual({ desde: "2026-11-16", hasta: "2026-11-30" });
    expect(rangoDe("periodo_pasado", "2026-12-09", "semanal")).toEqual({ desde: "2026-11-30", hasta: "2026-12-06" });
    expect(rangoDe("ayer", "2026-12-01", "mensual")).toEqual({ desde: "2026-11-30", hasta: "2026-11-30" });
  });
  it("de 1 a 93 días", () => {
    expect(diasDe({ desde: "2026-12-01", hasta: "2026-12-01" })).toBe(1);
    expect(rangoValido({ desde: "2026-12-02", hasta: "2026-12-01" })).toBe(false);
    expect(rangoValido({ desde: "2026-09-01", hasta: "2026-12-02" })).toBe(true);
    expect(rangoValido({ desde: "2026-09-01", hasta: "2026-12-03" })).toBe(false);
  });
});

describe("el correo", () => {
  it("limpia la lista y rechaza lo mal escrito", () => {
    expect(correosValidos(" Ana@B.co, ana@b.co; luis@b.co ")).toEqual(["ana@b.co", "luis@b.co"]);
    expect(correosValidos("ana@b.co, no-es-correo")).toBeNull();
    expect(correosValidos("")).toBeNull();
    expect(correosValidos(Array.from({ length: 21 }, (_, i) => `p${i}@b.co`))).toBeNull();
  });
  it("lo que escribe la persona no se vuelve código en el correo", () => {
    const c = armarCorreo({ titulo: "Totales por día", desde: "2026-12-01", hasta: "2026-12-07", mensaje: "Hola <b>equipo</b> & cía", tabla: armarReporte("totales", DATOS) });
    expect(c.asunto).toBe("Totales por día — mar 1 dic – lun 7 dic");
    expect(c.html).toContain("Hola &lt;b&gt;equipo&lt;/b&gt; &amp; cía");
    expect(c.html).toContain("32 h 30 min");
  });
});

describe("una sola tabla", () => {
  it("la copia de la pantalla es idéntica a la de la función que envía el correo", () => {
    // El build del frontend no puede leer supabase/: por eso hay dos archivos. Si cambias uno, copia el otro.
    expect(copiaDelFrente).toBe(laDeLaFuncion);
  });
});

describe("todos los formatos (RR. HH.)", () => {
  const t = armarReporte("totales", DATOS);
  const p = { desde: "2026-12-01", hasta: "2026-12-03" };
  it("el menú ofrece Excel, CSV, CSV para Excel en español, PDF, Excel viejo, OpenDocument, texto, JSON y página web", () => {
    expect(FORMATOS).toEqual(["xlsx", "csv", "csv_pc", "pdf", "xls", "ods", "tsv", "json", "html"]);
  });
  it("CSV para Excel en español: punto y coma y coma decimal", () => {
    const l = aTextoSeparado(armarReporte("totales", { ...DATOS, dias: [dia("a", "2026-12-01", 7.5)] }), ";", true).split("\r\n");
    expect(l[0].startsWith("﻿Persona;")).toBe(true);
    expect(l[1]).toBe("Ana;7,5;0;0;7,5;0;7,5");
  });
  it("texto con tabulaciones", () => {
    expect(aTextoSeparado(t, "\t").split("\r\n")[1].split("\t")[0]).toBe("Ana");
  });
  it("JSON: una fila por objeto con el nombre de cada columna, y la de total marcada", () => {
    const j = JSON.parse(aJson(t, "totales", p));
    expect(j.reporte).toBe("totales");
    expect(j.filas[0]).toMatchObject({ grupo: false, Persona: "Ana", "Horas totales": 18 });
    expect(j.filas.at(-1)).toMatchObject({ total: true, Persona: "Total" });
  });
  it("la página web no deja pasar código en los nombres", () => {
    const h = aHtml(armarReporte("totales", { ...DATOS, personas: [{ ...DATOS.personas[0], nombre: "<script>x</script>" }, ...DATOS.personas.slice(1)] }), "Totales", "1 – 3 dic");
    expect(h).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(h).not.toContain("<script>");
  });
});
