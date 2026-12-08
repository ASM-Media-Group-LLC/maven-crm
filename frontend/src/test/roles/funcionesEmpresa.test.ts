import { describe, expect, it } from "vitest";
import { casillaVale, pasoDe, puedeMover, resumen, type FuncionEmpresa } from "@/lib/funcionesEmpresa";

const f = (x: Partial<FuncionEmpresa>): FuncionEmpresa => ({
  funcion: "planilla", claves: ["N:planilla.gestionar"], dueno: false, admin: false,
  dueno_por: null, dueno_at: null, admin_por: null, admin_at: null, posiciones: [], ...x,
});

describe("cascada Dueño → Admin → RR. HH.", () => {
  it("cada función está en un solo escalón", () => {
    expect(pasoDe(f({}))).toBe("apagada");
    expect(pasoDe(f({ dueno: true }))).toBe("espera_admin");
    expect(pasoDe(f({ dueno: true, admin: true }))).toBe("espera_rrhh");
    expect(pasoDe(f({ dueno: true, admin: true, posiciones: ["Soporte"] }))).toBe("en_uso");
  });
  it("si el Dueño la apaga, lo de abajo no cuenta aunque siga guardado", () => {
    expect(pasoDe(f({ dueno: false, admin: true, posiciones: ["Soporte"] }))).toBe("apagada");
  });
  it("cada nivel mueve solo su interruptor", () => {
    expect(puedeMover("dueno", "dueno", f({}))).toBe(true);
    expect(puedeMover("admin", "dueno", f({}))).toBe(false);
    expect(puedeMover("rrhh", "dueno", f({}))).toBe(false);
    expect(puedeMover(null, "dueno", f({}))).toBe(false);
  });
  it("el Admin no pone en marcha lo que el Dueño no encendió", () => {
    expect(puedeMover("admin", "admin", f({}))).toBe(false);
    expect(puedeMover("admin", "admin", f({ dueno: true }))).toBe(true);
    expect(puedeMover("dueno", "admin", f({ dueno: true }))).toBe(true);
    expect(puedeMover("rrhh", "admin", f({ dueno: true }))).toBe(false);
  });
  it("una casilla de una función apagada no vale; las demás sí", () => {
    expect(casillaVale("N:planilla.mia", ["N:planilla.mia"])).toBe(false);
    expect(casillaVale("N:msg.llamar", ["N:planilla.mia"])).toBe(true);
    expect(casillaVale("N:planilla.mia", undefined)).toBe(true);
  });
  it("los números de arriba cuadran con la lista", () => {
    const r = resumen([f({}), f({ dueno: true }), f({ dueno: true, admin: true }), f({ dueno: true, admin: true, posiciones: ["A"] }), f({ admin: true, posiciones: ["A"] })]);
    expect(r).toEqual({ total: 5, encendidas: 3, enMarcha: 2, enUso: 1 });
  });
});
