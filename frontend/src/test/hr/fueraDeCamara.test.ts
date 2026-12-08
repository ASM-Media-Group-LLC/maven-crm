import { describe, expect, it } from "vitest";
import { fueraDeCamara, type Aviso, type TramoFranja } from "@/lib/turnoTabla";
import { COLOR_BARRA, COLOR_FRANJA, LEYENDA_FRANJA } from "@/components/hr/PiezasShift";

// Alvaro, 07/12/2026: «lo más importante que quiero saber es si tuvieron reporte de no
// estar en la cámara, si la cámara no los vio». En Argos → Turno: la frase «Fuera de
// cámara 3 veces · 12 min», su color en la barra y la casilla que deja solo a esa gente.
const M = 60_000;
const t0 = Date.parse("2026-12-07T16:00:00-05:00");
const tramo = (tipo: TramoFranja["tipo"], desdeMin: number, durMin: number): TramoFranja => ({ tipo, inicio: t0 + desdeMin * M, fin: t0 + (desdeMin + durMin) * M });
const aviso = (tipo: string, min: number): Aviso => ({ tipo, at: t0 + min * M, escalado: false, cerrado: true });

describe("fuera de cámara", () => {
  it("nadie fuera de cámara: null (ni pantalla ni baño cuentan)", () => {
    expect(fueraDeCamara({ franja: [tramo("trabajo", 0, 60), tramo("sin_pantalla", 60, 5), tramo("bano", 70, 4)], avisosDet: [aviso("sin_pantalla", 61)] })).toBeNull();
  });
  it("cuenta los ratos de un minuto o más y suma el tiempo", () => {
    const r = fueraDeCamara({ franja: [tramo("sin_camara", 10, 4), tramo("trabajo", 14, 30), tramo("sin_camara", 44, 8)], avisosDet: [] });
    expect(r).toEqual({ veces: 2, min: 12 });
  });
  it("el aviso de Argos y su rato son la misma vez; un aviso suelto cuenta aparte", () => {
    const r = fueraDeCamara({
      franja: [tramo("sin_camara", 10, 4)],
      avisosDet: [aviso("camara_apagada", 11), aviso("fuera_cuadro", 90), aviso("sin_pantalla", 95)],
    });
    expect(r).toEqual({ veces: 2, min: 4 });
  });
  it("pedacitos pegados son un solo rato", () => {
    const r = fueraDeCamara({ franja: [tramo("sin_camara", 10, 1), tramo("sin_camara", 11, 2)], avisosDet: [] });
    expect(r).toEqual({ veces: 1, min: 3 });
  });
  it("tiene su color en la barra, distinto de «sin pantalla» y del aviso, y sale en la leyenda", () => {
    expect(COLOR_FRANJA.sin_camara).toBe(COLOR_BARRA.fueraCamara);
    expect(COLOR_FRANJA.sin_camara).not.toBe(COLOR_FRANJA.sin_pantalla);
    expect(COLOR_FRANJA.sin_camara).not.toBe(COLOR_BARRA.aviso);
    expect(LEYENDA_FRANJA.find((x) => x.tipos?.includes("sin_camara"))?.etq).toBe("hr.turno.franja.fueraCamara");
  });
});

