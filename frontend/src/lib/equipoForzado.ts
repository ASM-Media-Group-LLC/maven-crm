// EL MODO LIVIANO AUTOMÁTICO POR TRABAS (Alvaro, 30/11/2026: «se pone lento y
// se traban computadoras que no son muy fuertes»).
//
// Medido la semana del 24–30/11 (llamada_salud): a 15 personas la app se les
// trabó en más de la mitad de los minutos de llamada, y no solo a los equipos
// de 8 GB. Por eso el modo liviano ya no depende solo de la memoria del equipo:
// si en la llamada la página se traba (lag_ms alto o varias trabas en el
// minuto) en 2 de los últimos 3 minutos, se prende solo; se apaga solo tras
// 10 minutos seguidos sin trabas. La persona lo puede apagar (y queda apagado).

/** Un minuto «forzado»: la página se trabó más de esto… */
export const LAG_FORZADO_MS = 300;
/** …o tuvo al menos estas trabas. */
export const TRABAS_FORZADO = 3;
/** Minutos forzados (de los últimos 3) para prenderlo. */
export const MINUTOS_PARA_PRENDER = 2;
/** Minutos seguidos sin trabas para apagarlo solo. */
export const MINUTOS_PARA_APAGAR = 10;

export interface EstadoForzado {
  activo: boolean;
  /** Los últimos minutos, el más nuevo al final: true = forzado. */
  ultimos: boolean[];
  /** Minutos seguidos tranquilos desde que se prendió. */
  tranquilos: number;
}

export const FORZADO_INICIAL: EstadoForzado = { activo: false, ultimos: [], tranquilos: 0 };

export function minutoForzado(m: { lag_ms: number | null | undefined; trabas: number }): boolean {
  return (typeof m.lag_ms === "number" && m.lag_ms >= LAG_FORZADO_MS) || m.trabas >= TRABAS_FORZADO;
}

export function siguienteForzado(e: EstadoForzado, m: { lag_ms: number | null | undefined; trabas: number }): EstadoForzado {
  const forzado = minutoForzado(m);
  const ultimos = [...e.ultimos, forzado].slice(-3);
  if (!e.activo) {
    const activo = ultimos.filter(Boolean).length >= MINUTOS_PARA_PRENDER;
    return { activo, ultimos, tranquilos: 0 };
  }
  const tranquilos = forzado ? 0 : e.tranquilos + 1;
  return { activo: tranquilos < MINUTOS_PARA_APAGAR, ultimos, tranquilos };
}
