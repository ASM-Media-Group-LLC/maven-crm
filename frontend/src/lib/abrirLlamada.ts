import { esMovil, estaInstalada } from "@/lib/plataformaPwa";

// ABRIR UNA LLAMADA (Alvaro, 02/12/2026: «llamadas dentro de la misma app»).
//
// En la computadora la llamada se abre en su pestaña (o ventana de la app de
// escritorio) para que Maven siga usable al lado. En el CELULAR eso no sirve:
//  · en el iPhone con Maven instalado, window.open salta a Safari, que no comparte
//    la sesión → pide entrar de nuevo;
//  · en la app de iPhone (Capacitor) se sale de la app o no hace nada;
//  · y como suele correr después de un `await`, el bloqueador de ventanas lo frena.
// Por eso en el celular (o instalada) la llamada se abre en la MISMA pantalla.
export function abrirLlamadaEnMismaVentana(): boolean {
  try {
    return esMovil() || estaInstalada();
  } catch {
    return false;
  }
}

/** Abre la ruta de la llamada: misma pantalla en el celular, pestaña aparte en la compu. */
export function abrirLlamada(url: string, target: string): void {
  if (abrirLlamadaEnMismaVentana()) {
    window.location.assign(url);
    return;
  }
  window.open(url, target, "noopener");
}