const tabla = Object.values(import.meta.glob("../../components/hr/TurnoTabla.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
const cabeza = Object.values(import.meta.glob("../../components/hr/CabezaShift.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
describe("fuera de cámara en la pantalla", () => {
  it("la frase va bajo la barra y la casilla de arriba filtra", () => {
    expect(tabla).toContain('data-testid="fuera-camara"');
    expect(tabla).toContain('k === "fueraCamara" ? fueraDeCamara(f) != null');
    expect(cabeza).toContain('["fueraCamara", String(numeros.fueraCamara), null, "hr.turno.num2.fueraCamara"');
  });
});

// PASO 2 · «Lo que pasó» (07/12/2026): resumen arriba, lo repetido junto y lo grave primero.
describe("lo que pasó: resumen y orden", () => {
  it("el resumen cuenta lo grave por situación y la cámara como la fila de Shift", async () => {
    const { resumenDeLoGrave, eventosDelDia } = await import("@/components/hr/TurnoTabla");
    const f = {
      franja: [tramo("trabajo", 0, 10), tramo("sin_camara", 10, 4), tramo("bano", 30, 5)],
      avisosDet: [aviso("camara_apagada", 11), { ...aviso("fuera_cowork", 60), cerradoAt: t0 + 63 * M }],
      marcasAviso: [], turnoInicio: t0, turnoFin: t0 + 480 * M,
    } as unknown as Parameters<typeof eventosDelDia>[0];
    const r = resumenDeLoGrave(f, eventosDelDia(f));
    expect(r).toEqual([{ k: "camara", veces: 1, seg: 240 }, { k: "cowork", veces: 1, seg: 180 }]);
  });
  it("la lista junta lo repetido, pone lo grave arriba y deja pausas e internet abajo", () => {
    expect(tabla).toContain('const SITUACION_NORMAL = new Set<TemaLlamado>(["pausas", "internet"]);');
    expect(tabla).toContain("const clave = `${tema}|${que}`;");
    expect(tabla).toContain('if (g.items.length === 1) return renglon(g.items[0], false);');
    expect(tabla).toContain('data-testid="resumen-grave"');
  });
});

// EL DISEÑO DE «LO QUE PASÓ» (08/12/2026, «mejorar diseño»): un renglón por cosa, los
// números de arriba filtran, y la foto de prueba va en el renglón de cámara.
describe("lo que pasó: un renglón por cosa y su foto", () => {
  it("el aviso de cámara y su rato son UN renglón, y la pantalla va aparte", async () => {
    const { incidentesDe, eventosDelDia, situacionDe, resumenDelDia } = await import("@/components/hr/TurnoTabla");
    const f = {
      franja: [tramo("trabajo", 0, 10), tramo("sin_camara", 10, 4), tramo("sin_pantalla", 14, 3), tramo("bano", 30, 5)],
      avisosDet: [aviso("camara_apagada", 11), aviso("fuera_cuadro", 100)],
      marcasAviso: [], turnoInicio: t0, turnoFin: t0 + 480 * M,
    } as unknown as Parameters<typeof eventosDelDia>[0];
    const ev = eventosDelDia(f);
    const inc = incidentesDe(ev);
    const camara = inc.filter((x) => situacionDe(x.x) === "camara");
    expect(camara).toHaveLength(2);                      // el rato (con su aviso) y el aviso suelto
    expect(camara[0].x.tipo).toBe("sin_camara");
    expect(camara[0].avisos.map((a) => a.tipo)).toEqual(["camara_apagada"]);
    expect(inc.filter((x) => situacionDe(x.x) === "pantalla")).toHaveLength(1);
    // Los números de arriba dicen lo mismo que los renglones de abajo.
    const r = resumenDelDia(f, ev);
    expect(r.find((x) => x.k === "camara")?.veces).toBe(camara.length);
    expect(r.find((x) => x.k === "pausas")?.grave).toBe(false);
  });
  it("elige la foto de cuando dejó de verlo y la de cuando volvió", async () => {
    const { fotosDeCamara } = await import("@/components/hr/PruebaDelMomento");
    const foto = (id: string, min: number, cara: boolean | null, tipo = "camara") =>
      ({ id, tipo, path: id, nasPath: null, enNas: false, fueraDeLugar: null, veredicto: null, caraVisible: cara, perdonado: false, createdAt: new Date(t0 + min * M).toISOString() });
    const capturas = [foto("antes", 5, true), foto("pant", 10.5, null, "pantalla"), foto("sinCara", 10.5, false), foto("sinCara2", 12, false), foto("volvio", 14.5, true), foto("tarde", 30, true)];
    const r = fotosDeCamara(capturas as never, t0 + 10 * M, t0 + 14 * M);
    expect(r.momento?.id).toBe("sinCara");
    expect(r.volver?.id).toBe("volvio");
    // Sigue así (no ha vuelto): no hay foto de vuelta.
    expect(fotosDeCamara(capturas as never, t0 + 10 * M, null).volver).toBeNull();
    // Cámara apagada: no hubo foto al momento, pero sí al volver.
    const apagada = fotosDeCamara([foto("volvio", 14.2, true)] as never, t0 + 10 * M, t0 + 14 * M);
    expect(apagada.momento).toBeNull();
    expect(apagada.volver?.id).toBe("volvio");
  });
  it("los números de arriba son el filtro y el renglón de cámara lleva sus fotos", () => {
    expect(tabla).toContain('role="tablist"');
    expect(tabla).toContain("setSit(activa ? null : r.k)");
    expect(tabla).not.toContain('{ k: null as TemaLlamado | null, n: eventos.length }');
    expect(tabla).toContain('{fotos && d.deCamara && (');
  });
});

// EL TABLERO (08/12/2026, «más como un dashboard… con animaciones… las rueditas») y la
// ventanita al tocar la raya («miro la línea roja y digo, ¿qué pasó en ese pedacito?»).
describe("la ficha como tablero", () => {
  it("el resumen: el número que sube y los colores del tema (las ruedas se quitaron el 08/12/2026)", () => {
    const piezas = Object.values(import.meta.glob("../../components/hr/PiezasTablero.tsx", { query: "?raw", import: "default", eager: true }))[0] as string;
    expect(tabla).toContain("const pctVisto = useSube(");
    expect(piezas).toContain('bien: "text-success dark:text-success/55", ojo: "text-warning dark:text-warning/55", mal: "text-destructive"');
    expect(piezas).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);          // ningún color inventado
    expect(piezas).toContain("prefers-reduced-motion");
  });
  it("tocar un pedazo de la raya abre su ventanita y ya no sale el signo de interrogación", () => {
    expect(tabla).toContain("onClick={() => setVentana(i)}");
    expect(tabla).not.toContain("cursor-help transition-opacity");
    expect(tabla).toContain('data-testid="leyenda-raya"');
  });
});

