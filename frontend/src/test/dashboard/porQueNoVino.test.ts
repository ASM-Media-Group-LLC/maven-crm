import { describe, expect, it } from "vitest";
import { diasSinVenir, horaDeEntrada, llevaDias, partirGente, ultimaVezEnPalabras } from "@/lib/porQueNoVino";

// Alvaro, 07/12/2026: «dice Jackeline didn't come today. ¿Por qué?». El Dashboard dice
// el motivo de cada persona y aparta a quien lleva días sin venir.
const HOY = "2026-12-07";
const bogota = (s: string) => Date.parse(`${s}-05:00`);

describe("el porqué de «no vino»", () => {
  it("cuenta los días de calendario desde su última conexión", () => {
    expect(diasSinVenir(bogota("2026-12-06T23:30:00"), HOY)).toBe(1);
    expect(diasSinVenir(bogota("2026-12-03T12:41:00"), HOY)).toBe(4);
    expect(diasSinVenir(null, HOY)).toBeNull();
  });
  it("con 3 días o más (o nunca) ya no es una falta de hoy", () => {
    expect(llevaDias(bogota("2026-12-05T13:00:00"), HOY)).toBe(false);
    expect(llevaDias(bogota("2026-12-04T13:00:00"), HOY)).toBe(true);
    expect(llevaDias(null, HOY)).toBe(true);
  });
  it("dice la última vez en palabras", () => {
    expect(ultimaVezEnPalabras(bogota("2026-12-06T23:30:00"), HOY, "es")).toBe("ayer");
    expect(ultimaVezEnPalabras(bogota("2026-12-03T12:41:00"), HOY, "es")).toBe("el jueves 3");
    expect(ultimaVezEnPalabras(bogota("2026-11-23T16:08:00"), HOY, "es")).toBe("el 23 de nov");
    expect(ultimaVezEnPalabras(bogota("2026-12-06T23:30:00"), HOY, "en")).toBe("yesterday");
    expect(ultimaVezEnPalabras(bogota("2026-12-03T12:41:00"), HOY, "en")).toBe("Thursday 3");
  });
  it("dice la hora a la que le tocaba", () => {
    expect(horaDeEntrada(bogota("2026-12-07T10:00:00"))).toBe("10:00 AM");
  });
  it("parte la lista: los de hoy y los que llevan días; sin dato, nadie se esconde", () => {
    const filas = [{ userId: "a" }, { userId: "b" }, { userId: "c" }, { userId: "d" }];
    const falta = (f: { userId: string }) => f.userId !== "d"; // «d» está conectado con un problema
    const ultima = { a: bogota("2026-12-06T10:00:00"), b: bogota("2026-11-23T10:00:00"), d: null };
    const r = partirGente(filas, falta, ultima, HOY);
    expect(r.deHoy.map((f) => f.userId)).toEqual(["a", "c", "d"]);
    expect(r.dias.map((f) => f.userId)).toEqual(["b"]);
    expect(partirGente(filas, falta, undefined, HOY).dias).toEqual([]);
  });
});
