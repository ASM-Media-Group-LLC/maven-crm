// BAJAR UN ARCHIVO NO PUEDE CORTAR LA LLAMADA (16/12/2026).
//
// El Drive bajaba los archivos con `window.location.href = url`. Como el NAS
// contesta «adjunto», la página no cambia; pero el navegador avisa igual que se
// está yendo (`beforeunload`), y si el NAS contestara un error SÍ la cambiaría.
// Con una llamada en curso se baja por un marco escondido, igual que el .zip
// (hooks/useDriveVarios.ts, mandarAlNas). Sin llamada, como siempre.
import { hayLlamadaActiva } from "@/lib/llamadaActiva";

export function bajarSinSalir(url: string): void {
  if (!hayLlamadaActiva()) { window.location.href = url; return; }
  const marco = document.createElement("iframe");
  marco.hidden = true;
  marco.tabIndex = -1;
  marco.setAttribute("aria-hidden", "true");
  marco.src = url;
  document.body.appendChild(marco);
  // Sacarlo antes de que el NAS conteste cortaría la descarga.
  window.setTimeout(() => marco.remove(), 10 * 60_000);
}
