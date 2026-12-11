// ¿Este navegador puede compartir pantalla?
//
// EN LOS TELÉFONOS NO, en ninguno, y por dos caminos distintos:
//
//   · iOS (Safari, y por lo tanto también Brave y Chrome, que allá están
//     obligados a usar el mismo motor) directamente NO EXPONE
//     `getDisplayMedia`. La propiedad no existe.
//   · Chrome y Firefox de Android SÍ la exponen, pero NUNCA la implementaron:
//     siempre rechazan con `NotAllowedError`.
//
// Ese segundo caso es una trampa, y ya caí en ella: `NotAllowedError` es
// EXACTAMENTE el mismo error que cuando alguien cierra el diálogo del
// navegador a propósito. Como ese caso se trataba en silencio —cancelar no es
// un error—, en Android seguía sin pasar absolutamente nada al tocar el botón,
// que era justo el problema que esto venía a resolver.
//
// Por eso no alcanza con preguntar si la función existe: hay que preguntar
// también si es un navegador móvil. Una computadora Windows con pantalla
// táctil sí puede compartir, aunque su puntero sea «coarse».
//
// Google Meet SÍ comparte pantalla desde el celular, pero desde su APLICACIÓN
// nativa, que usa una función del sistema operativo (ReplayKit en iOS,
// MediaProjection en Android) a la que una página web no tiene acceso. No es
// que Meet sepa algo que nosotros no: es que no está corriendo en un navegador.

import { traducir } from "@/lib/i18n";

function esNavegadorMovil(): boolean {
  const ua = navigator.userAgent || "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

export function puedeCompartirPantalla(): boolean {
  try {
    if (typeof navigator === "undefined") return false;
    if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") return false;
    // La API existe pero es un teléfono: Android la expone y siempre falla.
    return !esNavegadorMovil();
  } catch {
    return false;
  }
}

/** Qué decirle a la persona cuando falla el compartir. Devuelve null cuando no
 *  hay nada que decir: cerrar el diálogo del navegador es una decisión, no un
 *  error, y avisarla sería regañar a alguien por cambiar de opinión. */
export function motivoDeFalloAlCompartir(err: unknown): string | null {
  // traducir() y no un texto fijo: el motivo es la descripción del aviso que ve
  // quien tocó el botón, en su idioma (hooks/useLiveKit → toggleScreenShare).
  if (!puedeCompartirPantalla()) {
    return traducir(typeof navigator !== "undefined" && esNavegadorMovil()
      ? "shared.screenShare.phones"
      : "shared.call.screenShareUnavailableDesc");
  }
  const nombre = (err as { name?: string } | null)?.name;
  if (nombre === "NotAllowedError" || nombre === "AbortError") return null;  // canceló
  if (nombre === "NotFoundError") return traducir("shared.screenShare.notFound");
  // «Could not start video source» (Erick, 11/12/2026): el sistema no deja tomar
  // la imagen de la pantalla. Se explica qué hacer, en el idioma de la persona.
  if (nombre === "NotReadableError" || nombre === "TrackStartError") return traducir("shared.screenShare.bloqueada");
  // Nunca el texto del navegador: viene siempre en inglés y no dice qué hacer.
  return traducir("shared.screenShare.failed");
}

/** ¿Lo que se comparte es la PANTALLA COMPLETA? (Alvaro, 10/11: «se obliga la
 *  pantalla completa, como Hubstaff pero con navegador»). En Cowork una pestaña
 *  o una ventana no sirve: al irse a OnlyFans o a otra app, el pantallazo
 *  seguiría mostrando Maven. Chrome y Edge dicen qué se eligió en
 *  `getSettings().displaySurface` («monitor», «window» o «browser»); si el
 *  navegador no lo dice (Safari), no hay cómo saberlo y se acepta. */
export function esPantallaCompleta(superficie: string | null | undefined): boolean {
  return superficie == null || superficie === "monitor";
}
