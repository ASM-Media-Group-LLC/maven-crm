import { describe, it, expect } from "vitest";
import { enHoras, minutosEnHorasEnPlantilla } from "@/lib/duracion";

// Alvaro, 18/11/2026: «dame en horas en toda la plataforma, no 538 min».
describe("minutos en horas", () => {
  it("hasta 59 en minutos; de 60 en adelante en horas", () => {
    expect(enHoras(45)).toBe("45 min");
    expect(enHoras(538)).toBe("8 h 58 min");
    expect(enHoras(433)).toBe("7 h 13 min");
    expect(enHoras(120)).toBe("2 h");
  });

  it("el traductor cambia «{n} min» por horas cuando n llega a 60", () => {
    expect(minutosEnHorasEnPlantilla("hace {n} min", { n: 272 })).toBe("hace 4 h 32 min");
    expect(minutosEnHorasEnPlantilla("Lleva {n} minutos así", { n: 90 })).toBe("Lleva 1 h 30 min así");
    expect(minutosEnHorasEnPlantilla("hace {n} min", { n: 12 })).toBe("hace {n} min");
    expect(minutosEnHorasEnPlantilla("{u} de {g} min", { u: 70, g: 15 })).toBe("{u} de {g} min");
  });
});

// Formato acordado el 01/12/2026 (preguntas y respuestas con el dueño).
import { enHoras as eh, enTiempo, tiempoHablado, minutosEnHorasEnTexto } from "@/lib/duracion";
describe("tiempos humanos (01/12/2026)", () => {
  it("horas y minutos; días desde 24 h", () => {
    expect(eh(238)).toBe("3 h 58 min");
    expect(eh(45)).toBe("45 min");
    expect(eh(240)).toBe("4 h");
    expect(eh(1590)).toBe("1 d 2 h");
    expect(eh(2880)).toBe("2 d");
  });
  it("segundos solo bajo la hora", () => {
    expect(enTiempo(40)).toBe("40 s");
    expect(enTiempo(95)).toBe("1 min 35 s");
    expect(enTiempo(3700)).toBe("1 h 2 min");
  });
  it("para la voz, con palabras", () => {
    expect(tiempoHablado(238)).toBe("3 horas y 58 minutos");
    expect(tiempoHablado(1)).toBe("1 minuto");
    expect(tiempoHablado(1500)).toBe("1 día y 1 hora");
  });
  it("arregla textos ya armados (avisos de Argos, notificaciones)", () => {
    expect(minutosEnHorasEnTexto("Conectado sin compartir pantalla hace 238 min")).toBe("Conectado sin compartir pantalla hace 3 h 58 min");
    expect(minutosEnHorasEnTexto("Baño 12 min (límite 15)")).toBe("Baño 12 min (límite 15)");
  });
});
