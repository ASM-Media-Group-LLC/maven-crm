// LOS TRES TAMAÑOS DE LA LLAMADA, COMO ZOOM (Alvaro, 01/12/2026: «se estira,
// se esconde, salta de pantalla completa y una ventana se quedó trabada»).
//
//   · mini     — 320×180, flotando encima de todo en una esquina. Solo quien
//                habla, en grande, con su nombre. Tocarla abre la normal.
//   · normal   — 1100×700 centrada (nunca más del 92 % de la pantalla).
//   · completa — pantalla completa.
//
// Se cambia SOLO con los controles, un paso a la vez: ↗ sube (mini → normal →
// completa) y Esc baja (completa → normal → mini). No se estira a mano.
// Después de cada cambio hay 1,5 s en que nada cambia el tamaño solo (perder
// el foco, por ejemplo): así no «rebota». En pantalla completa nunca se achica sola.
//
// La app de escritorio (desktop/src/ventanaDeLlamada.js) repite estas medidas:
// test/escritorio/llamadaTresTamanos.test.ts exige que sean las mismas.

export type ModoLlamada = "mini" | "normal" | "completa";

export const TAMANO_MINI = { w: 320, h: 180 } as const;
export const TAMANO_NORMAL = { w: 1100, h: 700 } as const;
/** La normal nunca ocupa más que esto de la pantalla. */
export const TOPE_NORMAL = 0.92;
/** Aire entre la mini y el borde de la pantalla. */
export const MARGEN_MINI = 16;
/** Tras un cambio de tamaño, nada lo cambia solo durante este tiempo. */
export const QUIETA_TRAS_CAMBIO_MS = 1500;

/** ↗: un paso hacia arriba. */
export function modoSiguiente(m: ModoLlamada): ModoLlamada {
  return m === "mini" ? "normal" : "completa";
}

/** Esc: un paso hacia abajo. */
export function modoAnterior(m: ModoLlamada): ModoLlamada {
  return m === "completa" ? "normal" : "mini";
}

type Area = { x: number; y: number; width: number; height: number };

/** La normal, centrada en el área y achicada (sin deformarse) si no cabe. */
export function lugarNormal(area: Area): Area {
  const escala = Math.min(1, (area.width * TOPE_NORMAL) / TAMANO_NORMAL.w, (area.height * TOPE_NORMAL) / TAMANO_NORMAL.h);
  const width = Math.round(TAMANO_NORMAL.w * escala);
  const height = Math.round(TAMANO_NORMAL.h * escala);
  return { x: Math.round(area.x + (area.width - width) / 2), y: Math.round(area.y + (area.height - height) / 2), width, height };
}

/** La esquina más cercana a donde se soltó la mini (nunca medio afuera). */
export function esquinaMasCercana(caja: Area, area: Area, margen = MARGEN_MINI): { x: number; y: number } {
  const izquierda = area.x + margen;
  const derecha = area.x + area.width - caja.width - margen;
  const arriba = area.y + margen;
  const abajo = area.y + area.height - caja.height - margen;
  const centroX = caja.x + caja.width / 2;
  const centroY = caja.y + caja.height / 2;
  return {
    x: Math.max(area.x, centroX < area.x + area.width / 2 ? izquierda : derecha),
    y: Math.max(area.y, centroY < area.y + area.height / 2 ? arriba : abajo),
  };
}

/** ¿Hay un menú o un diálogo abierto? Entonces Esc es para cerrarlo a él. */
export function escEsDeOtro(doc: Document): boolean {
  return !!doc.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]');
}
