import { describe, expect, it } from "vitest";
import { NAV_CATALOG } from "@/lib/navCatalog";

// 28/11/2026: el menú «Horarios» llevaba a los horarios viejos (work_schedules,
// /hr/horarios, /hr/horarios-personal, /hr/horarios-chatters). Argos usa
// horario_semanal en /hr/horarios-equipo: el menú va ahí y lo viejo redirige.
const fuentes = import.meta.glob(["../../App.tsx", "../../components/dashboard/DashboardSidebar.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const de = (fin: string) => Object.entries(fuentes).find(([k]) => k.endsWith(fin))![1];

describe("Horarios en el menú", () => {
  it("el menú lateral lleva a Horarios del equipo y ya no a los viejos", () => {
    const menu = de("DashboardSidebar.tsx");
    expect(menu).toContain('{ title: t("nav.hr.schedules"), url: "/hr/horarios-equipo", submodule: "Monitor IA" }');
    expect(menu).not.toMatch(/url: "\/hr\/horarios"|url: "\/hr\/horarios-personal"|url: "\/hr\/horarios-chatters"/);
  });

  it("el buscador del menú (⌘K) igual", () => {
    const urls = NAV_CATALOG.map((e) => e.url);
    expect(urls).toContain("/hr/horarios-equipo");
    for (const viejo of ["/hr/horarios", "/hr/horarios-personal", "/hr/horarios-chatters"]) expect(urls).not.toContain(viejo);
  });

  it("los caminos viejos redirigen a /hr/horarios-equipo; horas extra y banco de horas siguen", () => {
    const app = de("App.tsx");
    for (const viejo of ["/hr/horarios", "/hr/horarios-personal", "/hr/horarios-chatters"]) {
      expect(app).toContain(`<Route path="${viejo}" element={<Navigate to="/hr/horarios-equipo" replace />} />`);
    }
    expect(app).toContain('path="/hr/horarios/horas-extras"');
    expect(app).toContain('path="/hr/horarios/banco-horas"');
  });
});
