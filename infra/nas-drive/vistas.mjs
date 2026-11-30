// LA COPIA LIVIANA DE CADA VIDEO (Alvaro, 30/11/2026: «lo importante es que
// ellas puedan ver y correr lo que ya subieron»). docs/link-creadora-drive.md.
//
// La mini (M4 Pro) hace una copia 720p H.264 con el codificador por hardware
// (ffmpeg -c:v h264_videotoolbox): arranca al instante en cualquier teléfono y
// se adelanta. De paso arregla los videos HEVC del iPhone, que Chrome en
// Windows y muchos Android no reproducen. El original nunca se toca: «Ver
// original» y «Bajar» lo siguen dando.
//
// La primera vez que alguien pide la vista de un video, el NAS manda el
// original (para no hacerla esperar) y encola la copia; la próxima vez ya está.
// Las copias se hacen de a UNA (la CPU y el disco son de todos), con tope de
// 30 min; una que falla no se reintenta hasta dentro de un día.
//
// La caché vive al lado de los datos, como las miniaturas:
// <raíz>/.vistas/<ab>/<sha256(clave + tamaño)>.mp4. Borrarla es seguro.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";

export const CARPETA_VISTAS = ".vistas";
export const LADO_CORTO = 720;
export const TIEMPO_VISTA = 30 * 60 * 1000;
export const REINTENTO_VISTA_MS = 24 * 3600 * 1000;
/** Más que esto esperando: no se encola (se hará cuando alguien la vuelva a pedir). */
export const COLA_VISTAS_MAXIMA = 200;

export function rutaDeVista(raiz, clave, size) {
  const h = createHash("sha256").update(`${clave}:${size}`).digest("hex");
  return path.join(raiz, CARPETA_VISTAS, h.slice(0, 2), `${h}.mp4`);
}

/** Los argumentos de ffmpeg: el lado corto a 720 como mucho (nunca agranda),
 *  dimensiones pares, H.264 por hardware, AAC y «faststart» para que el
 *  navegador empiece a reproducir sin bajar todo. */
export function argumentosFfmpeg(origen, destino, codificador = "h264_videotoolbox") {
  const ancho = `if(gt(iw,ih),-2,min(${LADO_CORTO},iw))`;
  const alto = `if(gt(iw,ih),min(${LADO_CORTO},ih),-2)`;
  return [
    "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
    "-i", origen,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-vf", `scale='${ancho}':'${alto}',format=yuv420p`,
    "-c:v", codificador, "-b:v", "2500k", "-maxrate", "3500k", "-bufsize", "7000k",
    "-c:a", "aac", "-b:a", "128k", "-ac", "2",
    "-movflags", "+faststart",
    "-f", "mp4", destino,
  ];
}

/** La fila de copias: de a una, sin repetir la misma, con marca de falla. */
export function crearFabricaDeVistas({ ffmpeg = "/opt/homebrew/bin/ffmpeg", correr = execFile, ahora = Date.now } = {}) {
  const fila = [];
  const enCurso = new Set();
  const fallas = new Map();
  let activa = false;

  const hacer = (origen, destino) => new Promise((listo) => {
    const tmp = path.join(path.dirname(destino), `.tmp-${randomUUID()}.mp4`);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    const intento = (codificador, siguiente) => {
      correr(ffmpeg, argumentosFfmpeg(origen, tmp, codificador), { timeout: TIEMPO_VISTA, maxBuffer: 1024 * 1024 }, (err) => {
        if (!err) {
          fsp.rename(tmp, destino).then(() => listo(true), () => { fsp.rm(tmp, { force: true }).finally(() => listo(false)); });
          return;
        }
        fsp.rm(tmp, { force: true }).finally(() => (siguiente ? siguiente() : listo(false)));
      });
    };
    // Si el codificador por hardware no puede con este video, por software.
    intento("h264_videotoolbox", () => intento("libx264", null));
  });

  const seguir = async () => {
    if (activa) return;
    activa = true;
    try {
      while (fila.length) {
        const { origen, destino } = fila.shift();
        const ok = await hacer(origen, destino);
        if (!ok) { fallas.set(destino, ahora()); console.error("[nas-drive] vista falló:", path.basename(destino)); }
        enCurso.delete(destino);
      }
    } finally {
      activa = false;
    }
  };

  return {
    /** Encola la copia si hace falta. Devuelve si quedó encolada. */
    pedir(origen, destino) {
      if (enCurso.has(destino) || fila.length >= COLA_VISTAS_MAXIMA) return false;
      const f = fallas.get(destino);
      if (f && ahora() - f < REINTENTO_VISTA_MS) return false;
      if (fs.existsSync(destino)) return false;
      enCurso.add(destino);
      fila.push({ origen, destino });
      void seguir();
      return true;
    },
    pendientes: () => fila.length + (activa ? 1 : 0),
  };
}
