import { describe, it, expect } from "vitest";

// Alvaro, 09/12/2026: «está la fecha, falta la hora, y hace cuántos minutos entró».

const pagina = Object.values(import.meta.glob("../../pages/correo/CorreoPage.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const fecha = pagina.slice(pagina.indexOf("function fechaCorta"), pagina.indexOf("function fechaCompleta"));

describe("la fecha de cada fila del correo", () => {
  it("recién llegado dice hace cuántos minutos", () => {
    expect(fecha).toMatch(/if \(min >= 1 && min < 60\) return traducir\("mail\.ago\.min", \{ n: min \}\);/);
    expect(fecha).toMatch(/traducir\("mail\.ago\.now"\)/);
  });

  it("hoy: la hora y hace cuántas horas", () => {
    expect(fecha).toMatch(/traducir\("mail\.ago\.hours", \{ n: Math\.floor\(min \/ 60\) \}\)/);
  });

  it("otros días: el día CON su hora", () => {
    expect(fecha).toMatch(/formatUI\(d, "d MMM, HH:mm", \{ locale: formatoUi\.fechas \}\)/);
    expect(fecha).toMatch(/formatUI\(d, "d MMM yy, HH:mm", \{ locale: formatoUi\.fechas \}\)/);
  });

  it("los minutos avanzan solos", () => {
    expect(pagina).toMatch(/window\.setInterval\(\(\) => setMinuto\(\(n\) => n \+ 1\), 60_000\)/);
  });
});
