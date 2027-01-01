import { describe, expect, it } from "vitest";
import { agruparInforme, diaInforme, intervaloInforme, textoInforme, type MuestraDia } from "@/lib/actividadInforme";

const hoy = "2026-12-30";
const registro: MuestraDia = {
  persona: "1", nombre: "Prueba", dia: hoy, capturas: 5, revisadas: 2, ia: 1, ruta: "b", nas: false,
  ultima: hoy + "T13:00:00Z", revision: null, actividad: null, senales: [],
};

describe("Informe de actividad de Argos", () => {
  it("muestra la semana en curso desde el primer día, incluso si es lunes", () => {
    expect(intervaloInforme(hoy, true, hoy)).toMatchObject({ desde: "2026-12-28", hasta: hoy, siguiente: "2027-01-04" });
    expect(intervaloInforme("2026-12-28", true, "2026-12-28").hasta).toBe("2026-12-28");
    expect(intervaloInforme("2026-12-21", true, hoy).hasta).toBe("2026-12-27");
    expect(agruparInforme([registro])).toEqual([registro]);
  });
  it("respeta el día de la notificación y rechaza las fechas inexistentes o futuras", () => {
    expect(diaInforme("2026-12-21", hoy)).toBe("2026-12-21");
    for (const valor of [null, "2026-02-30", "2027-01-01", "1", "2026-00-12"]) expect(diaInforme(valor, hoy)).toBe(hoy);
  });
  it("suma sin duplicar personas ni atribuir una revisión antigua a la última pantalla", () => {
    const antes = { ...registro, dia: "2026-12-29", ultima: "2026-12-29T13:00:00Z", ruta: "a",
      actividad: "Editor", revision: "2026-12-29T12:00:00Z",
      senales: [{ hora: "2026-12-29T11:00:00Z", motivo: null, ruta: "otra", nas: true }] };
    for (const filas of [[registro, antes], [antes, registro]]) {
      const personas = agruparInforme(filas);
      expect(personas).toHaveLength(1);
      expect(personas[0]).toMatchObject({ capturas: 10, revisadas: 4, ia: 2, actividad: "Editor", revision: antes.revision, ruta: "b", ultima: registro.ultima });
      expect(personas[0].senales).toHaveLength(1);
    }
    expect(agruparInforme([registro, { ...registro, persona: "2" }])).toHaveLength(2);
    expect(textoInforme(" ÁNGEL ")).toBe("angel");
  });
});
