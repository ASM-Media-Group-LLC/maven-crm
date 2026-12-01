// «MAVEN PESADO» (Alvaro, 01/12/2026): la librería de video (livekit-client, ≈1 MB
// de fuente) y los muñequitos (DiceBear, ≈370 kB) se bajaban en la pantalla de
// entrar porque dos archivos del arranque los importaban de forma fija. Esta
// prueba impide que vuelva a pasar.
import { describe, expect, it } from "vitest";

const fuentes = import.meta.glob(["/frontend/src/lib/avatar.ts", "/frontend/src/lib/perfilDeCamara.ts"], {
  query: "?raw", import: "default", eager: true,
}) as Record<string, string>;
const leer = (n: string) => Object.entries(fuentes).find(([k]) => k.endsWith(n))![1];
const importFijo = (src: string, paquete: RegExp) =>
  src.split("\n").some((l) => /^\s*import\s+(?!type\b)/.test(l) && paquete.test(l));

describe("arranque liviano", () => {
  it("lib/avatar.ts no importa DiceBear de forma fija (se baja al usarlo)", () => {
    expect(importFijo(leer("avatar.ts"), /@dicebear\//)).toBe(false);
  });
  it("lib/perfilDeCamara.ts no trae livekit-client (ni a través de perfilDePantalla)", () => {
    const src = leer("perfilDeCamara.ts");
    expect(importFijo(src, /livekit-client/)).toBe(false);
    expect(importFijo(src, /perfilDePantalla/)).toBe(false);
  });
});
