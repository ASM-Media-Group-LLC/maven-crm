import { useEffect, useState, type RefObject } from "react";
import { escEsDeOtro } from "@/lib/modoDeLlamada";

// LAS BARRAS SE ESCONDEN SOLAS, COMO ZOOM (Alvaro, 02/12/2026). Con el mouse
// quieto 3 s, la barra de arriba y la de abajo se desvanecen; al mover el mouse,
// tocar o teclear vuelven. Solo se desvanecen (siguen ocupando su lugar): el
// video no salta ni cambia de tamaño.
// No se esconden con un menú abierto, con el mouse encima o con el foco en ellas.
// En el teléfono (dedo) no se esconden nunca: `activo` va en false.

export const BARRAS_SE_ESCONDEN_MS = 3000;
/** Marca de las barras: el mouse o el foco encima las deja quietas. */
export const ATRIBUTO_BARRA = "data-barra-llamada";

export function useBarrasQueSeEsconden(activo: boolean, raizRef: RefObject<HTMLElement | null>): boolean {
  const [visibles, setVisibles] = useState(true);
  useEffect(() => {
    const raiz = raizRef.current;
    if (!activo || !raiz) {
      setVisibles(true);
      return;
    }
    const doc = raiz.ownerDocument;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const ocupada = () => {
      if (escEsDeOtro(doc)) return true;
      const enfocado = doc.activeElement as HTMLElement | null;
      if (enfocado?.closest?.(`[${ATRIBUTO_BARRA}]`)) return true;
      try { return !!raiz.querySelector(`[${ATRIBUTO_BARRA}]:hover`); } catch { return false; }
    };
    const programar = () => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        if (ocupada()) { programar(); return; }
        setVisibles(false);
      }, BARRAS_SE_ESCONDEN_MS);
    };
    const mostrar = () => { setVisibles(true); programar(); };
    raiz.addEventListener("pointermove", mostrar);
    raiz.addEventListener("pointerdown", mostrar);
    doc.addEventListener("keydown", mostrar);
    programar();
    return () => {
      clearTimeout(espera);
      raiz.removeEventListener("pointermove", mostrar);
      raiz.removeEventListener("pointerdown", mostrar);
      doc.removeEventListener("keydown", mostrar);
    };
  }, [activo, raizRef]);
  return activo ? visibles : true;
}
