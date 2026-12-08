import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";
import ficha from "@/pages/hr/HRExpediente.tsx?raw";
import argos from "@/pages/hr/HRMonitorIA.tsx?raw";

const css = readFileSync(resolve(process.cwd(), "frontend/src/index.css"), "utf8");

// Alvaro (08/12/2026): «el rojo puede ser un poquito más friendly». Solo en Argos, Shift
// y la ficha de la persona; el rojo del resto de Maven no se toca.
describe("rojo más amable en turnos y vigilancia", () => {
  it("es la variable del tema, cambiada solo dentro de .rojo-amable (claro y oscuro)", () => {
    expect(css).toMatch(/\.rojo-amable \{ --destructive: [^;]+; \}/);
    expect(css).toMatch(/\.dark \.rojo-amable \{ --destructive: [^;]+; \}/);
    // El rojo de toda la plataforma sigue igual.
    expect(css.match(/--destructive: 0 84% 60%;/g)?.length).toBeGreaterThanOrEqual(2);
  });
  it("la ficha y Argos (con Shift dentro) lo llevan", () => {
    expect(ficha).toContain('<Page className="rojo-amable">');
    expect(argos).toContain('<Page className="estilo-plano rojo-amable">');
  });
});
