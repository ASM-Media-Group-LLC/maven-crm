import { describe, expect, it } from "vitest";
import { medidaDelMosaico } from "@/lib/hubComoMeet";

// Alvaro, 07/12/2026: «no puede ser uno más grande que el otro… en Zoom o en
// Google uno no mira eso». Todas las pantallas iguales, 16:9, lo más grandes posible.
describe("el mosaico de pantallas, como Zoom", () => {
  it("todas del mismo tamaño y con forma de pantalla", () => {
    const m = medidaDelMosaico(3, 1600, 900);
    expect(m.alto).toBe(Math.floor(m.ancho / (16 / 9)));
    expect(m.columnas).toBe(2);
  });
  it("elige las columnas que dan el cuadro más grande y siempre caben", () => {
    for (const [n, w, h] of [[1, 1200, 700], [2, 1200, 700], [4, 1200, 700], [5, 1920, 1080], [9, 800, 1200]]) {
      const m = medidaDelMosaico(n, w, h);
      const filas = Math.ceil(n / m.columnas);
      expect(m.ancho * m.columnas + 8 * (m.columnas - 1)).toBeLessThanOrEqual(w);
      expect(m.alto * filas + 8 * (filas - 1)).toBeLessThanOrEqual(h);
      for (let c = 1; c <= n; c++) {
        const f = Math.ceil(n / c);
        const otro = Math.floor(Math.min((w - 8 * (c - 1)) / c, ((h - 8 * (f - 1)) / f) * (16 / 9)));
        expect(otro).toBeLessThanOrEqual(m.ancho);
      }
    }
  });
  it("sin lugar no dibuja nada", () => {
    expect(medidaDelMosaico(0, 800, 600).ancho).toBe(0);
    expect(medidaDelMosaico(3, 0, 0).ancho).toBe(0);
  });
});
