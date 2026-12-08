import { describe, expect, it } from "vitest";

// Alvaro, 07/12/2026: en Argos → Turno «no hay forma de ver la posición de la persona».
// Ahora va al lado del nombre (quien tiene dos, las dos) y el buscador la encuentra.
const tabla = Object.values(import.meta.glob("../../components/hr/TurnoTabla.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("la Posición en la fila del turno", () => {
  it("sale al lado del nombre, sin repetir y sin tapar el nombre", () => {
    expect(tabla).toContain('data-testid="posicion-fila"');
    expect(tabla).toMatch(/new Set\(\(posDatos\?\.get\(id\) \?\? \[\]\)\.map\(\(x\) => x\.posicion\)\)\]\.join\(" · "\)/);
    // El nombre no cede espacio: la que se corta es la Posición.
    expect(tabla).toContain('posicion ? "max-w-full sm:shrink-0" : "min-w-0"');
  });
  it("el buscador también encuentra por Posición", () => {
    expect(tabla).toContain("posicionDe(f.userId).toLocaleLowerCase().includes(texto)");
  });
});
