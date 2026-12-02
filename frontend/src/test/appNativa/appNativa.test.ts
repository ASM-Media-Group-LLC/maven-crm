import { describe, it, expect } from "vitest";
import {
  esAppNativa, moduloEnApp, rutaDeAviso, rutaDeLink, rutaPermitidaEnApp, suscripcionNativa,
} from "@/lib/appNativa";

// La app de iPhone (movil/, 01/12/2026): lo que decide la página cuando corre adentro.

describe("detectar la app", () => {
  it("solo con el puente nativo de la cáscara", () => {
    expect(esAppNativa({})).toBe(false);
    expect(esAppNativa({ Capacitor: { isNativePlatform: () => false } })).toBe(false);
    expect(esAppNativa({ Capacitor: { isNativePlatform: () => true } })).toBe(true);
    expect(esAppNativa({ Capacitor: { isNativePlatform: () => { throw new Error("x"); } } })).toBe(false);
  });
});

describe("links que abren la app", () => {
  it("links universales de app.maven-ai.me → su ruta", () => {
    expect(rutaDeLink("https://app.maven-ai.me/unirse/abc?x=1#h")).toBe("/unirse/abc?x=1#h");
  });
  it("maven://abrir?ruta=… (como la app de computador) y maven://unirse/abc", () => {
    expect(rutaDeLink("maven://abrir?ruta=%2Fcall%2Fsala")).toBe("/call/sala");
    expect(rutaDeLink("maven://unirse/abc")).toBe("/unirse/abc");
  });
  it("nada de otros sitios ni rutas que se escapan", () => {
    expect(rutaDeLink("https://otro.com/unirse/abc")).toBeNull();
    expect(rutaDeLink("maven://abrir?ruta=https://otro.com/x")).toBeNull();
    expect(rutaDeLink("maven://abrir?ruta=//otro.com/x")).toBeNull();
    expect(rutaDeLink("no es un link")).toBeNull();
    expect(rutaDeLink(null)).toBeNull();
  });
  it("un aviso tocado lleva a su url interna", () => {
    expect(rutaDeAviso({ notification: { data: { url: "/messenger?c=1&m=2" } } })).toBe("/messenger?c=1&m=2");
    expect(rutaDeAviso({ notification: { data: { url: "//otro.com" } } })).toBeNull();
    expect(rutaDeAviso({ notification: { data: {} } })).toBeNull();
  });
});

describe("el teléfono se guarda como apns:<token>", () => {
  it("token hexadecimal en minúsculas", () => {
    expect(suscripcionNativa("AABBCCDDEEFF00112233445566778899")).toEqual({ endpoint: "apns:aabbccddeeff00112233445566778899" });
    expect(suscripcionNativa("no-es-token")).toBeNull();
  });
});

describe("lo que se ve en la app (Alvaro, 01/12/2026)", () => {
  it("lo de todos los días sí", () => {
    for (const r of ["/dashboard", "/messenger", "/messenger/reportes", "/call/sala", "/meet", "/cowork", "/oficina/calendario", "/correo", "/settings", "/unirse/x", "/hoy/3"]) {
      expect(rutaPermitidaEnApp(r)).toBe(true);
    }
  });
  it("NAS, Drive, subir contenido y áreas internas no", () => {
    for (const r of ["/oficina/espacio-nas", "/oficina/drive", "/aportar/x", "/subir/x", "/oficina/links-de-subida", "/hr", "/finanzas", "/creadores", "/admin/usuarios", "/", "/es", "/messengerx"]) {
      expect(rutaPermitidaEnApp(r)).toBe(false);
    }
  });
  it("el menú: módulos del día a día, y de Oficina solo el calendario", () => {
    expect(moduloEnApp("Messenger")).toBe(true);
    expect(moduloEnApp("Oficina")).toBe(true);
    expect(moduloEnApp("Oficina", "Calendario")).toBe(true);
    expect(moduloEnApp("Oficina", "Drive")).toBe(false);
    expect(moduloEnApp("HR")).toBe(false);
    expect(moduloEnApp("Creadores", "Lista")).toBe(false);
  });
});
