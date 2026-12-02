import { useEffect, useState } from "react";
import { ATRIBUTO_RESERVADA } from "@/lib/modoDeLlamada";

type Zona = { x: number; y: number; width: number; height: number };

/** Dónde están ahora los botones fijos que la mini de la llamada no puede tapar
 *  (la nubecita del Messenger, el «Hub»…: `data-esquina-reservada`).
 *  Se vuelve a medir al cambiar el tamaño de la ventana, al soltar un arrastre
 *  (la nubecita se mueve) y cada segundo y medio mientras la mini está a la
 *  vista: barato (unos pocos getBoundingClientRect) y solo re-dibuja si cambió. */
export function useZonasReservadas(activo: boolean): Zona[] {
  const [zonas, setZonas] = useState<Zona[]>([]);
  useEffect(() => {
    if (!activo) { setZonas((z) => (z.length ? [] : z)); return; }
    const medir = () => {
      const nuevas: Zona[] = [];
      document.querySelectorAll<HTMLElement>(`[${ATRIBUTO_RESERVADA}]`).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) nuevas.push({ x: r.left, y: r.top, width: r.width, height: r.height });
      });
      setZonas((viejas) => (JSON.stringify(viejas) === JSON.stringify(nuevas) ? viejas : nuevas));
    };
    medir();
    const alSoltar = () => requestAnimationFrame(medir);
    window.addEventListener("resize", medir);
    window.addEventListener("pointerup", alSoltar);
    const id = window.setInterval(medir, 1500);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointerup", alSoltar);
      window.clearInterval(id);
    };
  }, [activo]);
  return zonas;
}
