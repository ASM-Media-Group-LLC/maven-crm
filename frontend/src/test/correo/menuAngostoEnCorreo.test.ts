import { describe, it, expect } from "vitest";
import { esElCorreo } from "@/components/dashboard/MenuAngostoEnCorreo";

// Alvaro, 08/12/2026: «el menú de la izquierda hace conflicto para poder ver
// bien como si fuera Google». En el correo el menú de Maven se encoge solo y
// la columna de carpetas toma su lugar.

const pieza = Object.values(import.meta.glob("../../components/dashboard/MenuAngostoEnCorreo.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const marco = Object.values(import.meta.glob("../../components/dashboard/AppShell.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const pagina = Object.values(import.meta.glob("../../pages/correo/CorreoPage.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;

describe("el menú de Maven dentro del correo", () => {
  it("solo el correo lo encoge", () => {
    expect(esElCorreo("/correo")).toBe(true);
    expect(esElCorreo("/correo/abc")).toBe(true);
    expect(esElCorreo("/correos-masivos")).toBe(false);
    expect(esElCorreo("/messenger")).toBe(false);
  });

  it("se encoge al entrar, vuelve a como estaba al salir y en el teléfono no hace nada", () => {
    expect(pieza).toMatch(/if \(movil\) return;/);
    expect(pieza).toMatch(/estabaAbierto\.current = abierto;\s+if \(abierto\) poner\(false\);/);
    expect(pieza).toMatch(/if \(estabaAbierto\.current\) poner\(true\);/);
    // Solo reacciona al cambiar de página: si la persona lo abre a mano, se queda,
    // y encogerlo no borra el recuerdo de que estaba abierto.
    expect(pieza).toMatch(/\}, \[enCorreo\]\);/);
    expect(marco).toMatch(/<MenuAngostoEnCorreo \/>/);
  });

  it("con el menú encogido, la columna de carpetas cabe desde 860 px de ancho", () => {
    expect(pagina).toMatch(/duration-200 min-\[860px\]:block/);
    expect(pagina).toMatch(/cn\(BOTON_CABECERA, "hidden min-\[860px\]:inline-flex"\)/);
    expect(pagina).toMatch(/min-\[860px\]:hidden/);
  });
});
