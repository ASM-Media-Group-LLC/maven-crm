import { describe, expect, it } from "vitest";
import { BARRA_AVANCE, COLOR_BARRA, COLOR_FRANJA, LEYENDA_FRANJA, nivelDeFalta, nivelDeParte, PASTILLA, PASTILLA_AVANCE } from "@/components/hr/PiezasShift";
import { armarFila, instanteBogota, listaDeSalidas, type TipoFranja } from "@/lib/turnoTabla";

// LOS COLORES DE LA BARRA = LOS DE LA LEYENDA (Alvaro, 29/11/2026: marcó con un círculo
// la ficha ámbar «Sin cámara o pantalla» y las barras: «no coinciden»). Cada pedazo que
// sale en una barra tiene su ficha en la leyenda con la MISMA clase, y al revés. El rojo
// es solo la rayita del aviso de Argos.

// Record<TipoFranja, true>: si mañana se agrega un tipo nuevo, esto no compila hasta sumarlo.
const TODOS: Record<TipoFranja, true> = { trabajo: true, comida: true, bano: true, pausa: true, sin_camara: true, sin_pantalla: true, corte: true };
const TIPOS = Object.keys(TODOS) as TipoFranja[];

describe("barra y leyenda de Shift", () => {
  it("cada tipo de la franja está en la leyenda con la misma clase", () => {
    for (const tipo of TIPOS) {
      const item = LEYENDA_FRANJA.find((x) => x.tipos?.includes(tipo));
      expect(item, `«${tipo}» no está en la leyenda`).toBeTruthy();
      expect(item!.color).toBe(COLOR_FRANJA[tipo]);
    }
  });

  it("y al revés: cada ficha de la leyenda es un color que sale en la barra", () => {
    for (const x of LEYENDA_FRANJA) {
      if (x.raya) { expect(x.color).toBe(COLOR_BARRA.aviso); continue; }
      expect(x.tipos?.length).toBeGreaterThan(0);
      for (const tipo of x.tipos!) expect(COLOR_FRANJA[tipo]).toBe(x.color);
    }
    // El rojo del aviso no se usa para ningún pedazo (sin internet es gris rayado).
    expect(Object.values(COLOR_FRANJA)).not.toContain(COLOR_BARRA.aviso);
    expect(COLOR_FRANJA.corte).toBe(COLOR_BARRA.corte);
  });

  it("los pedazos que arma un día real tienen su ficha", () => {
    const D = "2026-11-29";
    const h = (x: string) => instanteBogota(D, x);
    const f = armarFila(D, {
      userId: "u", nombre: "X",
      horario: { entrada: "08:00:00", salida: "16:00:00", toleranciaMin: 5, confirmado: true, comidaMin: 60, banoMin: 10 },
      segmentos: ["activo", "sin_camara", "sin_pantalla", "fuera_de_camara", "pausa", "sin_conexion", "meet"].map((estado, i) => ({ estado, inicio: h(`0${8 + i}:00`.slice(-5)), fin: h(`0${8 + i}:40`.slice(-5)) })),
      pausas: [{ kind: "almuerzo", inicio: h("12:31"), fin: h("13:02"), autoCerrada: false }, { kind: "bano", inicio: h("10:05"), fin: h("10:14"), autoCerrada: false }],
      avisos: [], marcas: [],
    }, h("15:00"));
    for (const x of f.franja) expect(LEYENDA_FRANJA.some((l) => l.color === COLOR_FRANJA[x.tipo]), x.tipo).toBe(true);
    expect(f.banoTramos).toEqual([{ inicio: h("10:05"), fin: h("10:14") }]);
  });

  it("la barra de avance y su pastilla van con el mismo nivel", () => {
    expect(nivelDeFalta(0)).toBe("trabajo");
    expect(nivelDeFalta(17)).toBe("sinCamara");
    expect(nivelDeFalta(90)).toBe("aviso");
    expect(nivelDeParte(0.95)).toBe("trabajo");
    expect(BARRA_AVANCE.sinCamara).toBe(COLOR_BARRA.sinCamara);
    expect(BARRA_AVANCE.trabajo).toBe(COLOR_BARRA.trabajo);
    expect(PASTILLA_AVANCE.sinCamara).toBe(PASTILLA.sinCamara);
  });

  it("las salidas salen en orden, las primeras 4 y cuántas más", () => {
    const xs = [5, 1, 3, 2, 4, 6].map((i) => ({ inicio: i * 3_600_000, fin: i * 3_600_000 + 9 * 60_000 }));
    const r = listaDeSalidas(xs, 0);
    expect(r.items.map((x) => x.inicio)).toEqual([1, 2, 3, 4].map((i) => i * 3_600_000));
    expect(r.items[0].min).toBe(9);
    expect(r.mas).toBe(2);
    expect(listaDeSalidas([{ inicio: 0, fin: null }], 5 * 60_000).items[0].min).toBe(5);
  });
});
