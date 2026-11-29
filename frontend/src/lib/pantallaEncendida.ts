// LA PANTALLA NO SE APAGA EN PLENA LLAMADA (Alvaro, 28/11/2026).
//
// En el teléfono, si nadie toca la pantalla durante una llamada (escuchando una
// reunión, mirando una pantalla compartida) el sistema la apaga a los 30 s y,
// con eso, el navegador congela la pestaña: se corta el video y a veces el
// audio. La API «Screen Wake Lock» le pide al navegador que no la apague.
//
// - Se pide al entrar a la llamada y se suelta al salir.
// - El navegador la suelta solo cuando la pestaña se esconde: al volver
//   (`visibilitychange`) se pide de nuevo.
// - Si el navegador no la tiene (o la niega), no pasa nada: ni avisos ni errores.

interface CandadoDePantalla {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (tipo: "release", cb: () => void) => void;
}

interface ConCandado {
  wakeLock?: { request: (tipo: "screen") => Promise<CandadoDePantalla> };
}

/** Pide que la pantalla siga encendida. Devuelve quién la suelta (nunca tira). */
export function mantenerPantallaEncendida(
  nav: ConCandado | undefined = typeof navigator !== "undefined" ? (navigator as unknown as ConCandado) : undefined,
  doc: Document | undefined = typeof document !== "undefined" ? document : undefined,
): () => void {
  if (!nav?.wakeLock || typeof nav.wakeLock.request !== "function") return () => {};
  let candado: CandadoDePantalla | null = null;
  let pidiendo = false;
  let activo = true;

  const pedir = async () => {
    if (!activo || pidiendo || (candado && !candado.released)) return;
    if (doc && doc.visibilityState !== "visible") return;
    pidiendo = true;
    try {
      const nuevo = await nav.wakeLock!.request("screen");
      if (!activo) { void nuevo.release().catch(() => {}); return; }
      candado = nuevo;
      nuevo.addEventListener?.("release", () => { if (candado === nuevo) candado = null; });
    } catch {
      /* sin permiso, batería baja o pestaña escondida: se reintenta al volver */
    } finally {
      pidiendo = false;
    }
  };

  const alCambiarVisibilidad = () => { if (doc?.visibilityState === "visible") void pedir(); };
  doc?.addEventListener("visibilitychange", alCambiarVisibilidad);
  void pedir();

  return () => {
    activo = false;
    doc?.removeEventListener("visibilitychange", alCambiarVisibilidad);
    const c = candado;
    candado = null;
    if (c && !c.released) void c.release().catch(() => {});
  };
}
