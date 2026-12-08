import { describe, expect, it } from "vitest";
import { OPCIONES } from "@/lib/roles/guia";
import { casillasDelTema, checksConNivel, escalonDe, nivelActual, nivelesDelTema } from "@/lib/roles/niveles";

describe("niveles por tema (07/12/2026)", () => {
  it("cada casilla del catálogo cae en Ver, Hacer, Administrar o «aparte»", () => {
    const claves = OPCIONES.filter((o) => o.fuente.tipo === "check").map((o) => (o.fuente as { clave: string }).clave);
    expect(claves.length).toBeGreaterThan(100);
    for (const c of claves) expect([null, 1, 2, 3]).toContain(escalonDe(c));
  });
  it("las marcas (Es de RR. HH., apps ajenas…) no las toca ningún nivel", () => {
    expect(escalonDe("N:rrhh.es")).toBeNull();
    expect(escalonDe("N:argos.apps_ajenas")).toBeNull();
    const conMarca = checksConNivel({ "N:rrhh.es": true }, "gente", 0);
    expect(conMarca["N:rrhh.es"]).toBe(true);
  });
  it("lo peligroso es Administrar", () => {
    for (const c of ["N:drive.borrar", "N:usr.desactivar", "N:pos.permisos", "Finanzas|Nómina", "Tickets|Eliminar Ticket", "N:argos.ajustes"]) expect(escalonDe(c)).toBe(3);
    expect(escalonDe("Meet|*")).toBe(1);
    expect(escalonDe("N:msg.llamar")).toBe(2);
  });
  it("poner un nivel prende hasta ese escalón y apaga lo de arriba, sin tocar otros temas", () => {
    const n = checksConNivel({ "Finanzas|Nómina": true }, "oficina", 2);
    const cs = casillasDelTema("oficina");
    for (const c of cs) expect(!!n[c.clave]).toBe(c.escalon <= 2);
    expect(n["Finanzas|Nómina"]).toBe(true);
    expect(nivelActual("oficina", (c) => n[c] === true)).toBe(2);
  });
  it("Nada apaga todo el tema; mezclas sueltas son «A medida»", () => {
    const todo = checksConNivel({}, "cowork", 3);
    expect(nivelActual("cowork", (c) => todo[c] === true)).toBe(3);
    const nada = checksConNivel(todo, "cowork", 0);
    expect(nivelActual("cowork", (c) => nada[c] === true)).toBe(0);
    expect(nivelActual("cowork", (c) => c === "N:cowork.sumar")).toBe("medida");
  });
  it("solo salen los niveles que cambian algo (Mensajes no tiene «Ver»)", () => {
    expect(nivelesDelTema("mensajes")).toEqual([0, 2, 3]);
    expect(nivelesDelTema("cowork")).toEqual([0, 1, 2, 3]);
  });
});
