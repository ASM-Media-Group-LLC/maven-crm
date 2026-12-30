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

it("sala estricta no equivale a turno confirmado con entrada y condiciones aceptadas", async () => {
  const { actualizarRequisitos, motivoSinAvisos } = await import("@/lib/turnoActivo");
  const t = { aplica: true, obligatorio: false, abierta: true, horario_confirmado: true, terminos_ok: true,
    turno_inicio: "2026-12-30T05:00:00Z", turno_fin: "2026-12-30T13:00:00Z" };
  const hora = Date.parse(t.turno_inicio);
  actualizarRequisitos(t, hora - 1);
  expect(motivoSinAvisos()).toBe("turno");
  actualizarRequisitos({ ...t, abierta: false }, hora);
  expect(motivoSinAvisos()).toBe("entrada");
  actualizarRequisitos({ ...t, horario_confirmado: false }, hora);
  expect(motivoSinAvisos()).toBe("horario");
  actualizarRequisitos({ ...t, terminos_ok: false }, hora);
  expect(motivoSinAvisos()).toBe("entrada");
  actualizarRequisitos(t, hora);
  expect(motivoSinAvisos()).toBeNull();
});
