import { describe, expect, it, vi } from "vitest";
import { bajarEnPartes, convieneEnPartes, DESDE_BYTES, partesDe } from "@/lib/drive/descargaEnPartes";

// BAJAR UN ARCHIVO GRANDE EN PEDAZOS A LA VEZ (30/11/2026): el túnel del NAS
// deja ~10 MB/s por conexión; 4 a la vez ≈ 26 MB/s.

/** Un «NAS» de mentira que contesta pedazos de `archivo`. */
function nasFalso(archivo: Uint8Array, opciones: { fallarPrimero?: number; status?: number } = {}) {
  let fallas = opciones.fallarPrimero ?? 0;
  const pedidos: string[] = [];
  const traer = vi.fn(async (_url: string, init?: RequestInit) => {
    const rango = String((init?.headers as Record<string, string>).Range);
    pedidos.push(rango);
    if (fallas > 0) { fallas--; throw new TypeError("Failed to fetch"); }
    if (opciones.status) return new Response("no", { status: opciones.status });
    const [, d, h] = rango.match(/bytes=(\d+)-(\d+)/)!;
    return new Response(archivo.slice(Number(d), Number(h) + 1), { status: 206 });
  });
  return { traer: traer as unknown as typeof fetch, pedidos };
}

const archivoDe = (n: number) => Uint8Array.from({ length: n }, (_, i) => i % 251);

describe("cuándo y cómo se parte", () => {
  it("solo grande y con «Guardar como»", () => {
    expect(convieneEnPartes(DESDE_BYTES, true)).toBe(true);
    expect(convieneEnPartes(DESDE_BYTES - 1, true)).toBe(false);
    expect(convieneEnPartes(DESDE_BYTES * 10, false)).toBe(false);
    expect(convieneEnPartes(null, true)).toBe(false);
  });
  it("los pedazos cubren todo sin huecos ni encimarse", () => {
    expect(partesDe(10, 4)).toEqual([[0, 3], [4, 7], [8, 9]]);
    expect(partesDe(8, 4)).toEqual([[0, 3], [4, 7]]);
  });
});

describe("bajarEnPartes", () => {
  it("arma el archivo idéntico, cada pedazo en su lugar", async () => {
    const archivo = archivoDe(1000);
    const destino = new Uint8Array(1000);
    const { traer, pedidos } = nasFalso(archivo);
    const avance: number[] = [];
    await bajarEnPartes({
      url: "u", size: 1000, parte: 128, enParalelo: 4, traer,
      escribir: async (pos, datos) => { destino.set(datos, pos); },
      alAvanzar: (n) => avance.push(n),
    });
    expect(destino).toEqual(archivo);
    expect(pedidos).toHaveLength(8);
    expect(avance[avance.length - 1]).toBe(1000);
  });
  it("si un pedazo falla por la red, lo reintenta", async () => {
    const archivo = archivoDe(300);
    const destino = new Uint8Array(300);
    const { traer } = nasFalso(archivo, { fallarPrimero: 1 });
    await bajarEnPartes({ url: "u", size: 300, parte: 100, traer, esperarMs: () => 0, escribir: async (p, d) => { destino.set(d, p); } });
    expect(destino).toEqual(archivo);
  });
  it("un permiso vencido (403) no se reintenta y corta todo", async () => {
    const { traer, pedidos } = nasFalso(archivoDe(300), { status: 403 });
    await expect(bajarEnPartes({ url: "u", size: 300, parte: 100, enParalelo: 1, traer, esperarMs: () => 0, escribir: async () => {} }))
      .rejects.toThrow(/403/);
    expect(pedidos).toHaveLength(1);
  });
  it("cancelar corta la descarga", async () => {
    const corte = new AbortController();
    corte.abort();
    const { traer } = nasFalso(archivoDe(300));
    await expect(bajarEnPartes({ url: "u", size: 300, parte: 100, traer, senal: corte.signal, escribir: async () => {} }))
      .rejects.toThrow();
  });
});
