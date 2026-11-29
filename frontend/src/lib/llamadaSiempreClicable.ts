// La llamada siempre se puede tocar, aunque haya una ventana o un menú abierto
// (28/11/2026). Con un Dialog/Sheet/AlertDialog/DropdownMenu abierto, Radix pone
// `pointer-events: none` en el body y cuenta como «afuera» cualquier toque que
// no sea dentro de la ventana: el toque en «Contestar» cerraba la ventana en vez
// de contestar. Los widgets de llamada llevan `pointer-events-auto` (para que el
// toque les llegue) y aquí se avisa a Radix que esos toques NO son «afuera».
//
// Radix despacha `dismissableLayer.pointerDownOutside` / `focusOutside` sobre el
// elemento tocado; un oyente en captura en `document` lo ve antes que Radix y,
// con preventDefault, la ventana abierta no se cierra.

/** Zonas de llamada que nunca cuentan como «afuera» de una ventana abierta. */
export const SELECTOR_LLAMADA = "[data-llamada-entrante], [data-llamada-flotante]";

const EVENTOS_AFUERA = ["dismissableLayer.pointerDownOutside", "dismissableLayer.focusOutside"] as const;

/** ¿El toque/foco cayó dentro de un widget de llamada? */
export function esToqueEnLlamada(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(SELECTOR_LLAMADA) !== null;
}

function noEsAfuera(e: Event) {
  if (esToqueEnLlamada(e.target)) e.preventDefault();
}

let instalado = false;

/** Instala (una sola vez) el oyente que protege los toques en la llamada. */
export function instalarLlamadaSiempreClicable() {
  if (instalado || typeof document === "undefined") return;
  instalado = true;
  for (const nombre of EVENTOS_AFUERA) document.addEventListener(nombre, noEsAfuera, true);
}
