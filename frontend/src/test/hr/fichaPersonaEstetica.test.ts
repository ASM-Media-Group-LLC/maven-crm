import { describe, expect, it } from "vitest";

// LA FICHA DE LA PERSONA CON LA ESTÉTICA DE SHIFT (Alvaro, 29/11/2026):
//   · una sola fila de pestañas (antes había dos que empezaban con «Resumen»);
//   · el horario de arriba es el de su fila de Shift o el de ESE día (Isabel, sáb 28:
//     arriba «No tiene horario ese día» y Shift decía 9:00 AM – 7:00 PM);
//   · las capturas del mes llegan todas (la base corta en 1000 por pedido).
type Glob = { glob: (p: string | string[], o: Record<string, unknown>) => Record<string, string> };
const fuentes = (import.meta as unknown as Glob).glob(
  ["/frontend/src/pages/hr/HRExpediente.tsx", "/frontend/src/hooks/useExpedienteEmpleado.ts", "/frontend/src/components/hr/PiezasPersona.tsx"],
  { query: "?raw", import: "default", eager: true },
);
const fuente = (fin: string) => Object.entries(fuentes).find(([ruta]) => ruta.endsWith(fin))?.[1] ?? "";

describe("ficha de la persona", () => {
  const s = fuente("HRExpediente.tsx");
  it("una sola fila de pestañas (el Resumen ya trae lo que pasó)", () => {
    expect(s.match(/<PestanasPersona/g)?.length).toBe(1);
    expect(s).toContain('["resumen", t("hr.exp.tab.resumen")], ["dia", t("hr.exp.tab.dia")]');
    expect(s).not.toContain("pestanaTurno");
  });
  it("el horario sale de la fila de Shift o del día elegido", () => {
    expect(s).toContain("filaDelDia ? { entrada: filaDelDia.entrada, salida: filaDelDia.salida }");
    expect(s).toContain("cargarHorarios([userId!], diaSel)");
    expect(s).toContain("<TarjetaArgos nombre={nombre} dia={dia} horario={horario} corta />");
  });
  it("las capturas del mes se piden por páginas", () => {
    expect(fuente("useExpedienteEmpleado.ts")).toContain('fetchAllRows((a, b) => conRpc.rpc("capturas_de_la_persona"');
  });
  it("números humanos y animación que respeta menos movimiento", () => {
    const p = fuente("PiezasPersona.tsx");
    expect(p).toContain("(prefers-reduced-motion: reduce)");
    expect(p).toContain('t("hr.persona.horasYMedia", { h })');
  });
});
