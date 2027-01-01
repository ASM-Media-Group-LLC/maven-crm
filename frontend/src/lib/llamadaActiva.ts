// ¿Hay una llamada de LiveKit CONECTADA en esta pestaña, ahora?
//
// Lo pregunta `main.tsx` antes de recargar la página por un deploy. Cada merge
// a main despliega, y al desplegar cambian los nombres de los chunks: la
// pestaña que quedó abierta, al pedir uno, recibe 404 y Maven se recarga solo
// para pasar a la versión nueva. Eso está bien en una tabla; en medio de una
// reunión o de una sesión de Cowork es que se te caiga la llamada sin aviso —
// Jhon lo vivió en un Meet el 10/09/2026, en un día con diez deploys.
//
// A nivel de módulo, como la pausa y el latido: lo escribe `useLiveKit` al
// conectar y desconectar, y lo lee quien lo necesite sin depender de React.
// Es POR PESTAÑA a propósito (una recarga también lo es), así que no va a
// localStorage; `llamadaEnMaven.ts` cubre el caso entre pestañas para otra cosa.

// Un cierre puede llegar después de que otra instancia ya volvió a la
// misma sala. Solo se retira la marca de la conexión que terminó.
const salasConectadas = new Map<string, Set<object | string>>();

export function marcarLlamadaActiva(sala: string, instancia?: object): void {
  const conexionesDeSala = salasConectadas.get(sala) ?? new Set<object | string>();
  conexionesDeSala.add(instancia ?? sala);
  salasConectadas.set(sala, conexionesDeSala);
}

export function quitarLlamadaActiva(sala: string, instancia?: object): void {
  const conexionesDeSala = salasConectadas.get(sala);
  if (!conexionesDeSala) return;
  conexionesDeSala.delete(instancia ?? sala);
  if (!conexionesDeSala.size) salasConectadas.delete(sala);
}

/**
 * Una llamada que está ENTRANDO (pidiendo el token, conectando, publicando)
 * también cuenta: recargar en ese momento la corta igual, y `marcarLlamadaActiva`
 * recién llega cuando `room.connect` termina. Lo marca `useLiveKit` al empezar
 * `connect()`; devuelve cómo soltarlo, y se suelta siempre al terminar el intento
 * (bien, mal o reemplazado). Si conectó, para entonces ya quedó la sala marcada.
 * Cada intento tiene su propia marca: dos a la vez no se pisan.
 */
let conexiones = 0;
export function marcarConexionEnCurso(sala: string): () => void {
  const marca = `conectando:${sala}:${++conexiones}`;
  marcarLlamadaActiva(marca);
  return () => { salasConectadas.delete(marca); };
}

// EL HUB INACTIVO NO FRENA LA ACTUALIZACIÓN (Alvaro, 30/11/2026: «antes eran
// automáticos… tengo el botón de reload»). El Supervisor Hub queda conectado
// todo el día (salas `cowork_hub_…`): si contaba como llamada, Maven no se
// actualizaba nunca y el dueño se quedaba con el cartel. Meet y Cowork sí
// cuentan: con ellos se espera a colgar.
const PREFIJO_DEL_HUB = "cowork_hub_";

export function esSalaDelHub(sala: string): boolean {
  // Las marcas de «entrando» son `conectando:<sala>:<n>`.
  const nombre = sala.startsWith("conectando:") ? sala.slice("conectando:".length) : sala;
  return nombre.startsWith(PREFIJO_DEL_HUB);
}

// La reconexión puede pasar unos segundos sin una sala registrada. Y en
// el Hub, la transmisión o una conversación sí requieren proteger la ventana.
// Cada instancia se libera por separado aunque coincidan dos salas.
const protecciones = new Set<symbol>();
export function protegerLlamadaDeRecarga(): () => void {
  const propia = Symbol();
  protecciones.add(propia);
  return () => { protecciones.delete(propia); };
}

/** ¿Hay una llamada que una recarga cortaría? */
export function hayLlamadaActiva(): boolean {
  if (protecciones.size > 0) return true;
  for (const sala of salasConectadas.keys()) if (!esSalaDelHub(sala)) return true;
  return false;
}

/** ¿Esta página está conectada a esa sala ahora mismo? */
export function salaConectadaAqui(sala: string | null): boolean {
  return !!sala && salasConectadas.has(sala);
}

/** Para tests. */
export function olvidarLlamadasActivas(): void {
  salasConectadas.clear();
  protecciones.clear();
}
