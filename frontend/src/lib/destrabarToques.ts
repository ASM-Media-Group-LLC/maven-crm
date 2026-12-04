// La pantalla nunca queda «sin toques» (04/12/2026, app de iPhone).
// Con una ventana o menú de Radix abierto, el body lleva `pointer-events: none`.
// Si el menú se desmonta de golpe (elegir «Settings» en el menú de la persona,
// que vive dentro del panel lateral del celular, cierra los dos a la vez), ese
// estilo puede quedar pegado: la página se ve bien pero no responde a toques ni
// deja deslizar. Al cambiar de pantalla, si ya no hay nada abierto, se quita.

/** Ventanas y menús de Radix que sí deben bloquear el resto mientras están abiertos. */
const SELECTOR_ABIERTO = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]';

/** Quita el bloqueo de toques del body si quedó pegado sin ninguna ventana abierta. */
export function destrabarToques(doc: Document = document): boolean {
  const body = doc.body;
  if (!body || body.style.pointerEvents !== "none") return false;
  if (doc.querySelector(SELECTOR_ABIERTO)) return false;
  body.style.pointerEvents = "";
  return true;
}
