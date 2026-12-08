import { describe, expect, it } from "vitest";

// LAS FOTOS DEL MES, POR LA CONSULTA RÁPIDA (08/12/2026): pedirlas directo a
// monitor_capturas revisaba el permiso foto por foto y se cortaba con error 500 (la ficha
// salía sin «Nota del día»). Esta guarda evita volver al pedido directo.
const fuentes = import.meta.glob(["../../hooks/useExpedienteEmpleado.ts", "../../hooks/useFotosDeCamaraDelTurno.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("fotos de la persona: consulta rápida", () => {
  it("la ficha y las fotos del turno usan capturas_de_la_persona, no la tabla directa", () => {
    expect(Object.keys(fuentes)).toHaveLength(2);
    for (const s of Object.values(fuentes)) {
      expect(s).toContain('rpc("capturas_de_la_persona"');
      expect(s).not.toContain('from("monitor_capturas")');
    }
  });
});
