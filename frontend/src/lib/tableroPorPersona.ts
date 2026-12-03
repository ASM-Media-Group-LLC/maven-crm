import type { Organigrama } from "@/hooks/useOrganigrama";

// EL DASHBOARD SEGÚN QUIÉN ENTRA (Alvaro, 01/12/2026). Puro, para probarlo sin navegador.
//   · dueño    → el negocio de toda la empresa, la franja de Argos, sus pendientes y
//                la salud de la plataforma.
//   · jefe     → lo mismo pero solo de SU gente (el organigrama, «Reporta a») y sin
//                la salud de la plataforma. Admin que no es dueño, o quien tiene gente debajo.
//   · empleado → su turno de hoy, su nota y avisos de Argos, sus pendientes y su sala.

export type ModoTablero = "dueno" | "jefe" | "empleado";

/** null = todavía no se sabe (no se dibuja nada a medias). */
export function modoDelTablero(x: { esDueno: boolean | null; esAdmin: boolean; tieneGente: boolean | null }): ModoTablero | null {
  if (x.esDueno == null) return null;
  if (x.esDueno) return "dueno";
  if (x.esAdmin) return "jefe";
  if (x.tieneGente == null) return null;
  return x.tieneGente ? "jefe" : "empleado";
}

/** La gente que cuelga del grupo de `yo` (a cualquier profundidad, sin su propio grupo
 *  y sin dueños), igual que persona_debajo_de() en la base. */
export function genteDebajoDe(org: Pick<Organigrama, "grupos" | "personas">, yo: string): Set<string> {
  // Si la base devuelve algo incompleto, el tablero sale sin «mi gente» en vez de caerse.
  const personas = Array.isArray(org?.personas) ? org.personas : [];
  const grupos = Array.isArray(org?.grupos) ? org.grupos : [];
  const mio = personas.find((p) => p.id === yo)?.grupo_id ?? null;
  const out = new Set<string>();
  if (!mio) return out;
  const abajo = new Set<string>();
  let crecio = true;
  while (crecio) {
    crecio = false;
    for (const g of grupos) {
      if (g.padre_id && (g.padre_id === mio || abajo.has(g.padre_id)) && !abajo.has(g.id) && g.id !== mio) {
        abajo.add(g.id);
        crecio = true;
      }
    }
  }
  for (const p of personas) if (p.id !== yo && !p.dueno && p.grupo_id && abajo.has(p.grupo_id)) out.add(p.id);
  return out;
}

/** El enlace a Argos · Turno con la vista ya elegida, en todos los turnos (así el número
 *  que se ve en Argos es el mismo del Dashboard). */
export function enlaceArgos(ver: "todos" | "activos" | "problemas" | "noVinieron", soloMiGente: boolean): string {
  const p = new URLSearchParams({ t: "turno", ver, turno: "todos" });
  if (soloMiGente) p.set("gente", "mia");
  return `/hr/monitor-ia?${p.toString()}`;
}
