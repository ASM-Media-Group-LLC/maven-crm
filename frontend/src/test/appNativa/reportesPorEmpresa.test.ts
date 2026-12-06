import { describe, it, expect } from "vitest";

// 04/12/2026: un reporte del Messenger avisaba a los admins de TODAS las empresas
// y cualquier admin veía los reportes de otra empresa. Ahora va solo a la empresa
// de quien reporta.

const migracion = Object.values(
  import.meta.glob("../../../../supabase/migrations/20261204150000_reportes_por_empresa.sql", {
    query: "?raw",
    import: "default",
    eager: true,
  }) as Record<string, string>,
)[0] ?? "";

describe("los reportes del Messenger quedan dentro de la empresa", () => {
  it("el aviso solo llega a admins y dueños de la empresa de quien reporta", () => {
    expect(migracion).toContain("_empresa := public.empresa_de(_yo)");
    expect(migracion).toContain("m.tenant_id = _empresa");
    expect(migracion).toContain("o.tenant_id = _empresa");
    expect(migracion).toContain("ur.tenant_id = _empresa");
  });

  it("un admin solo ve y revisa los reportes de su empresa", () => {
    expect(migracion).toContain('alter policy "ver reportes"');
    expect(migracion).toContain('alter policy "revisar reportes"');
    expect(migracion.match(/tenant_id = \(select public\.current_tenant_id\(\)\)/g)?.length).toBe(3);
  });
});
