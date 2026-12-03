// INTERRUPTORES POR PERSONA (Alvaro, 02/12/2026). Una lista CORTA de ajustes
// que se pueden cambiar a una sola persona; todo lo demás (menús, salas, datos)
// sigue saliendo solo de su Posición. Tres estados: «Como su Posición» / Sí /
// No, y lo de la persona gana. Los cambia el Dueño o RR. HH., nunca los
// propios, nunca más de lo que uno tiene. «Celular cuenta horas» solo el
// Dueño (y hay empresas que lo prohíben, como Kash). Cambiar de Posición los
// borra. La base es la que manda (persona_interruptor_guardar, tiene_funcion).
import type { TranslationKey } from "@/lib/i18n";

export type IdInterruptor =
  | "N:msg.llamar" | "N:msg.llamar_grupo" | "N:meet.crear" | "N:meet.invitar_externos"
  | "mensajes_masivos" | "cowork_obligatorio" | "celular_cuenta_horas";

export interface Interruptor {
  id: IdInterruptor;
  /** Las claves que guarda en la base (mensajes masivos = dos). */
  claves: string[];
  etiqueta: TranslationKey;
  soloDueno?: boolean;
}

export const INTERRUPTORES: Interruptor[] = [
  { id: "N:msg.llamar", claves: ["N:msg.llamar"], etiqueta: "posiciones.interruptores.llamar" },
  { id: "N:msg.llamar_grupo", claves: ["N:msg.llamar_grupo"], etiqueta: "posiciones.interruptores.llamarGrupo" },
  { id: "N:meet.crear", claves: ["N:meet.crear"], etiqueta: "posiciones.interruptores.crearMeet" },
  { id: "N:meet.invitar_externos", claves: ["N:meet.invitar_externos"], etiqueta: "posiciones.interruptores.invitarExternos" },
  { id: "mensajes_masivos", claves: ["N:msg.grupo", "N:msg.difusion"], etiqueta: "posiciones.interruptores.mensajesMasivos" },
  { id: "cowork_obligatorio", claves: ["cowork_obligatorio"], etiqueta: "posiciones.interruptores.coworkObligatorio" },
  { id: "celular_cuenta_horas", claves: ["celular_cuenta_horas"], etiqueta: "posiciones.interruptores.celularCuentaHoras", soloDueno: true },
];

/** Todas las claves que pueden tener interruptor (= el check de la tabla). */
export const CLAVES_CON_INTERRUPTOR: string[] = INTERRUPTORES.flatMap((i) => i.claves);

export type ValorInterruptor = "posicion" | "si" | "no";

export interface FilaInterruptor {
  clave: string;
  valor: boolean;
  cambiado_at: string;
  cambiado_por: string | null;
  por_nombre: string | null;
}

export interface InterruptoresDePersona {
  puedo: boolean;
  soy_dueno: boolean;
  celular_prohibido: boolean;
  posicion: Partial<Record<IdInterruptor, boolean>>;
  filas: FilaInterruptor[];
}

/** Lo que hoy tiene puesto la persona en ese interruptor. Si es de dos claves
 *  y no coinciden, se muestra «Como su Posición» (al guardar se ponen iguales). */
export function valorDe(filas: FilaInterruptor[], it: Interruptor): ValorInterruptor {
  const mias = it.claves.map((c) => filas.find((f) => f.clave === c));
  if (mias.some((f) => !f)) return "posicion";
  if (mias.every((f) => f!.valor)) return "si";
  if (mias.every((f) => !f!.valor)) return "no";
  return "posicion";
}

/** La fila que dice quién lo cambió y cuándo (la más nueva de sus claves). */
export function ultimoCambio(filas: FilaInterruptor[], it: Interruptor): FilaInterruptor | null {
  const mias = filas.filter((f) => it.claves.includes(f.clave));
  return mias.sort((a, b) => b.cambiado_at.localeCompare(a.cambiado_at))[0] ?? null;
}

/** «Sí» → true, «No» → false, «Como su Posición» → null (borra). */
export const aGuardar = (v: ValorInterruptor): boolean | null => (v === "si" ? true : v === "no" ? false : null);

/** ¿Se puede elegir esta opción? (la base lo vuelve a revisar). */
export function opcionPermitida(it: Interruptor, v: ValorInterruptor, d: Pick<InterruptoresDePersona, "puedo" | "soy_dueno" | "celular_prohibido">): boolean {
  if (!d.puedo) return false;
  if (it.soloDueno && !d.soy_dueno) return false;
  if (it.id === "celular_cuenta_horas" && v === "si" && d.celular_prohibido) return false;
  return true;
}

/** ¿Esta persona tiene algún ajuste propio? (la marca «Tiene ajustes» en Gente) */
export function personasConAjustes(filas: { user_id: string }[]): Set<string> {
  return new Set(filas.map((f) => f.user_id));
}

/** Validar lo que devuelve interruptores_de_persona: un fallo no es «sin ajustes». */
export function esInterruptoresDePersona(x: unknown): x is InterruptoresDePersona {
  if (!x || typeof x !== "object") return false;
  const d = x as Record<string, unknown>;
  return typeof d.puedo === "boolean" && typeof d.soy_dueno === "boolean" && typeof d.celular_prohibido === "boolean"
    && !!d.posicion && typeof d.posicion === "object" && Array.isArray(d.filas);
}
