import { describe, it, expect } from "vitest";
import pt from "@/locales/pt.json";
import { hr } from "@/lib/i18n/hr";
import { paraPdf } from "@/lib/reporteTabla";
import { valorDeParte } from "@/components/hr/PiezasPlanilla";
import descargas from "@/lib/planillaDescargas.ts?raw";
import planilla from "@/pages/hr/Planilla.tsx?raw";
import migracion from "../../../../supabase/migrations/20261217120000_planilla_reabrir_y_avisos.sql?raw";

// Las fallas que salieron al probar un pago completo (17/12/2026).

describe("planilla: el PDF", () => {
  it("un descuento sale con guion, no con el signo que jsPDF no sabe escribir", () => {
    const v = valorDeParte({ que: "falta_fijo", valor: -33.33 }, "USD", "es");
    expect(v).toContain("−");
    expect(paraPdf(v)).toBe("-$33,33 USD");
  });
  it("todo texto que se escribe en el PDF pasa por paraPdf", () => {
    const escritos = [...descargas.matchAll(/doc\.text\((\w+)/g)].map((m) => m[1]);
    expect(escritos.length).toBeGreaterThan(5);
    expect(new Set(escritos)).toEqual(new Set(["paraPdf"]));
  });
});

describe("planilla: aprobar y reabrir", () => {
  it("«Aprobar» abre la confirmación en vez de aprobar de una", () => {
    expect(planilla).toContain('else if (sig.a === "aprobada") setConfirmando("aprobada")');
  });
  it("reabrir solo se ofrece si la base dice que se puede", () => {
    expect(planilla).toContain("{v.puedo_reabrir && (");
    expect(migracion).toContain("Quita esos pagos antes de reabrirla");
  });
});

describe("planilla en portugués", () => {
  it("cada texto de planilla, hoja de horas y mi pago está traducido y al día", () => {
    const tr = pt as Record<string, { t: string; en: string }>;
    const claves = Object.entries(hr).filter(([k]) => /^hr\.(planilla|hoja|miPago)\./.test(k));
    expect(claves.length).toBeGreaterThan(400);
    expect(claves.filter(([k, v]) => tr[k]?.en !== v.en).map(([k]) => k)).toEqual([]);
  });
});
