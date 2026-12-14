// PANTALLAZOS SUELTOS, COMO HUBSTAFF (Alvaro, 09/12/2026).
//
// Para quien trabaja fuera de Cowork y su Posición tiene «Pantallazos sueltos»:
// la PÁGINA decide cuándo (uno al azar cada tantos minutos del turno, según la empresa, nunca en pausa)
// y le pide a la app UNA foto de la pantalla. La app solo la toma y la devuelve:
// no guarda nada, no tiene llaves y no sube nada (eso lo hace la página con la
// sesión de la persona, igual que los de Cowork).
//
// Mac: solo si macOS YA dio «Grabación de pantalla» (pantallaPermitida solo
// consulta; nunca hace saltar el aviso). Si falta, contesta { error: "permiso" }
// y la página explica cómo darlo. Con varias pantallas, una foto de cada una
// (hasta 3); la página las junta en una sola imagen.
const { desktopCapturer } = require("electron");
const { pantallaPermitida } = require("./permisoPantalla");

const MAX_PANTALLAS = 3;

async function tomarPantallazo(ancho) {
  if (!pantallaPermitida()) return { error: "permiso" };
  const w = Math.max(640, Math.min(2000, Math.round(Number(ancho) || 1600)));
  try {
    const fuentes = await desktopCapturer.getSources({
      types: ["screen"],
      thumbnailSize: { width: w, height: Math.round(w * 0.75) },
      fetchWindowIcons: false,
    });
    const imagenes = fuentes
      .slice(0, MAX_PANTALLAS)
      .map((f) => f.thumbnail)
      .filter((i) => i && !i.isEmpty())
      .map((i) => i.toJPEG(80).toString("base64"));
    return imagenes.length ? { imagenes } : { error: "vacio" };
  } catch {
    return { error: "fallo" };
  }
}

module.exports = { tomarPantallazo };
