import { describe, expect, it } from "vitest";
import { enlaceArgos, genteDebajoDe, modoDelTablero } from "@/lib/tableroPorPersona";
import { conProblemaAhora, noHaVenido, numerosArgosHoy, type FilaTurno } from "@/lib/turnoTabla";

// EL DASHBOARD POR PERSONA (Alvaro, 01/12/2026): el dueño ve la empresa, el jefe su
// gente, el empleado lo suyo. Y la franja de Argos cuenta con las MISMAS funciones
// que Argos · Turno, para que los números nunca salgan distintos.
type Glob = { glob: (p: string | string[], o: Record<string, unknown>) => Record<string, string> };
const fuentes = (import.meta as unknown as Glob).glob(
  ["/frontend/src/components/hr/TurnoTabla.tsx", "/frontend/src/pages/centro/CentroDeOperaciones.tsx"],
  { query: "?raw", import: "default", eager: true },
);
const fuente = (fin: string) => Object.entries(fuentes).find(([r]) => r.endsWith(fin))?.[1] ?? "";

describe("qué Dashboard ve cada quien", () => {
  it("dueño, jefe o empleado", () => {
    expect(modoDelTablero({ esDueno: true, esAdmin: true, tieneGente: false })).toBe("dueno");
    expect(modoDelTablero({ esDueno: false, esAdmin: true, tieneGente: null })).toBe("jefe");
    expect(modoDelTablero({ esDueno: false, esAdmin: false, tieneGente: true })).toBe("jefe");
    expect(modoDelTablero({ esDueno: false, esAdmin: false, tieneGente: false })).toBe("empleado");
  });
  it("mientras no se sabe, no se decide (nada a medias)", () => {
    expect(modoDelTablero({ esDueno: null, esAdmin: true, tieneGente: true })).toBeNull();
    expect(modoDelTablero({ esDueno: false, esAdmin: false, tieneGente: null })).toBeNull();
  });
});

describe("la gente de un jefe = la que cuelga de su grupo (como persona_debajo_de)", () => {
  const org = {
    grupos: [
      { id: "op", nombre: "Operación", padre_id: null, orden: 0 },
      { id: "chat", nombre: "Chat", padre_id: "op", orden: 0 },
      { id: "noche", nombre: "Noche", padre_id: "chat", orden: 0 },
      { id: "ventas", nombre: "Ventas", padre_id: null, orden: 1 },
    ],
    personas: [
      { id: "jefa", nombre: "Jefa", avatar_url: null, grupo_id: "op", dueno: false, posiciones: [] },
      { id: "par", nombre: "Par", avatar_url: null, grupo_id: "op", dueno: false, posiciones: [] },
      { id: "ana", nombre: "Ana", avatar_url: null, grupo_id: "chat", dueno: false, posiciones: [] },
      { id: "luis", nombre: "Luis", avatar_url: null, grupo_id: "noche", dueno: false, posiciones: [] },
      { id: "eva", nombre: "Eva", avatar_url: null, grupo_id: "ventas", dueno: false, posiciones: [] },
      { id: "alvaro", nombre: "Alvaro", avatar_url: null, grupo_id: "chat", dueno: true, posiciones: [] },
    ],
  };
  it("los de abajo a cualquier profundidad; ni su propio grupo, ni otros, ni el dueño", () => {
    expect([...genteDebajoDe(org, "jefa")].sort()).toEqual(["ana", "luis"]);
    expect([...genteDebajoDe(org, "luis")]).toEqual([]);
    expect([...genteDebajoDe(org, "nadie")]).toEqual([]);
  });
});

describe("la franja de Argos del Dashboard = Argos · Turno", () => {
  const fila = (userId: string, x: Partial<FilaTurno>): FilaTurno =>
    ({ userId, activoAhora: false, situacion: "desconectado", noVino: false, llegada: null, noLlegaMin: null, inactivo: false, diaLibre: null, ...x }) as FilaTurno;
  const filas = [
    fila("a", { activoAhora: true, situacion: "trabajando", llegada: 1 }),
    fila("b", { activoAhora: true, situacion: "sinCamPant", llegada: 1 }),
    fila("c", { situacion: "sinInternet", llegada: 1 }),
    fila("d", { noVino: true }),
    fila("e", { noLlegaMin: 12 }),
    fila("f", { noVino: true, diaLibre: { motivo: null } }),
  ];
  it("cuenta activos, con problemas y no vinieron con las mismas reglas", () => {
    expect(numerosArgosHoy(filas)).toEqual({ activos: 2, problemas: 2, noVinieron: 2 });
    expect(numerosArgosHoy(filas, new Set(["a", "d"]))).toEqual({ activos: 1, problemas: 0, noVinieron: 1 });
    expect(conProblemaAhora(filas[1])).toBe(true);
    expect(noHaVenido(filas[5])).toBe(false);
  });
  it("Argos usa esas mismas funciones y abre la vista que pide el Dashboard", () => {
    const tabla = fuente("TurnoTabla.tsx");
    expect(tabla).toContain('k === "problemas" ? conProblemaAhora(f)');
    expect(tabla).toContain(": k === \"noVinieron\" ? noHaVenido(f)");
    expect(tabla).toContain('params.get("ver")');
    expect(tabla).toContain('useState(params.get("turno") === "todos")');
    expect(tabla).toContain('params.get("gente") === "mia"');
    expect(enlaceArgos("problemas", false)).toBe("/hr/monitor-ia?t=turno&ver=problemas&turno=todos");
    expect(enlaceArgos("noVinieron", true)).toBe("/hr/monitor-ia?t=turno&ver=noVinieron&turno=todos&gente=mia");
  });
  it("el Dashboard cuenta con las filas de useTurnoTabla y ya no vigila gente", () => {
    const c = fuente("CentroDeOperaciones.tsx");
    expect(c).toContain("useTurnoTabla(hoy, true, veArgos === true)");
    expect(c).toContain("numerosArgosHoy(turnoQ.data.filas, miGente)");
    for (const x of ["NumerosDelInicio", "QuienEstaBajando", "PulsoEquipoVivo", "PuntualidadSemana"]) expect(c).not.toContain(x);
  });
});
