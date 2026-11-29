import { describe, expect, it } from "vitest";

// 28/11/2026: Argos → Shift en el teléfono (375 px). El título quedaba una
// palabra por renglón al lado del buscador y los días se encimaban
// («Mon23Tue24…»). En el computador se ve igual que antes.
const src = Object.values(import.meta.glob("../../components/hr/TurnoTabla.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("Shift en el teléfono", () => {
  it("el buscador va debajo del título en pantallas chicas y a la derecha desde sm", () => {
    expect(src).toContain('className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"');
    expect(src).toContain('className="relative w-full sm:w-56 sm:shrink-0"');
    expect(src).not.toContain('className="relative w-40 shrink-0 sm:w-56"');
  });

  it("la tira de días se desliza de lado, cada día de 44 px como mínimo y el elegido a la vista", () => {
    expect(src).toContain('ref={tiraDias} className="scrollbar-hide relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto"');
    expect(src).toContain("min-w-[44px] shrink-0 flex-1 flex-col");
    expect(src).toContain("data-dia={d}");
    expect(src).toMatch(/tira\.scrollLeft = boton\.offsetLeft/);
  });
});
