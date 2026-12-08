import { type ReactNode, useEffect, useState } from "react";

// PIEZAS DEL TABLERO DE LA PERSONA (Alvaro, 08/12/2026: «más como un dashboard, más
// bonito, con animaciones, que se mueva, las rueditas»): la rueda que se llena al entrar
// y el número que sube. Los colores son los del tema (verde, ámbar, rojo, principal);
// nada inventado. Si la persona pidió menos movimiento, todo sale quieto.

export type TonoRueda = "bien" | "ojo" | "mal" | "ahora" | "apagado";
// LOS MISMOS TONOS DE ARGOS (Alvaro, 08/12/2026: «los colores de la plataforma que usábamos
// en Argos no son los mismos»): cada rueda lleva el color de su pedazo en la barra de Shift
// (COLOR_BARRA / COLOR_FRANJA de PiezasShift), con la misma atenuación en oscuro. Aquí van
// como color de trazo (text-…) porque la rueda se dibuja con stroke.
const COLOR_RUEDA: Record<TonoRueda, string> = {
  bien: "text-success dark:text-success/55", ojo: "text-warning dark:text-warning/55", mal: "text-destructive", ahora: "text-primary", apagado: "text-foreground/20",
};
/** El color de cada cosa, el de la leyenda de Shift: trabajando verde, almuerzo azul, baño
 *  morado, sin cámara o pantalla ámbar, aviso de Argos rojo. */
export const TRAZO_ARGOS = {
  trabajo: "text-success dark:text-success/55",
  comida: "text-[hsl(var(--chart-1))] dark:text-[hsl(var(--chart-1)/0.65)]",
  bano: "text-[hsl(var(--chart-5))] dark:text-[hsl(var(--chart-5)/0.65)]",
  sinCamara: "text-warning dark:text-warning/55",
  aviso: "text-destructive",
} as const;
const LARGO = 2 * Math.PI * 16;

/** Una rueda: `parte` de 0 a 1 (más de 1 = llena). Adentro, lo que se le pase. */
export function Rueda({ parte, tono, lado = 56, grosor = 3.5, retraso = 0, color, children }: {
  parte: number | null; tono: TonoRueda; lado?: number; grosor?: number; retraso?: number;
  /** El color de la cosa (TRAZO_ARGOS); si no, el del tono. */
  color?: string; children?: ReactNode;
}) {
  const p = parte == null ? 1 : Math.max(0, Math.min(1, parte));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: lado, height: lado }}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth={grosor} className="text-foreground/[0.08]" />
        {p > 0 && (
          <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeWidth={grosor} strokeLinecap="round"
            className={`rueda-trazo ${tono === "apagado" ? COLOR_RUEDA.apagado : color ?? COLOR_RUEDA[tono]}`}
            style={{ strokeDasharray: LARGO, strokeDashoffset: LARGO * (1 - p), ["--rueda-largo" as string]: LARGO, ["--retraso" as string]: `${retraso}ms` }} />
        )}
      </svg>
      <span className="relative flex flex-col items-center justify-center leading-none">{children}</span>
    </span>
  );
}

const quieto = () => typeof window === "undefined" || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Un número que sube desde 0 hasta `n` al entrar (700 ms). */
export function useSube(n: number, ms = 700): number {
  const [v, setV] = useState(() => (quieto() ? n : 0));
  useEffect(() => {
    if (quieto() || typeof requestAnimationFrame === "undefined") { setV(n); return; }
    let cuadro = 0;
    const t0 = performance.now();
    const paso = (ahora: number) => {
      const k = Math.min(1, (ahora - t0) / ms);
      setV(Math.round(n * (1 - Math.pow(1 - k, 3))));
      if (k < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [n, ms]);
  return v;
}
export function Sube({ n, children }: { n: number; children?: (v: number) => ReactNode }) {
  const v = useSube(n);
  return <>{children ? children(v) : v}</>;
}
