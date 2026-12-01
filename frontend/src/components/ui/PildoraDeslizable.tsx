import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

// UNA PÍLDORA QUE SE NOTA QUE SE DESLIZA (Alvaro, 30/11/2026: «no se sabe que se
// puede hacer scroll hacia la derecha e izquierda»): flechas ‹ › a los lados, solo
// cuando hay fichas escondidas hacia ese lado, y el borde que se desvanece donde la
// píldora sigue. Las flechas mueven una pantallita; también se desliza con el dedo
// o la rueda.

export function PildoraDeslizable({ children, className, etiquetaIzq, etiquetaDer, cajaProps }: {
  children: ReactNode;
  className?: string;
  etiquetaIzq: string;
  etiquetaDer: string;
  /** Atributos de la caja que se desliza (p. ej. data-* para encontrarla). */
  cajaProps?: Record<string, string>;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [lados, setLados] = useState({ izq: false, der: false });
  const medir = useCallback(() => {
    const el = caja.current;
    if (!el) return;
    setLados({ izq: el.scrollLeft > 4, der: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    medir();
    el.addEventListener("scroll", medir, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild);
    return () => { el.removeEventListener("scroll", medir); ro?.disconnect(); };
  }, [medir]);
  const mover = (dir: 1 | -1) => caja.current?.scrollBy({ left: dir * Math.max(160, (caja.current.clientWidth ?? 300) * 0.7), behavior: "smooth" });
  const flecha = "absolute top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border/60 bg-background/90 text-foreground shadow-md backdrop-blur transition hover:bg-background";
  return (
    <div className={cn("relative min-w-0", className)}>
      <div ref={caja} {...cajaProps}
        className={cn("overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          lados.izq && lados.der ? "[mask-image:linear-gradient(to_right,transparent,black_2.5rem,black_calc(100%-2.5rem),transparent)]"
            : lados.der ? "[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]"
            : lados.izq ? "[mask-image:linear-gradient(to_right,transparent,black_2.5rem)]" : "")}>
        {children}
      </div>
      {lados.izq && (
        <button type="button" onClick={() => mover(-1)} aria-label={etiquetaIzq} title={etiquetaIzq} className={cn(flecha, "-left-1")}>
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}
      {lados.der && (
        <button type="button" onClick={() => mover(1)} aria-label={etiquetaDer} title={etiquetaDer} className={cn(flecha, "-right-1")}>
          <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
