import { describe, it, expect } from "vitest";
import { AYUDA_ESCRITA, GRUPOS_DE, ayudaDe, seSueleDar, tipoDePuesto } from "@/lib/roles/ayuda";
import { OPCIONES } from "@/lib/roles/guia";
import { traducir } from "@/lib/i18n";
import type { TranslationKey } from "@/lib/i18n";

// LA AYUDA PARA DECIDIR (Alvaro, 07/12/2026). Solo informa y marca: nunca prende nada.
const llaveDe = (o: (typeof OPCIONES)[number]) => (o.fuente.tipo === "check" ? o.fuente.clave : `campo:${o.fuente.campo}`);

describe("ayuda de cada función", () => {
  it("cada clave escrita existe en la guía, y lo que «va junto» también", () => {
    const llaves = new Set(OPCIONES.map(llaveDe));
    for (const [llave, a] of Object.entries(AYUDA_ESCRITA)) {
      expect(llaves.has(llave), llave).toBe(true);
      for (const j of a.junto ?? []) expect(llaves.has(j), `${llave} → ${j}`).toBe(true);
    }
  });

  it("toda opción con explicación tiene su grupito (si el tema los usa) y su frase corta", () => {
    for (const o of OPCIONES.filter((x) => x.texto)) {
      const a = ayudaDe(o.fuente);
      const grupos = GRUPOS_DE[o.seccion];
      if (grupos) {
        expect(a?.grupo, o.id).toBeTruthy();
        expect(grupos, o.id).toContain(a!.grupo);
      }
      if (!["ventas", "operaciones", "finanzas"].includes(o.seccion)) {
        expect(traducir(o.texto!.c), o.id).not.toBe(o.texto!.c);
      }
    }
  });

  it("cada grupito tiene su título", () => {
    for (const g of Object.values(GRUPOS_DE).flat()) {
      const k = `roles.ay.g.${g}` as TranslationKey;
      expect(traducir(k), g!).not.toBe(k);
    }
  });

  it("todo lo que se puede dar dice qué tan delicado es, salvo las marcas", () => {
    const sinCuidado = OPCIONES.filter((o) => o.fuente.tipo === "check" && !ayudaDe(o.fuente)?.cuidado).map((o) => o.id);
    expect(sinCuidado.sort()).toEqual(["apps", "msgUltimaVez", "obligado"]);
  });

  it("lo interno de la agencia sale por regla: borrar es delicada, ver es tranquila", () => {
    expect(ayudaDe("Creadores|Eliminar Creator")?.cuidado).toBe("delicada");
    expect(ayudaDe("Creadores|Lista")?.cuidado).toBe("tranquila");
    expect(ayudaDe("Finanzas|Nómina")).toMatchObject({ cuidado: "delicada", suelen: "admin" });
    expect(seSueleDar(ayudaDe("Creadores|Lista"), { acceso_total: true })).toBe(false);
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
