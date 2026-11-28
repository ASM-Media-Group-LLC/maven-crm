import { describe, expect, it } from "vitest";

// PAUSA SIN SALA (Alvaro, 28/11/2026: «cuando le ponen pausa… no reacciona»).
// Los supervisores trabajan desde el Hub, sin sala de Cowork: el botón no les
// guardaba la pausa y Argos les marcaba salida al irse a comer.

const fuentes = (import.meta as unknown as {
  glob: (p: string | string[], o: Record<string, unknown>) => Record<string, string>;
}).glob([
  "/frontend/src/components/turno/TurnoEnMenu.tsx",
  "/frontend/src/lib/pausaDirecta.ts",
  "/supabase/functions/cowork-session/index.ts",
  "/supabase/migrations/20261128231407_pausa_sin_sala.sql",
], { query: "?raw", import: "default", eager: true });
const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))?.[1] ?? "";

describe("la pausa no depende de estar en una sala de Cowork", () => {
  it("la base acepta una pausa sin sesión", () => {
    expect(de("20261128231407_pausa_sin_sala.sql")).toContain("alter column session_id drop not null");
  });
  it("el servidor ya no rechaza «No estás en una sala» al pausar", () => {
    const c = de("cowork-session/index.ts");
    const inicio = c.indexOf('action === "startBreak"');
    const fin = c.indexOf('action === "pausaAbierta"');
    const bloque = c.slice(inicio, fin);
    expect(bloque).not.toContain("No estás en una sala");
    expect(bloque).toContain("session_id: sesionId");
  });
  it("la tarjeta del turno, sin Cowork abierto, va directo al servidor (no espera a Cowork)", () => {
    const c = de("TurnoEnMenu.tsx");
    expect(c).toContain('if (pedirACoworkAhora({ tipo: "pausar", kind }))');
    expect(c).toContain("void pausaEnElServidor(kind)");
    expect(c).toContain("void pausaEnElServidor(null)");
    expect(c).not.toContain('if (!pedirACowork({ tipo: "pausar", kind })) navigate("/cowork");');
  });
  it("la pausa directa usa la misma función del servidor", () => {
    expect(de("pausaDirecta.ts")).toContain('action: "startBreak"');
    expect(de("pausaDirecta.ts")).toContain('action: "endBreak"');
  });
});
