import { describe, expect, it } from "vitest";
import { hr } from "@/lib/i18n/hr";

// EL TABLERO DICE MÁS (Alvaro, 08/12/2026: «cuando me pongo encima me debería dar más
// información; siento que me estás quitando información… y lo de la cámara no me gustó»).
const fuentes = import.meta.glob(["../../components/hr/TurnoTabla.tsx", "../../components/hr/PiezasTablero.tsx", "../../components/hr/PruebaDelMomento.tsx", "../../pages/hr/HRExpediente.tsx"],
  { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const fuente = (n: string) => Object.entries(fuentes).find(([k]) => k.endsWith(n))![1];

describe("tablero de la persona: más información", () => {
  const tabla = fuente("TurnoTabla.tsx");
  it("cada fila se abre hacia abajo con el desglose entero (no saca a otra pestaña)", () => {
    expect(tabla).toContain("function masDeLaTarjeta(");
    expect(tabla).toContain("onClick={() => setAbiertaK(abierta ? null : k)}");
    expect(tabla).not.toContain("HoverCard");
    expect(tabla).toContain("data-testid={`mas-${k}`}");
    for (const k of ["llegada", "comida", "bano", "avisos", "conexion", "hub"]) expect(tabla).toContain(`case "${k}":`);
    // Todas las salidas (hasta 8), no solo las 4 de la tarjeta.
    expect(tabla).toContain("listaDeSalidas(tramos, ahora, 8)");
  });
  it("ir a «Lo que pasó» es un enlace dentro del desglose", () => {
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
  it("sin circulitos: la barra del día y una fila por cosa, con los colores y pastillas de Shift", () => {
    const resumen = tabla.slice(tabla.indexOf("export function ResumenDelTurno"), tabla.indexOf("export function TurnoTabla"));
    expect(resumen).not.toContain("<Rueda");
    expect(resumen).toContain("<Franja f={f} t={t} ahora={calculadoAt} />");
    expect(resumen).toContain("<AvanceFila arriba={`${pctVisto}%`}");
    // Cada fila, el color de su pedazo en la barra; la pastilla, las de Shift.
    expect(tabla).toContain("comida: COLOR_FRANJA.comida, bano: COLOR_FRANJA.bano, avisos: COLOR_BARRA.aviso");
    expect(tabla).toContain("bien: PASTILLA.trabajo, ojo: PASTILLA.sinCamara, mal: PASTILLA.aviso");
    expect(tabla).toContain('data-testid="tablero-turno" className="overflow-hidden rounded-card border border-border/80 dark:border-border/40"');
  });
  it("«Lo que pasó» con la estética de Shift: casillas con marco, filas en su marco y pastillas", () => {
    // Los números de arriba, en la franja de casillas (la elegida, con la rayita de Shift).
    expect(tabla).toContain('${activa ? CASILLA_ELEGIDA : "hover:bg-foreground/[0.03]"}');
    // Cada sección, en un marco fino; lo que duró, en pastilla; sin la barrita debajo de cada renglón.
    expect(tabla).toContain('<ul className="flex flex-col overflow-hidden rounded-card border border-border/80 dark:border-border/40">');
    expect(tabla).toContain("${d.sinCorregir ? PASTILLA.aviso : PASTILLA.neutro}");
    expect(tabla).not.toContain("const barrita =");
  });
  it("los textos nuevos están en los dos idiomas", () => {
    const claves = Object.keys(hr).filter((k) => k.startsWith("hr.turno.mas."));
    expect(claves.length).toBeGreaterThan(15);
    for (const k of claves) { const v = (hr as Record<string, { es: string; en: string }>)[k]; expect(v.es && v.en).toBeTruthy(); }
  });
});
