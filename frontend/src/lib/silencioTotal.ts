import { useSyncExternalStore } from "react";

// SILENCIO TOTAL (Alvaro, 02/12/2026). Alguien con su contador de Maven abierto (en
// Cowork) entra a otro Meet y no podía callar a la gente de la sala. Ahora tiene un
// botón «Silencio total»:
//   · no oye a la gente de la sala de Cowork (volumen local en 0: nadie más se entera
//     ni se calla para los demás);
//   · no suenan los sonidos de mensajes ni de solicitudes;
//   · su micrófono se apaga;
//   · SÍ siguen: los avisos y la voz de Argos, y el timbre de una llamada directa a él;
//   · SIGUE compartiendo pantalla y cámara (no toca lo que Argos vigila);
//   · dura hasta que lo apague (se guarda en este navegador) y se ve una pastilla
//     «En silencio»; los jefes ven un parlante tachado junto a su nombre (presencia).

const CLAVE = "maven.silencio-total";
const oyentes = new Set<() => void>();

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

let actual = typeof window === "undefined" ? false : leer();

/** ¿Está en silencio total este navegador ahora? (para quien no es un componente). */
export function enSilencioTotal(): boolean {
  return actual;
}

export function fijarSilencioTotal(si: boolean): void {
  if (si === actual) return;
  actual = si;
  try {
    localStorage.setItem(CLAVE, si ? "1" : "0");
  } catch {
    /* sin almacenamiento: vale para esta pestaña */
  }
  oyentes.forEach((f) => f());
}

function suscribir(f: () => void): () => void {
  oyentes.add(f);
  // Otra pestaña lo prendió o apagó.
  const alCambiarEnOtra = (e: StorageEvent) => {
    if (e.key !== CLAVE) return;
    const nuevo = e.newValue === "1";
    if (nuevo !== actual) {
      actual = nuevo;
      oyentes.forEach((o) => o());
    }
  };
  window.addEventListener("storage", alCambiarEnOtra);
  return () => {
    oyentes.delete(f);
    window.removeEventListener("storage", alCambiarEnOtra);
  };
}

export function useSilencioTotal(): [boolean, (si: boolean) => void] {
  const si = useSyncExternalStore(suscribir, enSilencioTotal, () => false);
  return [si, fijarSilencioTotal];
}

/** Escuchar cambios fuera de React (la presencia vuelve a publicarse). */
export function alCambiarSilencioTotal(f: () => void): () => void {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

/** Las llamadas que calla: solo la sala de Cowork (no una llamada directa ni un 1:1). */
export function callaEstaLlamada(clave: string | undefined | null): boolean {
  return !!clave && clave.startsWith("cowork-room-");
}
