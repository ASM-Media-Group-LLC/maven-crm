// Un catálogo privado traduce únicamente las claves que pasaron la verificación.
// No se agregan los discos anteriores a las raíces de escritura ni a la caché.
import fs from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function cargarRecuperados(fichero) {
  const { origen, destino, archivos } = JSON.parse(fs.readFileSync(fichero, "utf8"));
  if (!uuid.test(origen) || !uuid.test(destino) || origen === destino || !Array.isArray(archivos))
    throw new Error("Catálogo de recuperación inválido");
  const mapa = new Map();
  for (const [id, anterior, size] of archivos) {
    const trozos = String(anterior).split("/");
    const valido = trozos.length === 1 || (trozos.length === 2 && trozos[0] === "google");
    const clave = destino + "/" + id;
    if (!valido || !uuid.test(trozos.at(-1)) || !uuid.test(id) || !Number.isSafeInteger(size)
      || size <= 0 || mapa.has(clave)) throw new Error("Entrada de recuperación inválida");
    mapa.set(clave, { relativo: origen + "/" + anterior, size });
  }
  return mapa;
}

export async function recuperarLectura(conf, clave) {
  const entrada = conf.recuperados?.get(clave);
  if (!entrada) return null;
  for (const [i, disco] of conf.origenesLectura.entries()) {
    const ruta = path.resolve(disco, entrada.relativo);
    try {
      const s = await lstat(ruta);
      if (s.isFile() && s.size === entrada.size && await realpath(ruta) === ruta)
        return { raiz: conf.raices[i], ruta, size: s.size, fecha: s.mtime };
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  return null;
}
