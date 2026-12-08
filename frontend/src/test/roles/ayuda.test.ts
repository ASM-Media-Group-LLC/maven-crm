import { describe, it, expect } from "vitest";
import { AYUDA, GRUPOS_DE, ayudaDe, seSueleDar, tipoDePuesto } from "@/lib/roles/ayuda";
import { OPCIONES } from "@/lib/roles/guia";

// LA AYUDA PARA DECIDIR (Alvaro, 07/12/2026). Solo informa y marca: nunca prende nada.
describe("ayuda de cada función", () => {
  it("cada clave con ayuda existe en el catálogo, y lo que «va junto» también", () => {
    const claves = new Set(OPCIONES.flatMap((o) => (o.fuente.tipo === "check" ? [o.fuente.clave] : [])));
    for (const [clave, a] of Object.entries(AYUDA)) {
      expect(claves.has(clave), clave).toBe(true);
      for (const j of a.junto ?? []) expect(claves.has(j), `${clave} → ${j}`).toBe(true);
    }
  });

  it("todo el tema Llamadas tiene ayuda y cae en un grupito", () => {
    const grupos = GRUPOS_DE.llamadas ?? [];
    for (const o of OPCIONES.filter((x) => x.seccion === "llamadas" && x.fuente.tipo === "check")) {
      const a = ayudaDe((o.fuente as { clave: string }).clave);
      expect(a, o.id).not.toBeNull();
      expect(grupos).toContain(a!.grupo);
    }
  });

  it("reconoce el tipo de puesto por lo que puede hacer, no por el nombre", () => {
    expect(tipoDePuesto({ acceso_total: true })).toBe("dueno");
    expect(tipoDePuesto({ checks: { "N:pos.permisos": true } })).toBe("admin");
    expect(tipoDePuesto({ checks: { "N:rrhh.es": true } })).toBe("rrhh");
    expect(tipoDePuesto({ checks: { "N:argos.avisar": true } })).toBe("supervisor");
    expect(tipoDePuesto({ checks: { "N:msg.llamar": true } })).toBe("empleado");
  });

  it("«recomendado» sale desde el tipo de puesto que se suele dar hacia arriba", () => {
    const grupo = ayudaDe("N:msg.llamar_grupo");
    expect(seSueleDar(grupo, { checks: {} })).toBe(false);
    expect(seSueleDar(grupo, { checks: { "N:argos.avisar": true } })).toBe(true);
    expect(seSueleDar(ayudaDe("N:meet.invitar_externos"), { checks: { "N:argos.avisar": true } })).toBe(false);
    expect(seSueleDar(null, { acceso_total: true })).toBe(false);
  });
});
