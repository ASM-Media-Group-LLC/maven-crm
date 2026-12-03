import { describe, expect, it } from "vitest";

// LA LLAMADA NO SE ESCONDE (Alvaro, 18/11/2026: «se escondió la llamada y no
// encontraba dónde colgar»). En la app, la ventana de una llamada que pierde el
// foco YA NO se achica (como Zoom desde el 02/12/2026: llamadaComoZoom.test.ts). «Volver a la llamada» (la barra de Maven) la trae al frente
// por maven:mostrar-esta-ventana, que solo una ventana de llamada puede pedir.
const leer = (g: Record<string, unknown>) => Object.values(g)[0] as string;
const ventana = leer(import.meta.glob("../../../../desktop/src/ventanaDeLlamada.js", { query: "?raw", import: "default", eager: true }));
const main = leer(import.meta.glob("../../../../desktop/src/main.js", { query: "?raw", import: "default", eager: true }));
const preload = leer(import.meta.glob("../../../../desktop/src/preload.js", { query: "?raw", import: "default", eager: true }));

describe("la ventana de la llamada", () => {
  it("se leyeron las fuentes", () => {
    for (const f of [ventana, main, preload]) expect(f?.length).toBeGreaterThan(500);
  });

  it("cada ventana de llamada de Maven se prepara al abrirse", () => {
    expect(main).toMatch(/webContents\.on\("did-create-window", \(hija, \{ url \}\) => \{\s*if \(esDeMaven\(url\) && esLlamada\(url\)\) \{\s*prepararVentanaDeLlamada\(hija, lugarDeLaLlamada\);/);
    // Y sin la barra blanca del sistema (03/12/2026): la llamada abierta desde la app usa la barra de Maven.
    expect(main).toMatch(/\.\.\.\(esLlamada\(url\)\s*\?\s*\(esMac\s*\?\s*\{ titleBarStyle: "hiddenInset"/);
  });

  // Estirar, recordar el tamaño, la mini al compartir: llamadaComoZoom.test.ts (02/12/2026).

  it("reconoce llamadas y enlaces públicos, pero no rutas de otras áreas", () => {
    const modulo = { exports: {} as { esLlamada: (url: string) => boolean } };
    new Function("require", "module", ventana)(() => ({ screen: {} }), modulo);
    for (const ruta of ["/call/abc", "/meet/abc", "/entrar/F4KP43", "/unirse/abc"]) {
      expect(modulo.exports.esLlamada("https://app.maven-ai.me" + ruta)).toBe(true);
    }
    for (const ruta of ["/cowork", "/meetings", "/entrar/", "/login"]) {
      expect(modulo.exports.esLlamada("https://app.maven-ai.me" + ruta)).toBe(false);
    }
  });

  it("«Volver a la llamada» solo lo pide una ventana de llamada de Maven, para sí misma", () => {
    expect(main).toMatch(/ipcMain\.handle\("maven:mostrar-esta-ventana", \(e\) => \{\s*const url = e\.sender\.getURL\(\);\s*if \(!esDeMaven\(url\) \|\| !esLlamada\(url\)\) return false;\s*return mostrarVentana\(BrowserWindow\.fromWebContents\(e\.sender\)\);/);
    expect(preload).toMatch(/mostrarEstaVentana: \(\) => ipcRenderer\.invoke\("maven:mostrar-esta-ventana"\)/);
  });
});
