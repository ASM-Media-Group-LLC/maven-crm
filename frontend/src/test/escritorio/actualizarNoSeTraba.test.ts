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

// Alvaro, 07/12/2026: «se queda updating, se cierra y otra vez updating».
const main = Object.values(import.meta.glob("../../../../desktop/src/main.js", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("la actualización no entra en bucle", () => {
  it("con la versión ya bajada no se vuelve a buscar (deshacía la instalación preparada)", () => {
    expect(actualizar).toMatch(/function debeBuscar\(\{ lista, desdeElMenu, ahora, ultima \}\) \{\n\s+if \(lista\) return false;/);
    expect(actualizar).toContain("if (!debeBuscar({ lista, desdeElMenu, ahora, ultima })) return;");
  });
  it("al instalar nada frena el cierre y, si sigue abierta, se cierra a la fuerza", () => {
    expect(actualizar).toContain('w.webContents.on("will-prevent-unload", (e) => e.preventDefault())');
    expect(actualizar).toContain("CIERRE_FORZADO_MS = 8 * 1000");
    expect(actualizar).toMatch(/app\.exit\(0\)/);
    expect(actualizar).toContain("autoUpdater.squirrelDownloadedUpdate === false");
    expect(actualizar).not.toMatch(/saliendo = true;\n\s+autoUpdater\.quitAndInstall/);
  });
  it("al salir de verdad, una página que pregunta «¿seguro?» no deja Maven a medio cerrar", () => {
    expect(main).toMatch(/will-prevent-unload", \(ev\) => \{ if \(estado\.saliendo\) ev\.preventDefault\(\); \}/);
  });
});


const paquete = Object.values(import.meta.glob("../../../../desktop/package.json", { query: "?raw", import: "default", eager: true }))[0] as string;
it("el actualizador y la reparación manual usan el mismo origen estable", () => {
  const origen = "https://app.maven-ai.me/assets/descargas";
  expect(JSON.parse(paquete).build.publish).toEqual([{ provider: "generic", url: origen }]);
  expect(actualizar).toContain(`const DESCARGAS = "${origen}";`);
  expect(actualizar).not.toContain(".supabase.co/");
});
