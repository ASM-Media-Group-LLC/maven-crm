// ¿LA LLAMADA CORRE EN UN TELÉFONO? (Alvaro, 28/11/2026: «botón al instante»)
//
// En el teléfono la llamada iba con lo mismo que en el computador: cámara a
// 1080p fuera de Cowork, cancelación de ruido con DeepFilterNet/RNNoise y los
// fondos difuminados (un modelo de ~9,4 MB). Todo eso calienta el teléfono y
// hace que cada toque (prender el micrófono, la cámara) tarde. Decisión del
// dueño: en el teléfono, por defecto, cámara en calidad media (720p, sin capa
// 1080p), cancelación de ruido APAGADA (cada uno la puede prender y se respeta
// lo que haya guardado) y sin fondos. La app de computador y el navegador del
// computador quedan igual.
//
// Teléfono = pantalla táctil o navegador de celular Y pantalla chica (el lado
// corto menor a 600 px: una tableta o un portátil táctil no cuentan). La app de
// computador nunca es teléfono.

export interface EntornoDelEquipo {
  ua: string;
  /** navigator.maxTouchPoints > 0 o puntero grueso. */
  tactil: boolean;
  /** El lado corto de la pantalla, en px CSS. */
  ladoCorto: number;
  /** Corre dentro de la app de computador (Electron). */
  enApp: boolean;
}

const LADO_CORTO_DE_TELEFONO = 600;

/** La decisión pura (con pruebas). */
export function esTelefonoSegun(e: EntornoDelEquipo): boolean {
  if (e.enApp) return false;
  const deCelular = /Android|iPhone|iPod|Mobile/i.test(e.ua);
  if (!deCelular && !e.tactil) return false;
  return e.ladoCorto > 0 && e.ladoCorto < LADO_CORTO_DE_TELEFONO;
}

function leerEntorno(): EntornoDelEquipo {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const win = typeof window !== "undefined" ? window : undefined;
  let grueso = false;
  try { grueso = !!win?.matchMedia?.("(pointer: coarse)")?.matches; } catch { /* sin matchMedia */ }
  const scr = win?.screen;
  const ancho = scr?.width || win?.innerWidth || 0;
  const alto = scr?.height || win?.innerHeight || 0;
  return {
    ua: nav?.userAgent ?? "",
    tactil: (nav?.maxTouchPoints ?? 0) > 0 || grueso,
    ladoCorto: Math.min(ancho, alto),
    enApp: !!(win as unknown as { mavenEscritorio?: unknown } | undefined)?.mavenEscritorio,
  };
}

let memo: boolean | null = null;

/** ¿Este equipo es un teléfono? Se calcula una vez por página. Nunca tira. */
export function esTelefono(): boolean {
  if (memo !== null) return memo;
  try { memo = esTelefonoSegun(leerEntorno()); } catch { memo = false; }
  return memo;
}

/**
 * ¿Cancelación de ruido prendida? Lo guardado manda ("si"/"no"); si la persona
 * nunca eligió, prendida en el computador y APAGADA en el teléfono.
 */
export function ruidoPorDefecto(guardada: string | null, telefono: boolean): boolean {
  if (guardada === "si") return true;
  if (guardada === "no") return false;
  return !telefono;
}

/** Solo para pruebas: olvida el cálculo guardado. */
export function olvidarTelefonoParaPruebas(): void { memo = null; }
