// EL BOTÓN DEL MICRÓFONO, AL INSTANTE (Alvaro, 28/11/2026).
//
// Antes el botón esperaba a LiveKit para cambiar de color: la primera vez que
// alguien se prendía el micrófono (Meet, Cowork, Hub entran callados) se pedía
// el micrófono al sistema, se publicaba la pista y se armaba la cancelación de
// ruido, y recién ahí el botón cambiaba. Uno tocaba de nuevo creyendo que no
// había agarrado, y los toques se apilaban: terminaba al revés de lo que quería.
//
// Ahora:
//  1. El botón cambia EN EL ACTO (`mostrar(querido, true)`), con una marca de
//     «en camino» mientras LiveKit termina.
//  2. Un solo trabajo a la vez: los toques que llegan mientras tanto solo
//     cambian lo QUERIDO, y al terminar se aplica lo último. Tres toques
//     rápidos = queda como dice el tercero, sin tres operaciones en fila.
//  3. Si falla, el botón vuelve a lo que de verdad está y se avisa.
//
// Función pura sobre un «puerto»: sin LiveKit ni React, para poder probarla.

export interface PuertoDelMicro {
  /** Cómo está de verdad el micrófono en la sala ahora mismo. */
  real: () => boolean;
  /** Prender o apagar de verdad. Tira si no se pudo. */
  aplicar: (prender: boolean) => Promise<void>;
  /** Qué dibujar: el estado que verá la persona y si sigue en camino. */
  mostrar: (prendido: boolean, enCamino: boolean) => void;
  /** No se pudo: avisar (el botón ya volvió a lo real). */
  alFallar: (err: unknown) => void;
  /** Cuánto tardó, desde el toque, en quedar prendido de verdad. */
  alMedirPrendido?: (ms: number) => void;
  ahora?: () => number;
}

export interface InterruptorDeMicro {
  /** Lo que hace el botón: invierte lo último que se pidió (o lo real). */
  alternar: () => Promise<void>;
  /** Prender o apagar a propósito (la pausa, por ejemplo). */
  poner: (prender: boolean) => Promise<void>;
  /** Lo que la persona pidió por último; si no hay nada en camino, lo real. */
  querido: () => boolean;
  /** ¿Hay un cambio en camino? */
  enCamino: () => boolean;
}

export function crearInterruptorDeMicro(p: PuertoDelMicro): InterruptorDeMicro {
  const ahora = p.ahora ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  let querido: boolean | null = null;
  let trabajo: Promise<void> | null = null;
  let tocadoEn: number | null = null;

  const correr = async () => {
    try {
      // Hasta que lo real coincida con lo último pedido. Cada vuelta aplica UNA
      // vez; si en el medio la persona volvió a tocar, la vuelta siguiente lo
      // corrige. El tope evita un bucle si `aplicar` no cambia nada.
      for (let vuelta = 0; vuelta < 4 && querido !== null && querido !== p.real(); vuelta++) {
        const objetivo = querido;
        try {
          await p.aplicar(objetivo);
        } catch (err) {
          querido = null;
          p.alFallar(err);
          return;
        }
        if (objetivo && p.real() && tocadoEn !== null) {
          p.alMedirPrendido?.(Math.max(0, Math.round(ahora() - tocadoEn)));
          tocadoEn = null;
        }
        // Lo pedido no quedó y nadie pidió otra cosa: no se insiste.
        if (p.real() !== objetivo && querido === objetivo) {
          querido = null;
          p.alFallar(new Error("el micrófono no cambió"));
          return;
        }
      }
    } finally {
      querido = null;
      trabajo = null;
      p.mostrar(p.real(), false);
    }
  };

  const poner = (prender: boolean): Promise<void> => {
    querido = prender;
    tocadoEn = prender ? ahora() : null;
    p.mostrar(prender, true);
    if (!trabajo) trabajo = correr();
    return trabajo;
  };

  return {
    alternar: () => poner(!(querido ?? p.real())),
    poner,
    querido: () => querido ?? p.real(),
    enCamino: () => trabajo !== null,
  };
}

/** ¿Sala de Cowork (también el Hub)? Solo ahí se re-pide el micrófono tras un
 *  silencio largo: era la cura de la pausa de Cowork (ver aplicarMic). */
export function esSalaDeCowork(sala: string | null | undefined): boolean {
  return !!sala && sala.startsWith("cowork_");
}
