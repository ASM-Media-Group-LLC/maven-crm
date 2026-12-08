import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { medidaDelMosaico } from "@/lib/hubComoMeet";

// Todas las pantallas del mismo tamaño, juntas al centro, como Zoom y Meet
// (Alvaro, 07/12/2026). La medida sale de lib/hubComoMeet.ts (medidaDelMosaico).
const HUECO = 8;

export default function MosaicoIgual({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setTam((a) => (a.w === el.clientWidth && a.h === el.clientHeight ? a : { w: el.clientWidth, h: el.clientHeight }));
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const hijos = Children.toArray(children);
  const m = medidaDelMosaico(hijos.length, tam.w, tam.h, HUECO);
  return (
    <div ref={caja} data-mosaico-igual className="flex min-h-0 w-full flex-1 flex-wrap content-center items-center justify-center" style={{ gap: HUECO }}>
      {m.ancho > 0 && hijos.map((h, i) => (
        <div key={isValidElement(h) && h.key != null ? h.key : i} className="shrink-0" style={{ width: m.ancho, height: m.alto }}>{h}</div>
      ))}
    </div>
  );
}
