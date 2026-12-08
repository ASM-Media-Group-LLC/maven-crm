// LA AYUDA PARA DECIDIR DE CADA FUNCIÓN (Alvaro, 07/12/2026: «que la gente lo
// entienda mejor… tiene muchas funciones que la gente podría tocar»). Por cada
// casilla del catálogo:
//   · cuidado  → Tranquila · Con cuidado · Delicada (la delicada avisa y pide
//                confirmar al darla; no la bloquea).
//   · suelen   → a quién se le suele dar. Solo INFORMA y marca «recomendado» en
//                los puestos que calzan; nunca prende nada sola.
//   · junto    → otras casillas sin las que esta no sirve (se avisa al darla).
// El «dónde se ve» va en los textos (roles.o.<base>.d).
// MUESTRA: por ahora el tema Llamadas y un par de delicadas; el resto se llena
// cuando el dueño apruebe la muestra.

export type Cuidado = "tranquila" | "cuidado" | "delicada";
/** Desde qué tipo de puesto se suele dar (ese y los de más arriba). */
export type Suelen = "todos" | "supervisores" | "rrhh" | "admin" | "dueno";
export type TipoPuesto = "empleado" | "supervisor" | "rrhh" | "admin" | "dueno";

/** Los grupitos dentro de un tema, para que la lista se entienda de un vistazo. */
export type GrupoAyuda = "llamar" | "reuniones" | "afuera";
export type IconoAyuda = "telefono" | "grupo" | "video" | "enlace" | "entrar" | "colgar" | "visita" | "agenda" | "borrar";

export interface Ayuda { cuidado: Cuidado; suelen: Suelen; junto?: string[]; grupo?: GrupoAyuda; icono?: IconoAyuda }

/** El orden de los grupitos de cada tema (los temas sin grupitos salen en lista). */
export const GRUPOS_DE: Partial<Record<string, GrupoAyuda[]>> = { llamadas: ["llamar", "reuniones", "afuera"] };

export const AYUDA: Record<string, Ayuda> = {
  "N:msg.llamar": { cuidado: "tranquila", suelen: "supervisores", grupo: "llamar", icono: "telefono" },
  "N:msg.llamar_grupo": { cuidado: "tranquila", suelen: "supervisores", junto: ["N:msg.llamar"], grupo: "llamar", icono: "grupo" },
  "N:meet.crear": { cuidado: "tranquila", suelen: "supervisores", junto: ["Meet|*"], grupo: "reuniones", icono: "agenda" },
  "N:meet.invitar_externos": { cuidado: "cuidado", suelen: "rrhh", junto: ["N:meet.crear"], grupo: "afuera", icono: "enlace" },
  "Meet|*": { cuidado: "tranquila", suelen: "todos", grupo: "reuniones", icono: "entrar" },
  "Meet|Terminar reunión": { cuidado: "cuidado", suelen: "supervisores", junto: ["Meet|*"], grupo: "reuniones", icono: "colgar" },
  "Meet|Crear reunión": { cuidado: "cuidado", suelen: "rrhh", junto: ["Meet|*"], grupo: "afuera", icono: "visita" },
  // Dos delicadas para ver cómo avisan.
  "Contactos|Ver Teléfonos": { cuidado: "delicada", suelen: "admin" },
  "N:msg.borrar": { cuidado: "delicada", suelen: "admin", icono: "borrar" },
};

export const ayudaDe = (clave: string): Ayuda | null => AYUDA[clave] ?? null;

const RANGO: Record<TipoPuesto, number> = { empleado: 0, supervisor: 1, rrhh: 2, admin: 3, dueno: 4 };
const DESDE: Record<Suelen, number> = { todos: 0, supervisores: 1, rrhh: 2, admin: 3, dueno: 4 };

/** Qué tipo de puesto es, por lo que ya puede hacer (no por su nombre). */
export function tipoDePuesto(p: { acceso_total?: boolean; checks?: Record<string, boolean> | null }): TipoPuesto {
  const c = p.checks ?? {};
  if (p.acceso_total) return "dueno";
  if (c["N:pos.permisos"] || c["N:empresa.configurar"]) return "admin";
  if (c["N:rrhh.es"]) return "rrhh";
  if (c["N:argos.avisar"] || c["N:argos.presencia"] || c["N:cowork.miembros"]) return "supervisor";
  return "empleado";
}

/** ¿A este puesto se le suele dar esta función? */
export function seSueleDar(a: Ayuda | null, p: { acceso_total?: boolean; checks?: Record<string, boolean> | null }): boolean {
  return !!a && RANGO[tipoDePuesto(p)] >= DESDE[a.suelen];
}
