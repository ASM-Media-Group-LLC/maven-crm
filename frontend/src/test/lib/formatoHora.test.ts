import { describe, it, expect, afterEach } from "vitest";
import { arreglarAmPm, fijarReloj24, formatUI, horaUI } from "@/lib/formatoHora";
import { a12 } from "@/lib/horaBogota";

// La hora de toda la empresa (Alvaro, 18/11/2026): AM/PM o militar, lo elige el dueño.
const cinco25 = new Date("2026-11-18T17:25:00-05:00");

afterEach(() => fijarReloj24(false));

describe("hora de la empresa", () => {
  it("por defecto AM/PM: «5:25 PM»", () => {
    fijarReloj24(false);
    expect(horaUI(cinco25)).toMatch(/^5:25\s?PM$/);
    expect(a12("17:25")).toBe("5:25 PM");
    expect(formatUI(new Date(2026, 10, 18, 17, 25), "HH:mm")).toMatch(/^5:25\s?PM$/);
  });

  it("con hora militar: «17:25»", () => {
    fijarReloj24(true);
    expect(horaUI(cinco25)).toBe("17:25");
    expect(a12("17:25")).toBe("17:25");
    expect(formatUI(new Date(2026, 10, 18, 17, 25), "HH:mm")).toBe("17:25");
  });

  it("«p. m.» y «pm» quedan como «PM»", () => {
    expect(arreglarAmPm("5:25 p. m.")).toMatch(/^5:25\s?PM$/);
    expect(arreglarAmPm("9:05 a.m.")).toMatch(/^9:05\s?AM$/);
    expect(arreglarAmPm("10:00 pm — 7:00 am")).toMatch(/^10:00\sPM — 7:00\sAM$/);
  });
});

// 09/12/2026: la página de entrada de una reunión AGENDADA (/unirse/…) se rompía
// («This screen ran into a problem») con el reloj en AM/PM: el formato envuelto
// intentaba escribir sobre `format`, que en el prototipo es de solo lectura.
import { instalarFormatoHora } from "@/lib/formatoHora";

describe("Intl.DateTimeFormat envuelto (reloj AM/PM)", () => {
  const FECHA = new Date("2026-12-09T15:00:00Z");
  it("una fecha completa con hora, como la de una reunión agendada, no revienta", () => {
    instalarFormatoHora();
    fijarReloj24(false);
    for (const idioma of ["es", "en"]) {
      const fmt = new Intl.DateTimeFormat(idioma, { dateStyle: "full", timeStyle: "short", timeZone: "America/Bogota" });
      const texto = fmt.format(FECHA);
      expect(texto).toMatch(/10:00\sAM/);
      expect(texto).toMatch(/2026/);
    }
  });
  it("con hour/minute también, y sigue siendo un DateTimeFormat de verdad", () => {
    instalarFormatoHora();
    fijarReloj24(false);
    const fmt = new Intl.DateTimeFormat("es", { hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" });
    expect(fmt.format(FECHA)).toBe("10:00 AM");
    expect(fmt.formatToParts(FECHA).find((p) => p.type === "dayPeriod")?.value).toBe("AM");
    expect(fmt.resolvedOptions().timeZone).toBe("America/Bogota");
    expect(fmt instanceof Intl.DateTimeFormat).toBe(true);
  });
  it("en reloj militar no se toca nada", () => {
    instalarFormatoHora();
    fijarReloj24(true);
    const fmt = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit", timeZone: "America/Bogota" });
    expect(fmt.format(new Date("2026-12-09T20:30:00Z"))).toBe("15:30");
    fijarReloj24(false);
  });
});
