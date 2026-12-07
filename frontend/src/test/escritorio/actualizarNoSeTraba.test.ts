import { describe, expect, it } from "vitest";

// Alvaro, 07/12/2026: «cada cosa que hagamos se debería instalar en automático».
// La app de la Mac se quedó días sin actualizarse y sin avisar. Desde ahora queda
// un registro de cada intento y, si se traba, sale un aviso con el instalador.
const actualizar = Object.values(import.meta.glob("../../../../desktop/src/actualizar.js", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("la app de escritorio no se queda atrás callada", () => {
  it("anota cada intento en un registro en disco", () => {
    expect(actualizar).toContain('autoUpdater.logger = log;');
    expect(actualizar).toContain('"actualizaciones.log"');
    expect(actualizar).not.toContain("autoUpdater.logger = null");
  });
  it("el error ya no se traga en silencio", () => {
    expect(actualizar).toMatch(/autoUpdater\.on\("error", \(e\) => log\.error/);
  });
  it("si se traba, avisa con el instalador completo (máximo una vez al día)", () => {
    expect(actualizar).toContain("TRABADA_CON_VERSION_MS = 2 * 60 * 60 * 1000");
    expect(actualizar).toContain("AVISO_TRABADA_CADA_MS = 24 * 60 * 60 * 1000");
    expect(actualizar).toContain('Maven-Mac.dmg');
    expect(actualizar).toContain('Maven-Windows.exe');
    expect(actualizar).toMatch(/shell\.openExternal\(instaladorCompleto\(\)\)/);
  });
});
