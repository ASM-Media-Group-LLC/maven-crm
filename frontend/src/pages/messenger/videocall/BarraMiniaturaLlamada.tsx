import { useEffect, useRef, useState, type PointerEvent } from "react";
import { escritorio, type EstadoMiniaturaLlamada } from "@/lib/escritorio";
import { escEsDeOtro } from "@/lib/modoDeLlamada";

// LA VENTANA DE LA LLAMADA EN LA APP (Alvaro, 01/12/2026; como Zoom 02/12/2026).
// La app (desktop/src/ventanaDeLlamada.js) maneja la ventana y avisa el modo;
// la página dibuja lo que toca y pide los cambios con los controles.
// Ya no hay barra de arriba en la mini ni botón de anclar: la mini entera se
// arrastra, y tocarla abre la normal.

/** El estado de la ventana de la llamada (null fuera de la app o en una app vieja sin ventanita). */
export function useMiniaturaLlamada(activa: boolean) {
  const [estado, setEstado] = useState<EstadoMiniaturaLlamada | null>(null);
  useEffect(() => {
    const app = escritorio();
    if (!activa || !app?.miniaturaLlamada || !app.alCambiarMiniaturaLlamada) {
      setEstado(null);
      return;
    }

    let vigente = true;
    let huboEvento = false;
    const cancelar = app.alCambiarMiniaturaLlamada((nuevo) => {
      huboEvento = true;
      if (vigente) setEstado(nuevo);
    });
    void app.miniaturaLlamada("estado").then((inicial) => {
      if (vigente && !huboEvento) setEstado(inicial);
    }).catch(() => {});
    return () => {
      vigente = false;
      cancelar();
      // Terminó la llamada (o salió de ella): la ventana vuelve a la normal y
      // deja de achicarse sola, para que se lea y se cierre lo que quede.
      void app.miniaturaLlamada?.("sin-llamada")?.catch(() => {});
    };
  }, [activa]);
  return activa ? estado : null;
}

/** Mover la mini y tocarla. Un toque (sin moverla) llama a `alTocar`; arrastrar
 *  le pide a la app que la mueva (y al soltarla se pega a la esquina más cercana).
 *  Los botones de adentro (micrófono, colgar) no arrastran ni cuentan como toque. */
export function useGestoDeMiniatura(alTocar: () => void, arrastrar?: (fase: "inicio" | "mover" | "fin") => void) {
  const puntero = useRef<{ id: number; x: number; y: number; movida: boolean } | null>(null);
  const cuadro = useRef<number | null>(null);
  const soltar = () => {
    if (cuadro.current !== null) {
      cancelAnimationFrame(cuadro.current);
      cuadro.current = null;
    }
    puntero.current = null;
    arrastrar?.("fin");
  };
  useEffect(() => () => {
    if (cuadro.current !== null) cancelAnimationFrame(cuadro.current);
    if (puntero.current !== null) arrastrar?.("fin");
  }, [arrastrar]);
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || puntero.current !== null) return;
      if ((e.target as HTMLElement).closest("button, a, input, [role='button']")) return;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* jsdom */ }
      puntero.current = { id: e.pointerId, x: e.screenX, y: e.screenY, movida: false };
      arrastrar?.("inicio");
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const p = puntero.current;
      if (!p || e.pointerId !== p.id) return;
      // En la pantalla (screenX/Y), no en la página: la ventana se mueve con el mouse.
      if (!p.movida && Math.hypot(e.screenX - p.x, e.screenY - p.y) >= 4) p.movida = true;
      if (!arrastrar || cuadro.current !== null) return;
      cuadro.current = requestAnimationFrame(() => {
        cuadro.current = null;
        arrastrar("mover");
      });
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      const p = puntero.current;
      if (!p || e.pointerId !== p.id) return;
      soltar();
      if (!p.movida) alTocar();
    },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => { if (puntero.current?.id === e.pointerId) soltar(); },
    onLostPointerCapture: (e: PointerEvent<HTMLElement>) => { if (puntero.current?.id === e.pointerId) soltar(); },
  };
}

/** Esc deja la pantalla completa en la ventana de la app (como Zoom, 02/12/2026:
 *  nunca achica la normal a mini). `activo` va solo mientras está en completa.
 *  Si hay un menú o diálogo abierto, Esc es para cerrarlo a él. */
export function useEscBajaUnPaso(activo: boolean, doc: Document | null | undefined) {
  useEffect(() => {
    const app = escritorio();
    if (!activo || !doc || !app?.miniaturaLlamada) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat || escEsDeOtro(doc)) return;
      void app.miniaturaLlamada?.("atras")?.catch(() => {});
    };
    doc.addEventListener("keydown", alTeclear);
    return () => doc.removeEventListener("keydown", alTeclear);
  }, [activo, doc]);
}
