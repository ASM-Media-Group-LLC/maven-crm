import { describe, it, expect } from "vitest";
import { nasVisible } from "@/lib/nasInterno";
import { NAV_CATALOG, filterNavCatalog } from "@/lib/navCatalog";

// Alvaro, 01/12/2026: «nunca vamos a ofrecer el NAS a nadie». El NAS es de la agencia
// (Kash): ninguna empresa cliente (el edificio) lo ve, ni siquiera su dueño.

type Glob = { glob: (p: string, o: Record<string, unknown>) => Record<string, string> };
const fuentes = (import.meta as unknown as Glob).glob(
  [
    "/frontend/src/App.tsx",
    "/frontend/src/components/dashboard/AppShell.tsx",
    "/frontend/src/components/dashboard/DashboardSidebar.tsx",
    "/frontend/src/pages/centro/CentroDeOperaciones.tsx",
    "/frontend/src/pages/admin/SaludPage.tsx",
    "/frontend/src/components/centro/SaludPlataformaBloque.tsx",
    "/frontend/src/components/centro/BannerSaludIncidentes.tsx",
    "/frontend/src/components/costos/VistaConexiones.tsx",
  ],
  { query: "?raw", import: "default", eager: true },
);
const leer = (r: string) => fuentes[`/frontend/src/${r}`] ?? "";

describe("el NAS es solo de la agencia", () => {
  it("visible en Kash, nunca en el edificio", () => {
    expect(nasVisible("kash")).toBe(true);
    expect(nasVisible("edificio")).toBe(false);
  });

  it("cada lugar que muestra el NAS pregunta nasVisible()", () => {
    for (const r of [
      "App.tsx", "components/dashboard/AppShell.tsx", "components/dashboard/DashboardSidebar.tsx",
      "pages/centro/CentroDeOperaciones.tsx", "pages/admin/SaludPage.tsx", "components/centro/SaludPlataformaBloque.tsx",
      "components/centro/BannerSaludIncidentes.tsx", "components/costos/VistaConexiones.tsx",
    ]) {
      expect(leer(r), r).toMatch(/nasVisible\(\)/);
    }
    expect(leer("components/dashboard/AppShell.tsx")).toMatch(/nasVisible\(\) && <AvisoNasCaido/);
    expect(leer("pages/centro/CentroDeOperaciones.tsx")).toMatch(/nasVisible\(\) && <EspacioNasLinea/);
  });

  it("el buscador del menú tampoco lo ofrece fuera de la agencia (la entrada es soloInterno)", () => {
    const nas = NAV_CATALOG.find((e) => e.url === "/oficina/espacio-nas");
    expect(nas?.soloInterno).toBe(true);
    // En las pruebas la base es Kash: el dueño lo ve.
    expect(filterNavCatalog(() => true, true, [nas!], true)).toHaveLength(1);
  });
});
