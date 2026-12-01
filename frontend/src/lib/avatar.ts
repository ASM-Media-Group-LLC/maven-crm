// Helpers centrales de avatar — ÚNICA fuente para iniciales y muñequitos.
// Antes había al menos 6 variantes de `initials()` copiadas por el codebase;
// esta es la versión más completa (portada de WaContactAvatar) y es la que
// debe usarse en adelante. El muñequito es un SVG determinista de DiceBear
// generado en el cliente: mismo seed → mismo dibujo, sin llamadas externas.
//
// 01/12/2026 («Maven pesado» en computadoras viejas): DiceBear (≈370 kB) ya no va
// en el arranque. Se baja aparte la primera vez que hace falta un muñequito;
// mientras tanto se dibuja un cuadro transparente (el círculo del avatar ya
// pone su fondo) y los componentes que usan `useMunequitos()` se repintan solos
// al llegar.
import { useSyncExternalStore } from "react";

type Dicebear = {
  createAvatar: typeof import("@dicebear/core").createAvatar;
  adventurer: typeof import("@dicebear/adventurer");
  bottts: typeof import("@dicebear/bottts");
};
let dicebear: Dicebear | null = null;
let cargandoDicebear: Promise<void> | null = null;
const alLlegarDicebear = new Set<() => void>();
const VACIO = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** Baja DiceBear (una sola vez). */
export function cargarMunequitos(): Promise<void> {
  return (cargandoDicebear ??= Promise.all([
    import("@dicebear/core"),
    import("@dicebear/adventurer"),
    import("@dicebear/bottts"),
  ]).then(([core, adventurer, bottts]) => {
    dicebear = { createAvatar: core.createAvatar, adventurer, bottts };
    alLlegarDicebear.forEach((f) => f());
  }).catch(() => {
    cargandoDicebear = null; // sin internet: se reintenta la próxima vez
  }));
}

function suscribirMunequitos(f: () => void) {
  alLlegarDicebear.add(f);
  return () => { alLlegarDicebear.delete(f); };
}

/** true cuando los muñequitos ya se pueden dibujar; repinta al llegar. */
export function useMunequitos(): boolean {
  return useSyncExternalStore(suscribirMunequitos, () => dicebear !== null, () => false);
}

/** La primera LETRA (o dígito) de un texto, salteando emojis y símbolos.
 *
 *  Dos motivos, y los dos se veían en pantalla:
 *
 *  1. Indexar con `[0]` no devuelve el primer carácter: devuelve la primera
 *     unidad de 16 bits. Un nombre que empieza con emoji quedaba cortado por la
 *     mitad y se dibujaba el cuadradito de carácter inválido. Recorrer el string
 *     con `for..of` sí itera por código de punto.
 *
 *  2. Aunque el emoji llegara entero, una banderita no es una inicial. Si
 *     alguien se llama "🏳 Jhon Lopez", lo útil es "JL". */
function primeraLetra(texto: string): string {
  for (const ch of texto) {
    if (/[\p{L}\p{N}]/u.test(ch)) return ch;
  }
  return "";
}

export function initials(name: string | null | undefined): string {
  const s = (name || "").replace(/^@/, "").trim();
  if (!s) return "?";
  // Se descartan las partes SIN letras. Si no, un nombre como "🏳 Jhon Lopez"
  // trata al emoji como si fuera el nombre de pila, se queda sin inicial y
  // devuelve solo "L". La banderita no es una palabra.
  const parts = s.split(/[\s._-]+/).filter((t) => primeraLetra(t) !== "");
  const first = primeraLetra(parts[0] ?? s);
  const last = parts.length > 1 ? primeraLetra(parts[parts.length - 1]) : "";
  const iniciales = (first + last).toUpperCase();
  // Un nombre hecho solo de emojis o signos no tiene inicial que mostrar.
  return iniciales || "?";
}

// Cache en memoria: el data-URI de un seed no cambia nunca dentro de la sesión
// y generarlo tiene costo (serializa un SVG completo).
const diceCache = new Map<string, string>();

export function dicebearUri(seed: string): string {
  const hit = diceCache.get(seed);
  if (hit) return hit;
  if (!dicebear) { void cargarMunequitos(); return VACIO; }
  const uri = dicebear.createAvatar(dicebear.adventurer, {
    seed,
    // Sin fondo propio: el círculo del avatar pone el suyo y así el muñequito
    // se ve igual sobre cualquier superficie (sidebar, cards, chat).
    backgroundColor: [],
  }).toDataUri();
  diceCache.set(seed, uri);
  return uri;
}

/** EL MUÑEQUITO DEL SISTEMA.
 *
 *  Los avisos que NO son de una persona —"guardado", "no se pudo", "revisá
 *  esto"— también llevan muñequito, pero no puede ser una cara: sería
 *  atribuirle a alguien algo que hizo la plataforma. Va un robot, que es
 *  exactamente lo que es, y siempre el MISMO (seed fijo) para que la gente lo
 *  reconozca como "esto lo dice Maven" — el mismo personaje que en WhatsApp
 *  firma como Maven Asistente.
 *
 *  Se genera una sola vez y queda en el mismo cache que el resto. */
export function dicebearSistemaUri(): string {
  const clave = "sistema:maven";
  const hit = diceCache.get(clave);
  if (hit) return hit;
  if (!dicebear) { void cargarMunequitos(); return VACIO; }
  const uri = dicebear.createAvatar(dicebear.bottts, {
    seed: "maven-asistente",
    backgroundColor: [],
  }).toDataUri();
  diceCache.set(clave, uri);
  return uri;
}
