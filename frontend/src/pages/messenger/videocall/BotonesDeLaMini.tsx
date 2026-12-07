import { useEffect, useState } from "react";
import { Mic, MicOff, Minus, PhoneOff, X } from "lucide-react";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { useGestoDeMiniatura } from "./BarraMiniaturaLlamada";

// LA MINI SE ESCONDE (Alvaro, 07/12/2026, preguntas y respuestas: «no se
// esconde… ni siquiera tiene los botoncitos para esconder»). Solo en la ventana
// de la llamada de la app de computador:
//   · «–» la encoge a una píldora (nombre, tiempo, micrófono y colgar).
//   · «x» la esconde SIN colgar; vuelve con «Volver a la llamada» de la barra
//     verde de Maven.

const boton = "flex h-6 w-6 items-center justify-center rounded-full bg-black/55 text-white/85 backdrop-blur-sm transition-colors hover:bg-black/75 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";

/** Arriba a la derecha de la mini: «–» (píldora) y «x» (esconder sin colgar). */
export function EsquinaDeLaMini({ onPildora, onOcultar }: { onPildora: () => void; onOcultar: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="absolute right-1.5 top-1.5 z-30 flex items-center gap-1" data-testid="esquina-mini">
      <button type="button" className={boton} onClick={onPildora} title={t("messenger.miniatura.pildora")} aria-label={t("messenger.miniatura.pildora")}>
        <Minus className="h-3.5 w-3.5" aria-hidden />
      </button>
      <button type="button" className={boton} onClick={onOcultar} title={t("messenger.miniatura.ocultar")} aria-label={t("messenger.miniatura.ocultar")}>
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

const reloj = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60).toString().padStart(h ? 2 : 1, "0");
  const ss = (s % 60).toString().padStart(2, "0");
  return h ? `${h}:${m}:${ss}` : `${m}:${ss}`;
};

/** La mini encogida: ocupa toda la ventanita (300×52). Tocarla = mini otra vez. */
export function PildoraDeLlamada({ nombre, desde, micOn, onMic, onColgar, onAbrir, arrastrar }: {
  nombre: string;
  desde: number;
  micOn: boolean;
  onMic: () => void;
  onColgar: () => void;
  onAbrir: () => void;
  arrastrar?: (fase: "inicio" | "mover" | "fin") => void;
}) {
  const { t } = useLanguage();
  const gesto = useGestoDeMiniatura(onAbrir, arrastrar);
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div
      {...gesto}
      data-testid="pildora-llamada"
      title={t("messenger.miniatura.tocarParaAbrir")}
      className="fixed inset-0 z-[300] flex cursor-pointer touch-none select-none items-center gap-2 rounded-full bg-[hsl(220_6%_10%)] pl-3 pr-1.5 text-white"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-success" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{nombre}</span>
      <span className="shrink-0 font-mono text-xs tabular-nums text-white/60">{reloj(ahora - desde)}</span>
      <button
        type="button"
        onClick={onMic}
        title={t("messenger.call.microfono")}
        aria-label={t("messenger.call.microfono")}
        aria-pressed={micOn}
        className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors", micOn ? "bg-white/10 hover:bg-white/20" : "bg-destructive text-destructive-foreground hover:bg-destructive/90")}
      >
        {micOn ? <Mic className="h-4 w-4" aria-hidden /> : <MicOff className="h-4 w-4" aria-hidden />}
      </button>
      <button
        type="button"
        onClick={onColgar}
        title={t("messenger.zoom.salir")}
        aria-label={t("messenger.zoom.salir")}
        className="flex h-8 w-10 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        <PhoneOff className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
