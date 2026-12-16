import { describe, expect, it } from "vitest";
import { TODAS_LAS_CLAVES as CLAVES_WEB } from "@/lib/posiciones/catalogo";
import { TODAS_LAS_CLAVES as CLAVES_IPHONE } from "@/appIphone/sin/catalogo";
import { rutaPermitidaEnApp } from "@/lib/appNativa";
import app from "@/appIphone/App.tsx?raw";
import cors from "../../../../supabase/functions/_shared/cors.ts?raw";
import cowork from "@/pages/cowork/CoworkPage.tsx?raw";
import reglas from "@/components/ReglasDeUso.tsx?raw";

// LA APP DE IPHONE ES OTRA APP (16/12/2026). Apple la rechazó (guía 2.5.19) porque la cáscara
// abría toda la web. Ahora lleva sus pantallas adentro y solo esas.
// Que no abra la web y que cada reemplazo exista lo revisa scripts/iphone/verificarPaquete.mjs.

describe("la app de iPhone", () => {
  it("el servidor acepta a la app", () => {
    expect(cors).toContain("capacitor://localhost");
  });

  it("cada permiso que usa existe en el catálogo de verdad", () => {
    expect(CLAVES_IPHONE.filter((k) => !CLAVES_WEB.includes(k))).toEqual([]);
  });

  it("no hay pantallas fuera de las que declara la ficha", () => {
    const rutas = [...app.matchAll(/path="(\/[^"]+)"/g)].map((m) => m[1].replace(/\/:.*/, ""));
    expect(rutas.length).toBeGreaterThan(12);
    expect(rutas.filter((r) => !rutaPermitidaEnApp(r))).toEqual([]);
  });

  it("en Cowork se dice siempre que la administración puede ver y oír", () => {
    expect(cowork.match(/<AvisoSalaVisible \/>/g)).toHaveLength(2);
    expect(reglas).toContain('t("iphone.coworkVisibleRegla")');
  });
});
