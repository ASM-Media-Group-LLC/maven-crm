import { describe, expect, it } from "vitest";
import { hoyBogota } from "@/lib/diaBogota";

// 28/11/2026: «hoy» se sacaba con new Date().toISOString(), que es la fecha UTC:
// después de las 7 p. m. en Bogotá ya es mañana, y los formularios (incidentes,
// descuentos, anuncios, cobros, onboarding…) proponían la fecha de mañana.
const fuentes = import.meta.glob("/frontend/src/{pages,components,hooks,lib}/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

// Lo que se deja en UTC a propósito:
//  - useArgosEscaleraClip: carpeta del clip en Storage (una clave, no una fecha a la vista).
//  - Scouter: el servidor arma las tareas con CURRENT_DATE (UTC) en
//    scouter-generate-tasks; el «hoy» del front tiene que ser el mismo o las
//    tareas de la noche desaparecen. Se cambia junto con el servidor.
const PERMITIDOS = new Set([
  "/frontend/src/hooks/useArgosEscaleraClip.ts",
  "/frontend/src/components/scouter/DailyProgress.tsx",
  "/frontend/src/components/scouter/ManagerDashboard.tsx",
  "/frontend/src/hooks/useSpammerTasks.ts",
  "/frontend/src/hooks/useScouterLeads.ts",
  "/frontend/src/pages/scouter/MisTareas.tsx",
  "/frontend/src/pages/scouter/ScouterFunnel.tsx",
  "/frontend/src/pages/scouter/ScouterHome.tsx",
]);

describe("hoy es hoy en Bogotá, no en UTC", () => {
  it("a las 8 p. m. de Bogotá sigue siendo el mismo día", () => {
    // 28/11/2026 20:00 en Bogotá = 29/11/2026 01:00 UTC.
    const ahora = new Date("2026-11-29T01:00:00Z");
    expect(ahora.toISOString().slice(0, 10)).toBe("2026-11-29");
    expect(hoyBogota(ahora)).toBe("2026-11-28");
  });

  it("ningún archivo saca «hoy» de new Date().toISOString()", () => {
    const malos = Object.entries(fuentes)
      .filter(([ruta]) => !PERMITIDOS.has(ruta))
      .filter(([, src]) => /new Date\(\)\.toISOString\(\)\.(split\(["']T["']\)\[0\]|slice\(0, ?10\)|substring\(0, ?(7|10)\))/.test(src))
      .map(([ruta]) => ruta);
    expect(malos).toEqual([]);
  });
});
