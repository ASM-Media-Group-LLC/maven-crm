import { describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { conCasilla, guardarPermisosPosicion } from "@/lib/posiciones/guardar";
import { casillasCambiadas } from "@/components/roles/FichaPersonaAccesos";

describe("guardar permisos de una Posición (07/12/2026)", () => {
  it("usa posicion_guardar con todos los campos (posicion_aplicar_revision rechazaba registra_*)", async () => {
    rpc.mockResolvedValueOnce({ data: { updated_at: "x" }, error: null });
    await guardarPermisosPosicion({ id: "p1", updated_at: "t0", checks: { a: true }, alcances: {}, acceso_total: false, todas_creadoras: false, registra_horas: false },
      { checks: { a: true, b: true } });
    const [fn, args] = rpc.mock.calls[0];
    expect(fn).toBe("posicion_guardar");
    expect(args._plantilla).toBeNull();
    expect(args._revision).toBe("t0");
    expect(args._cambios.checks).toEqual({ a: true, b: true });
    expect(args._cambios.registra_horas).toBe(false);
  });
  it("falla si la base no confirma", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "no" } });
    await expect(guardarPermisosPosicion({ id: "p", updated_at: "t", checks: {}, alcances: {}, acceso_total: false, todas_creadoras: false })).rejects.toThrow("no");
  });
  it("conCasilla pone, quita o borra una casilla", () => {
    expect(conCasilla({ a: true }, "b", true)).toEqual({ a: true, b: true });
    expect(conCasilla({ a: true }, "a", false)).toEqual({ a: false });
    expect(conCasilla({ a: true }, "a", null)).toEqual({});
  });
});

describe("historial: qué casillas cambiaron", () => {
  it("compara las fotos completas de la Posición", () => {
    const r = casillasCambiadas({ checks: { "N:msg.llamar": true, "Meet|*": true } }, { checks: { "N:msg.llamar": true, "N:meet.crear": true } });
    expect(r).toEqual([
      { clave: "Meet|*", antes: true, ahora: false },
      { clave: "N:meet.crear", antes: null, ahora: true },
    ]);
  });
  it("entiende las fotos viejas (solo la casilla)", () => {
    expect(casillasCambiadas({ "N:cowork.sumar": null }, { "N:cowork.sumar": true })).toEqual([{ clave: "N:cowork.sumar", antes: null, ahora: true }]);
  });
  it("ignora lo que no es una casilla (nombre, fechas)", () => {
    expect(casillasCambiadas({ nombre: "A", checks: {} }, { nombre: "B", checks: {} })).toEqual([]);
  });
});
