import { afterEach, beforeEach, expect, it } from "vitest";
import { avisoLocalEncuadre } from "@/lib/avisoLocalEncuadre";
import { marcarPausa } from "@/lib/coworkPausa";
import { marcarEnTurno } from "@/lib/turnoActivo";
import { fijarReglas, PRESETS } from "@/lib/coworkReglas";
import { latirEnLlamada, salirDeLlamada } from "@/lib/llamadaEnMaven";

beforeEach(() => { fijarReglas(PRESETS.estricto); });
afterEach(() => { marcarPausa(false); marcarEnTurno(true); salirDeLlamada(); fijarReglas(null); });

it("sala estricta: avisa al minuto continuo y distingue poca luz, sin duplicar", () => {
  const leer = avisoLocalEncuadre();
  for (let i = 0; i < 120000; i += 3000)
    expect(leer(true, true, i)).toBe(i === 60000 ? "luz" : null);
  expect(leer(true, false, 120000)).toBe("encuadre");
  expect(leer(false, false, 123000)).toBeNull();
  expect(leer(true, false, 190000)).toBeNull();
});
it.each(["turno", "pausa", "llamada", "regla", "sin cuadros"])("no acumula tiempo en %s", (caso) => {
  const leer = avisoLocalEncuadre();
  for (let i = 0; i < 60000; i += 3000) expect(leer(true, false, i)).toBeNull();
  if (caso === "turno") marcarEnTurno(false);
  if (caso === "pausa") marcarPausa(true);
  if (caso === "llamada") latirEnLlamada();
  if (caso === "regla") fijarReglas({ ...PRESETS.estricto, encuadre: { ...PRESETS.estricto.encuadre, activa: false } });
  if (caso !== "sin cuadros") expect(leer(true, false, 60000)).toBeNull();
  marcarPausa(false); marcarEnTurno(true); salirDeLlamada(); fijarReglas(PRESETS.estricto);
  expect(leer(true, false, caso === "sin cuadros" ? 78000 : 63000)).toBeNull();
});
