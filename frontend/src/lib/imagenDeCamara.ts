// CÁMARA PRENDIDA QUE NO DA IMAGEN (16/12/2026: «tengo la cámara activa pero
// Maven no la activa»). El vigilante (lib/falloDeCamara.ts) solo miraba que la
// pista existiera: una cámara «prendida» sin un solo cuadro pasaba por buena, con
// el recuadro negro y sin ningún aviso.
//
// Dos pasos, para no reiniciarle la cámara a nadie que se ve bien:
//  1. sospecha barata: el equipo dejó de mandar cuadros (`muted`) o el contador
//     de cuadros que se envían no avanza;
//  2. prueba de verdad: un <video> nuevo con esa pista. Si llega un cuadro, hay
//     imagen y no se toca nada.
export const SOSPECHAS_ANTES_DE_PROBAR = 2;

/** ¿El contador de cuadros se quedó quieto? Sin dato no se sospecha. */
export function cuadrosQuietos(antes: number | null, ahora: number | null): boolean {
  return antes !== null && ahora !== null && ahora === antes;
}

/** Los cuadros que la cámara le entregó a la conexión (ya con el fondo puesto). */
export async function cuadrosEnviados(sender: RTCRtpSender | undefined | null): Promise<number | null> {
  try {
    if (!sender) return null;
    let cuadros: number | null = null;
    (await sender.getStats()).forEach((f: { type?: string; kind?: string; frames?: number }) => {
      if (f.type === "media-source" && f.kind === "video" && typeof f.frames === "number") cuadros = f.frames;
    });
    return cuadros;
  } catch {
    return null;
  }
}

/** ¿Llega al menos un cuadro en `esperaMs`? Ante la duda, sí (no se toca). */
export function daImagen(pista: MediaStreamTrack, esperaMs = 4_000): Promise<boolean> {
  return new Promise((listo) => {
    let video: HTMLVideoElement;
    try {
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([pista]);
    } catch { listo(true); return; }
    const fin = (hay: boolean) => {
      window.clearTimeout(reloj);
      video.srcObject = null;
      listo(hay);
    };
    const reloj = window.setTimeout(() => fin(false), esperaMs);
    video.addEventListener("loadeddata", () => fin(true), { once: true });
    void video.play().catch(() => { /* loadeddata decide */ });
  });
}
