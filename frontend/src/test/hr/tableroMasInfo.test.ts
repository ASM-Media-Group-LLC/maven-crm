import { describe, expect, it } from "vitest";
import { hr } from "@/lib/i18n/hr";

// EL TABLERO DICE MÁS (Alvaro, 08/12/2026: «cuando me pongo encima me debería dar más
// información; siento que me estás quitando información… y lo de la cámara no me gustó»).
const fuentes = import.meta.glob(["../../components/hr/TurnoTabla.tsx", "../../components/hr/PruebaDelMomento.tsx", "../../pages/hr/HRExpediente.tsx"],
  { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const fuente = (n: string) => Object.entries(fuentes).find(([k]) => k.endsWith(n))![1];

describe("tablero de la persona: más información", () => {
  const tabla = fuente("TurnoTabla.tsx");
  it("cada tarjeta abre al instante una ventanita con el desglose entero", () => {
    expect(tabla).toContain("function masDeLaTarjeta(");
    expect(tabla).toContain("<HoverCard key={k} openDelay={90}");
    expect(tabla).toContain("data-testid={`mas-${k}`}");
    for (const k of ["llegada", "comida", "bano", "avisos", "conexion", "hub"]) expect(tabla).toContain(`case "${k}":`);
    // Todas las salidas (hasta 8), no solo las 4 de la tarjeta.
    expect(tabla).toContain("listaDeSalidas(tramos, ahora, 8)");
  });
  it("al tocar una tarjeta, la ficha lleva a «Lo que pasó»", () => {
    expect(tabla).toContain("onClick={() => alTocar(k)}");
    expect(fuente("HRExpediente.tsx")).toContain('alTocar={() => setPestana("paso")}');
  });
  it("mientras carga el turno, el hueco del tablero ya está (la página no salta)", () => {
    expect(fuente("HRExpediente.tsx")).toContain('data-testid="tablero-cargando"');
  });
  it("lo del Hub dice quién fue a la derecha, no un hueco", () => {
    expect(tabla).toContain("d.quien.propio ?");
  });
  it("las fotos de cámara: sin cuadro vacío cuando falta la del momento", () => {
    const p = fuente("PruebaDelMomento.tsx");
    expect(p).not.toContain("hr.paso.foto.sinMomento");
    expect(p).toContain("{momento && volver && <ArrowRight");
  });
  it("sin pantallazos de ese rato, no sale el título «Prueba» con un «no hay» debajo", () => {
    expect(fuente("HRExpediente.tsx")).toContain("{(hayFotos || !hayOtro) && (");
  });
  it("los textos nuevos están en los dos idiomas", () => {
    const claves = Object.keys(hr).filter((k) => k.startsWith("hr.turno.mas."));
    expect(claves.length).toBeGreaterThan(15);
    for (const k of claves) { const v = (hr as Record<string, { es: string; en: string }>)[k]; expect(v.es && v.en).toBeTruthy(); }
  });
});
