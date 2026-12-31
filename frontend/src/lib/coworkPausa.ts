// ¿Esta persona marcó "Baño" o "Break" ahora mismo?
//
// Vive FUERA de React a propósito, igual que la llamada y que la presencia. El
// supervisor de encuadre corre dentro de la llamada (que sobrevive a navegar a
// otra sección de Maven), pero la pausa se marca desde la página de Cowork, que
// no sobrevive. Si el dato viajara por props, al navegar el supervisor perdería
// de vista la pausa y empezaría a reclamarle encuadre a alguien que avisó que
// se iba — que es exactamente lo que el botón de pausa promete evitar.
//
// No hace falta que sea reactivo: el supervisor lo consulta en cada tic.

let enPausa = false;
const cambios = new Set<() => void>();
export function escucharPausa(f: () => void) {
  cambios.add(f);
  return () => { cambios.delete(f); };
}
function notificar(antes: boolean) {
  if (antes !== estaEnPausa()) for (const f of cambios) f();
}
// Lo que dice la BASE (01/12/2026): la pausa abierta desde el menú («Registrar
// horas») o desde otra pestaña no pasa por la página de Cowork. Sin esto, con la
// llamada en la ventanita, Argos le pedía cámara a alguien que estaba comiendo.
let enPausaServidor = false;

/** Lo llama la página de Cowork cada vez que cambia el estado de pausa. */
export function marcarPausa(valor: boolean) {
  const antes = estaEnPausa();
  enPausa = valor;
  notificar(antes);
}

/** Lo llama PausaDelServidor con lo que responde la base (mi_pausa). */
export function marcarPausaServidor(valor: boolean) {
  const antes = estaEnPausa();
  enPausaServidor = valor;
  notificar(antes);
}

export function estaEnPausa(): boolean {
  return enPausa || enPausaServidor;
}
