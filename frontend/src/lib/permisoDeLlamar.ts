// LLAMAR ES UN ACCESO (Alvaro, 02/12/2026): «no todos pueden llamar; todos
// pueden recibir». Cerrado por defecto: sin la opción de la Posición (o el
// interruptor de la persona) no se inicia una llamada ni se crea un Meet.
// Quien no puede llamar sí puede DEVOLVER una llamada perdida: solo a quien lo
// llamó y dentro de 30 minutos. La base y las edges lo hacen cumplir
// (puede_iniciar_llamada, livekit-token, meet-room); aquí solo se decide qué
// botón mostrar y cómo decir el «no».
import { traducir, type TranslationKey } from "@/lib/i18n";
import { mensajeAmigable } from "@/lib/mensajeAmigable";

export const FUNCION_LLAMAR = "N:msg.llamar";
export const FUNCION_LLAMAR_GRUPO = "N:msg.llamar_grupo";
export const FUNCION_CREAR_MEET = "N:meet.crear";

/** Minutos para devolver una llamada perdida (lo mismo mira la base). */
export const DEVOLVER_LLAMADA_MIN = 30;

/** Código del servidor → texto para la persona. */
export const CODIGOS_DE_LLAMAR = {
  llamar_sin_permiso: "messenger.llamada.sinPermiso.llamar",
  llamar_grupo_sin_permiso: "messenger.llamada.sinPermiso.grupo",
  meet_crear_sin_permiso: "messenger.llamada.sinPermiso.meet",
  invitar_sin_permiso: "messenger.llamada.sinPermiso.invitar",
} as const satisfies Record<string, TranslationKey>;

export type CodigoDeLlamar = keyof typeof CODIGOS_DE_LLAMAR;

const esCodigo = (x: unknown): x is CodigoDeLlamar => typeof x === "string" && x in CODIGOS_DE_LLAMAR;

/** El código de «no puedes llamar» dentro de un error de la base (hint o el
 *  comienzo del mensaje) o de una edge (`codigo`). null si no es uno de esos. */
export function codigoDeLlamar(error: unknown): CodigoDeLlamar | null {
  if (!error) return null;
  if (typeof error === "string") {
    const m = /^([a-z_]+):/.exec(error);
    return m && esCodigo(m[1]) ? m[1] : esCodigo(error) ? error : null;
  }
  if (typeof error !== "object") return null;
  const e = error as { hint?: unknown; codigo?: unknown; message?: unknown };
  if (esCodigo(e.codigo)) return e.codigo;
  if (esCodigo(e.hint)) return e.hint;
  return typeof e.message === "string" ? codigoDeLlamar(e.message) : null;
}

/** Qué decir cuando no se pudo iniciar: el «no» del permiso traducido, o el
 *  error amigable de siempre. */
export function mensajeDeLlamar(error: unknown, alternativa?: string): string {
  const codigo = codigoDeLlamar(error);
  return codigo ? traducir(CODIGOS_DE_LLAMAR[codigo]) : mensajeAmigable(error, alternativa);
}

/** Un Error que conserva el código de la edge (para mensajeDeLlamar). */
export class ErrorConCodigo extends Error {
  codigo: string | null;
  constructor(mensaje: string, codigo: string | null) {
    super(mensaje);
    this.codigo = codigo;
  }
}

/** ¿Muestro los botones de llamar en este chat? En un grupo hace falta la
 *  llamada de grupo; en un 1 a 1, llamar, o tener una llamada suya por devolver. */
export function puedeIniciarDesdeElChat(o: { esGrupo: boolean; llamar: boolean; llamarGrupo: boolean; devolver: boolean }): boolean {
  return o.esGrupo ? o.llamarGrupo : o.llamar || o.devolver;
}

/** ¿Esta llamada perdida todavía se puede devolver? (30 minutos desde que sonó) */
export function devolucionVigente(sonoEn: string | number | Date, ahora: number = Date.now()): boolean {
  const t = new Date(sonoEn).getTime();
  return Number.isFinite(t) && t <= ahora + 60_000 && ahora - t < DEVOLVER_LLAMADA_MIN * 60_000;
}
