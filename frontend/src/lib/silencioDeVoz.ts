import { useSyncExternalStore } from "react";
import { estaEnLlamadaDeMaven } from "@/lib/llamadaEnMaven";
import { alCambiarTurno, estaEnTurno } from "@/lib/turnoActivo";

// SILENCIO DE LA VOZ DE ARGOS (Alvaro, 07/12/2026: «una persona está en una llamada y
// el robot habla… no hay cómo quitar el sonido»). Decidido con botones:
//   · En una llamada o reunión de Maven la voz se CALLA SOLA (a la persona y al
//     supervisor). Se sabe por el latido de lib/llamadaEnMaven y, en el Hub del
//     supervisor, por la reunión que tiene abierta ahí mismo.
//   · Botón «Silenciar voz» por un rato: 15 min · 30 min · 1 h · hasta que termine
//     el turno. Después vuelve a hablar sola. Lo tiene quien su Posición le da
//     N:argos.silenciar_voz.
//   · Solo se calla la VOZ. El aviso sigue saliendo escrito, cuenta en el expediente
//     y el supervisor ve un iconito «voz silenciada» junto a la persona (presencia).
//     Nada de lo que Argos vigila se apaga aquí.

const CLAVE = "maven.voz-argos-silencio";
/** «Hasta que termine el turno» nunca dura más que esto (quien no marca turno). */
export const TOPE_TURNO_MS = 12 * 60 * 60 * 1000;

export type Rato = 15 | 30 | 60 | "turno";
type Guardado = { hasta: number; turno: boolean };

const oyentes = new Set<() => void>();
let enReunionDelHub = false;

function leer(): Guardado | null {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return null;
    const g = JSON.parse(crudo) as Guardado;
    return Number.isFinite(g?.hasta) ? { hasta: g.hasta, turno: !!g.turno } : null;
  } catch {
    return null;
  }
}

let actual: Guardado | null = typeof window === "undefined" ? null : leer();

function avisar() {
  oyentes.forEach((f) => {
    try { f(); } catch { /* un oyente roto no calla a los demás */ }
  });
}

function guardar(g: Guardado | null) {
  actual = g;
  try {
    if (g) localStorage.setItem(CLAVE, JSON.stringify(g));
    else localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento: vale para esta pestaña */
  }
  avisar();
}

/** Silencia la voz por un rato (lo aprieta la persona). */
export function silenciarVoz(rato: Rato, ahora: number = Date.now()): void {
  if (rato === "turno") guardar({ hasta: ahora + TOPE_TURNO_MS, turno: true });
  else guardar({ hasta: ahora + rato * 60_000, turno: false });
}

export function quitarSilencioDeVoz(): void {
  if (actual) guardar(null);
}

/** Hasta cuándo está silenciada a mano (epoch ms), o null si no lo está. */
export function vozSilenciadaHasta(ahora: number = Date.now()): number | null {
  if (!actual) return null;
  if (actual.hasta <= ahora) return null;
  return actual.hasta;
}

/** ¿Es «hasta que termine el turno»? */
export function silencioHastaElTurno(): boolean {
  return !!actual?.turno && vozSilenciadaHasta() !== null;
}

/** El Hub del supervisor avisa cuando abre o cierra una reunión ahí mismo (esa
 *  llamada no deja latido porque vive en la misma pestaña que el Hub). */
export function marcarReunionEnElHub(si: boolean): void {
  if (si === enReunionDelHub) return;
  enReunionDelHub = si;
  avisar();
}

/** ¿Está en una llamada o reunión de Maven ahora? */
export function enLlamadaParaLaVoz(ahora: number = Date.now()): boolean {
  return enReunionDelHub || estaEnLlamadaDeMaven(ahora);
}

/** LA PREGUNTA ÚNICA: ¿la voz automática de Argos debe callarse ahora?
 *  Solo calla la voz: quien la llama sigue mostrando y registrando el aviso. */
export function vozDeArgosCallada(ahora: number = Date.now()): boolean {
  return enLlamadaParaLaVoz(ahora) || vozSilenciadaHasta(ahora) !== null;
}

// Al marcar la salida se acaba el «hasta que termine el turno».
if (typeof window !== "undefined") {
  alCambiarTurno(() => {
    if (!estaEnTurno() && actual?.turno) guardar(null);
  });
}

function suscribir(f: () => void): () => void {
  oyentes.add(f);
  const alCambiarEnOtra = (e: StorageEvent) => {
    if (e.key !== CLAVE) return;
    actual = leer();
    oyentes.forEach((o) => o());
  };
  window.addEventListener("storage", alCambiarEnOtra);
  // Que el botón vuelva solo a «sin silencio» cuando se cumple el rato.
  const tic = window.setInterval(() => {
    if (actual && actual.hasta <= Date.now()) guardar(null);
  }, 15_000);
  return () => {
    oyentes.delete(f);
    window.removeEventListener("storage", alCambiarEnOtra);
    window.clearInterval(tic);
  };
}

const foto = () => vozSilenciadaHasta();

/** Hasta cuándo está silenciada (o null). Se redibuja al cambiar. */
export function useVozSilenciadaHasta(): number | null {
  return useSyncExternalStore(suscribir, foto, () => null);
}

/** Escuchar cambios fuera de React (la presencia vuelve a publicarse). */
export function alCambiarSilencioDeVoz(f: () => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

/** Solo para tests. */
export function _reiniciarSilencioDeVoz(): void {
  actual = null;
  enReunionDelHub = false;
  try { localStorage.removeItem(CLAVE); } catch { /* noop */ }
}
