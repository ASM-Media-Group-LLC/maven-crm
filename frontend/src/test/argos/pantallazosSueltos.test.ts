import { describe, expect, it } from "vitest";
import { BLOQUE_MS, bloqueMs, cadaMinValido, inicioDeBloque, medidasJuntas, momentoDelBloque, proximoPantallazo } from "@/lib/pantallazosSueltos";

const vigia = Object.values(import.meta.glob("../../../../supabase/functions/argos-vigia/index.ts", { query: "?raw", import: "default", eager: true }))[0] as string;
const migracion = Object.values(import.meta.glob("../../../../supabase/migrations/20261210090000_capturas_sin_cowork.sql", { query: "?raw", import: "default", eager: true }))[0] as string;

const B = Date.UTC(2026, 11, 9, 15, 0, 0); // 10:00 en Bogotá, inicio de bloque

describe("pantallazos sueltos (como Hubstaff): uno al azar cada 10 minutos", () => {
  it("el momento cae dentro del bloque, lejos de los bordes", () => {
    expect(inicioDeBloque(B + 7 * 60_000)).toBe(B);
    expect(momentoDelBloque(B, 0)).toBe(B + 30_000);
    expect(momentoDelBloque(B, 1)).toBe(B + BLOQUE_MS - 30_000);
    expect(momentoDelBloque(B, Number.NaN)).toBe(B + BLOQUE_MS / 2);
  });
  it("si el momento de este bloque ya pasó o ya se tomó, va al siguiente", () => {
    expect(proximoPantallazo(B + 60_000, null, () => 0.5)).toBe(B + BLOQUE_MS / 2);
    expect(proximoPantallazo(B + 9 * 60_000, null, () => 0.5)).toBe(B + BLOQUE_MS + BLOQUE_MS / 2);
    expect(proximoPantallazo(B + 60_000, B, () => 0.5)).toBe(B + BLOQUE_MS + BLOQUE_MS / 2);
  });
  it("en 6 bloques seguidos sale exactamente uno por bloque", () => {
    let ahora = B, tomado: number | null = null;
    const vistos: number[] = [];
    for (let i = 0; i < 6; i++) {
      const c = proximoPantallazo(ahora, tomado, Math.random);
      tomado = inicioDeBloque(c);
      vistos.push(tomado);
      ahora = c;
    }
    expect(vistos).toEqual([0, 1, 2, 3, 4, 5].map((i) => B + i * BLOQUE_MS));
  });
  it("varias pantallas se juntan una al lado de otra sin pasar de 2400 de ancho", () => {
    expect(medidasJuntas([{ w: 1600, h: 1000 }, { w: 1600, h: 900 }])).toEqual({ ancho: 2400, alto: 750, escala: 0.75 });
    expect(medidasJuntas([{ w: 1600, h: 1000 }])).toEqual({ ancho: 1600, alto: 1000, escala: 1 });
    expect(medidasJuntas([]).ancho).toBe(0);
  });
});

describe("cada empresa elige cada cuánto (1, 3, 5 o 10 minutos)", () => {
  it("solo valen las opciones; cualquier otra cosa es 10", () => {
    expect([1, 3, 5, 10].map(cadaMinValido)).toEqual([1, 3, 5, 10]);
    expect([0, 2, 60, null, "x"].map(cadaMinValido)).toEqual([10, 10, 10, 10, 10]);
    expect(cadaMinValido("3")).toBe(3);
  });
  it("con 1 minuto (Kash) sale uno por minuto, nunca pegado a los bordes", () => {
    const b = bloqueMs(1);
    expect(b).toBe(60_000);
    expect(momentoDelBloque(B, 0, b)).toBe(B + 10_000);
    expect(momentoDelBloque(B, 1, b)).toBe(B + 50_000);
    let ahora = B, tomado: number | null = null;
    const vistos: number[] = [];
    for (let i = 0; i < 10; i++) {
      const c = proximoPantallazo(ahora, tomado, Math.random, b);
      tomado = inicioDeBloque(c, b);
      vistos.push(tomado);
      ahora = c;
    }
    expect(vistos).toEqual(Array.from({ length: 10 }, (_, i) => B + i * b));
  });
  it("la base nace en 10 y solo acepta 1, 3, 5 o 10", () => {
    expect(migracion).toMatch(/capturas_sueltas_min integer not null default 10/);
    expect(migracion).toMatch(/check \(capturas_sueltas_min in \(1, 3, 5, 10\)\)/);
  });
});

describe("no cambia lo de Cowork", () => {
  it("el vigía no usa los pantallazos de la app para «Sin señal» ni «No comparte pantalla»", () => {
    expect(vigia).toContain('if (c.origen !== "escritorio")');
    expect(vigia).toMatch(/select\("user_id, tipo, path, created_at, veredicto, fuera_de_lugar, origen"\)/);
  });
  it("la opción nace apagada para todas las Posiciones y los pantallazos viejos quedan como de Cowork", () => {
    expect(migracion).toMatch(/capturas_sueltas boolean not null default false/);
    expect(migracion).toMatch(/origen text not null default 'cowork'/);
    expect(migracion).not.toMatch(/update public\.posiciones_borrador\s+set capturas_sueltas = true/);
  });
});
