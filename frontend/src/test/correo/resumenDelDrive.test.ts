import { describe, it, expect } from "vitest";
import { agruparResumen, armarResumen } from "../../../../supabase/functions/drive-aporte-nas/resumen";

// Alvaro, 08/12/2026: los avisos del Drive llegan en UN correo al día, no uno
// por cada subida. La campana sigue avisando al momento.

const funcion = Object.values(import.meta.glob("../../../../supabase/functions/drive-aporte-nas/index.ts", { query: "?raw", import: "default", eager: true }))[0] as string;
const migracion = Object.values(import.meta.glob("../../../../supabase/migrations/20261209060000_drive_resumen_diario.sql", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("el resumen del Drive", () => {
  const nombres = new Map([["a", "CARLA MARIEL"], ["b", "JESSICA PIRES"]]);
  const filas = [
    { carpeta: "a", quien: "Ana" }, { carpeta: "a", quien: "Ana" }, { carpeta: "a", quien: " Luis " },
    { carpeta: "b", quien: null }, { carpeta: null, quien: "Eva" },
  ];

  it("junta por carpeta: cuántos archivos y quiénes, la más cargada primero", () => {
    expect(agruparResumen(filas, nombres)).toEqual([
      { nombre: "CARLA MARIEL", archivos: 3, quienes: ["Ana", "Luis"] },
      { nombre: "JESSICA PIRES", archivos: 1, quienes: [] },
      { nombre: "Otra carpeta", archivos: 1, quienes: ["Eva"] },
    ]);
  });

  it("un solo correo con el total en el asunto", () => {
    const { subject, html } = armarResumen(agruparResumen(filas, nombres), "https://app.ejemplo");
    expect(subject).toBe("Resumen del Drive de hoy — 5 archivos nuevos en 3 carpetas");
    expect(html).toContain("<b>CARLA MARIEL</b> — 3 archivos");
    expect(html).toContain("<b>JESSICA PIRES</b> — 1 archivo<");
    expect(html).toContain("https://app.ejemplo/oficina/drive");
  });

  it("un nombre con símbolos no rompe el correo", () => {
    const { html } = armarResumen([{ nombre: "A <b> & C", archivos: 1, quienes: ['"x"'] }], "u");
    expect(html).toContain("A &lt;b&gt; &amp; C");
    expect(html).toContain("&quot;x&quot;");
  });
});

describe("cuándo sale", () => {
  it("al aterrizar un archivo ya no sale correo: solo la campana", () => {
    expect(funcion).not.toMatch(/avisarContenidoNuevo/);
    expect(funcion).not.toMatch(/tag: "drive-aporte"/);
    expect(funcion).toMatch(/campana = await avisarCampana\(admin, ganados\)/);
  });

  it("el resumen se reclama con una marca (no sale dos veces) y si falla el envío se suelta", () => {
    expect(funcion).toMatch(/\.update\(\{ correo_resumen_at: marca \}\)\s+\.eq\("en_nas", true\)\.eq\("avisado", true\)\.is\("correo_resumen_at", null\)/);
    expect(funcion).toMatch(/if \(errEnvio\) \{ await soltar\(\); throw/);
    expect(funcion).toMatch(/tag: "drive-resumen"/);
  });

  it("una vez al día, a las 6 p. m. de Bogotá, y lo ya avisado no se repite", () => {
    expect(migracion).toMatch(/'drive-resumen-diario',\s+'0 23 \* \* \*'/);
    expect(migracion).toMatch(/body := '\{"resumen": true\}'::jsonb/);
    expect(migracion).toMatch(/update public\.drive_aportes set correo_resumen_at = now\(\)\s+where correo_resumen_at is null and avisado;/);
  });
});
