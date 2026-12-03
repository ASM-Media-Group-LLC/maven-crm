// LA LLAMADA COMO ZOOM (Alvaro, 02/12/2026: «la ventana se queda, no se puede
// cerrar, los botones se agrandan raro… no sigue los parámetros de Zoom»).
// Reemplaza a los tres tamaños fijos del 01/12/2026.
//
//   · normal   — en la app se estira libre desde las esquinas (mínimo 640×400)
//                y recuerda su tamaño; la primera vez 1100×700 centrada (máx. 92 %).
//   · mini     — 320×180 encima de todo en una esquina, solo quien habla.
//                En la app sale SOLA solo mientras compartes tu pantalla, o con
//                el botón «Mini». Tocarla vuelve a la normal.
//   · completa — pantalla completa (botón verde de la Mac o ↗). Esc la deja.
// Cambiar a otra app NO achica la llamada.
//
// La app de escritorio (desktop/src/ventanaDeLlamada.js) repite estas medidas:
// test/escritorio/llamadaComoZoom.test.ts exige que sean las mismas.
// La ventanita de Cowork (PersistentCallProvider) sigue usando los pasos de abajo.

export type ModoLlamada = "mini" | "normal" | "completa";

export const TAMANO_MINI = { w: 320, h: 180 } as const;
export const TAMANO_NORMAL = { w: 1100, h: 700 } as const;
/** Lo más chica que se puede estirar la normal en la app (02/12/2026). */
export const TAMANO_MINIMO = { w: 640, h: 400 } as const;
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

// QUE LA MINI NUNCA TAPE BOTONES (02/12/2026, empleado en la app de Windows:
// «la ventanita se queda fija en la esquina y tapa la burbuja del chat»).
// Los botones fijos de las esquinas (la nubecita del Messenger con su pila, el
// «Hub») se marcan con `data-esquina-reservada`; la mini y la píldora se
// corren para no quedar encima: primero hacia arriba/abajo (se apilan sobre la
// burbuja), y si así no caben, hacia el costado.

/** Marca de los botones fijos que la mini y la píldora no pueden tapar. */
export const ATRIBUTO_RESERVADA = "data-esquina-reservada";

/** Tamaño de la píldora (la mini recogida). */
export const TAMANO_PILDORA = { w: 216, h: 40 } as const;

const seTocan = (a: Area, b: Area, aire: number) =>
  a.x < b.x + b.width + aire && b.x < a.x + a.width + aire
  && a.y < b.y + b.height + aire && b.y < a.y + a.height + aire;

/** Dónde poner `caja` (que ya está en su esquina) para no tocar ninguna zona. */
export function apartarDeZonas(caja: Area, zonas: Area[], area: Area, aire = 12): { x: number; y: number } {
  const dentro = (p: { x: number; y: number }) => Math.min(
    p.x - area.x, p.y - area.y, area.x + area.width - p.x - caja.width, area.y + area.height - p.y - caja.height,
  ) >= 0;
  const abajo = caja.y + caja.height / 2 >= area.y + area.height / 2;
  const derecha = caja.x + caja.width / 2 >= area.x + area.width / 2;
  const libre = (p: { x: number; y: number }) =>
    dentro(p) && !zonas.some((z) => seTocan({ ...caja, ...p }, z, aire));
  const tocadas = zonas.filter((z) => seTocan(caja, z, aire));
  if (tocadas.length === 0) return { x: caja.x, y: caja.y };
  // Primero apilarse encima (o debajo, en las esquinas de arriba) de lo que tapa.
  let p = { x: caja.x, y: caja.y };
  for (let i = 0; i <= zonas.length; i++) {
    const z = zonas.find((zz) => seTocan({ ...caja, ...p }, zz, aire));
    if (!z) break;
    p = { x: p.x, y: abajo ? z.y - caja.height - aire : z.y + z.height + aire };
  }
  if (libre(p)) return p;
  // Si no cabe, al costado.
  p = { x: caja.x, y: caja.y };
  for (let i = 0; i <= zonas.length; i++) {
    const z = zonas.find((zz) => seTocan({ ...caja, ...p }, zz, aire));
    if (!z) break;
    p = { x: derecha ? z.x - caja.width - aire : z.x + z.width + aire, y: p.y };
  }
  if (libre(p)) return p;
  // Sin lugar libre (pantalla muy chica): al menos entera dentro de la pantalla.
  return {
    x: Math.max(area.x, Math.min(caja.x, area.x + area.width - caja.width)),
    y: Math.max(area.y, Math.min(caja.y, area.y + area.height - caja.height)),
  };
}
