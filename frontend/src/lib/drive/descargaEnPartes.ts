// BAJAR UN ARCHIVO GRANDE EN PEDAZOS A LA VEZ (Alvaro, 30/11/2026).
//
// Por qué: el túnel entre la mini y la «puerta» del Drive deja ~8-11 MB/s por
// conexión, aunque el disco da ~190 MB/s y la salida de la mini 281 Mbps.
// Medido el 30/11: 1 conexión ≈ 11 MB/s; 4 a la vez ≈ 26 MB/s en total. Así
// que un archivo grande se pide en pedazos (Range) por 4 conexiones y cada
// pedazo se escribe en su lugar del archivo elegido con «Guardar como» (Chrome
// y Edge de computador): nada grande se queda en la memoria. Sin «Guardar
// como» (Safari, teléfono) o si es chico, baja como siempre.

/** Desde este tamaño conviene en pedazos (más chico, el navegador ya va bien). */
export const DESDE_BYTES = 64 * 1024 * 1024;
/** El tamaño de cada pedazo. */
export const PARTE_BYTES = 16 * 1024 * 1024;
/** Cuántas conexiones a la vez (más no rinde: la puerta llega a ~26 MB/s). */
export const EN_PARALELO = 4;
const INTENTOS = 3;

export function convieneEnPartes(size: number | null | undefined, hayGuardarComo: boolean): boolean {
  return hayGuardarComo && typeof size === "number" && size >= DESDE_BYTES;
}

/** Los pedazos [desde, hasta] (los dos incluidos, como en Range). */
export function partesDe(size: number, parte = PARTE_BYTES): Array<[number, number]> {
  const r: Array<[number, number]> = [];
  for (let desde = 0; desde < size; desde += parte) r.push([desde, Math.min(size, desde + parte) - 1]);
  return r;
}

export class ErrorDePedazo extends Error {}

export interface OpcionesEnPartes {
  url: string;
  size: number;
  /** Escribe `datos` en la posición `pos` del archivo de destino. */
  escribir: (pos: number, datos: Uint8Array) => Promise<void>;
  senal?: AbortSignal;
  /** Bytes recibidos hasta ahora (de todos los pedazos). */
  alAvanzar?: (recibido: number) => void;
  traer?: typeof fetch;
  enParalelo?: number;
  parte?: number;
  esperarMs?: (intento: number) => number;
}

/** Baja el archivo entero en pedazos a la vez. Devuelve los bytes escritos. */
export async function bajarEnPartes(o: OpcionesEnPartes): Promise<number> {
  const traer = o.traer ?? fetch.bind(globalThis);
  const partes = partesDe(o.size, o.parte);
  // Si un pedazo falla del todo, se cortan los demás (no siguen bajando a lo loco).
  const corte = new AbortController();
  if (o.senal?.aborted) corte.abort();
  else o.senal?.addEventListener("abort", () => corte.abort(), { once: true });
  const senal = corte.signal;
  let siguiente = 0;
  let recibido = 0;
  const esperar = o.esperarMs ?? ((i: number) => 1000 * i);

  const bajarPedazo = async ([desde, hasta]: [number, number]) => {
    const largo = hasta - desde + 1;
    for (let intento = 1; ; intento++) {
      let contado = 0;
      try {
        const r = await traer(o.url, { headers: { Range: `bytes=${desde}-${hasta}` }, signal: senal });
        // Un 200 con el archivo entero = el servidor no entiende pedazos: no seguir así.
        if (r.status !== 206) throw new ErrorDePedazo(`El NAS contestó ${r.status} a un pedazo`);
        if (!r.body) throw new ErrorDePedazo("El NAS no mandó el pedazo");
        const datos = new Uint8Array(largo);
        const lector = r.body.getReader();
        for (;;) {
          const { done, value } = await lector.read();
          if (done) break;
          if (contado + value.length > largo) throw new ErrorDePedazo("El pedazo llegó más grande de lo pedido");
          datos.set(value, contado);
          contado += value.length;
          recibido += value.length;
          o.alAvanzar?.(recibido);
        }
        if (contado !== largo) throw new ErrorDePedazo(`El pedazo llegó incompleto (${contado} de ${largo})`);
        await o.escribir(desde, datos);
        return;
      } catch (e) {
        recibido -= contado;
        if (senal.aborted || intento >= INTENTOS || (e instanceof ErrorDePedazo && /contestó [^5]/.test(e.message))) throw e;
        await new Promise((listo) => setTimeout(listo, esperar(intento)));
      }
    }
  };

  const trabajador = async () => {
    while (siguiente < partes.length) {
      if (senal.aborted) throw new DOMException("Cancelada", "AbortError");
      await bajarPedazo(partes[siguiente++]);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(o.enParalelo ?? EN_PARALELO, partes.length) }, trabajador));
  } catch (e) {
    corte.abort();
    throw e;
  }
  return o.size;
}
