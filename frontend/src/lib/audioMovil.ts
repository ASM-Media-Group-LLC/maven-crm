import { puenteNativo } from "@/lib/appNativa";
import { esMovil } from "@/lib/plataformaPwa";

// Una sesión de voz por teléfono. Dos salas de Cowork pueden compartirla.
// La sesión NO solicita permisos ni enciende pistas de micrófono.
const salas = new Map<() => void, () => void>();
let cerrar: (() => void) | undefined;
let interrumpida = false;

// Reiniciar una pista primero la destruye y después solicita otra. En segundo
// plano esa solicitud puede estar bloqueada, incluso si la pista seguía viva.
export function esperarParaRecapturar(): boolean {
  return interrumpida || (document.visibilityState === "hidden" && (esMovil() || !!puenteNativo()));
}

// Solo se llama al tocar el botón del micrófono. Si iOS indicó que no se
// reanude automáticamente, este gesto permite volver a solicitar la sesión.
export async function reintentarAudioMovil(): Promise<boolean> {
  if (!interrumpida || !salas.size) return true;
  try {
    const respuesta = await puenteNativo()?.nativePromise?.("AudioLlamada", "reintentar");
    return (respuesta as { disponible?: boolean } | undefined)?.disponible === true;
  } catch { return false; }
}

function abrirSesion() {
  const puente = puenteNativo();
  let timer: number | undefined;
  const volver = () => {
    if (document.visibilityState !== "visible" || interrumpida) return;
    // WebRTC intenta recuperar la pista por su cuenta al volver. Darle tiempo
    // y unir en una sola comprobación los avisos de iOS y de la página.
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (esperarParaRecapturar()) return;
      for (const revisar of salas.keys()) revisar();
    }, 900);
  };
  const salir = () => {
    salas.clear();
    cerrar?.();
  };
  document.addEventListener("visibilitychange", volver);
  window.addEventListener("pageshow", volver);
  window.addEventListener("pagehide", salir);

  let soltar = () => {};
  if (puente?.nativePromise) {
    const establecer = (activa: boolean) => {
      try {
        void puente.nativePromise?.("AudioLlamada", "establecer", { activa }).catch(() => {});
      } catch { /* una versión anterior puede no tener el puente de voz */ }
    };
    let escucha: ReturnType<NonNullable<typeof puente.addListener>> | undefined;
    try {
      escucha = puente.addListener?.("AudioLlamada", "recuperar", (datos) => {
        if (cerrar !== terminar) return;
        interrumpida = (datos as { interrumpida?: boolean } | null)?.interrumpida === true;
        if (interrumpida) {
          window.clearTimeout(timer);
          // Una interrupción del sistema sí corta la voz. Pasar a otra
          // aplicación o conectar auriculares no es una interrupción.
          for (const silenciar of salas.values()) silenciar();
        } else volver();
      });
    } catch { /* la página también avisa al volver */ }
    establecer(true);
    soltar = () => {
      establecer(false);
      try { void Promise.resolve(escucha?.remove()).catch(() => {}); } catch { /* puente cerrado */ }
    };
  } else {
    // Safari y navegadores que exponen Audio Session. El sistema decide si
    // permite continuar la captura en segundo plano en una página web.
    try {
      const audio = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (audio) {
        const previa = audio.type;
        audio.type = "play-and-record";
        soltar = () => {
          try { if (audio.type === "play-and-record") audio.type = previa; } catch { /* página cerrada */ }
        };
      }
    } catch { /* navegador sin soporte */ }
  }
  function terminar() {
    cerrar = undefined;
    interrumpida = false;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", volver);
    window.removeEventListener("pageshow", volver);
    window.removeEventListener("pagehide", salir);
    soltar();
  }
  return terminar;
}

export function mantenerAudioMovil(alVolver: () => void = () => {}, alInterrumpir: () => void = () => {}): () => void {
  if (!esMovil() && !puenteNativo()) return () => {};
  const revisar = () => alVolver();
  salas.set(revisar, alInterrumpir);
  cerrar ??= abrirSesion();
  if (interrumpida) alInterrumpir();
  return () => {
    if (salas.delete(revisar) && salas.size === 0) cerrar?.();
  };
}
