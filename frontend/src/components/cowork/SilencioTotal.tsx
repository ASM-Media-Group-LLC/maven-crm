import { BellOff, Volume2 } from "lucide-react";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import { useSilencioTotal } from "@/lib/silencioTotal";

// SILENCIO TOTAL (Alvaro, 02/12/2026): el botón en Cowork y la pastilla «En silencio»
// que se ve en toda Maven mientras está prendido (para que no se le olvide).
// Qué calla y qué no: ver lib/silencioTotal.ts.

export function BotonSilencioTotal({ className }: { className?: string }) {
  const { t } = useLanguage();
  const [si, fijar] = useSilencioTotal();
  return (
    <button
      type="button"
      onClick={() => fijar(!si)}
      aria-pressed={si}
      title={si ? t("cowork.silencioTotal.quitarAyuda") : t("cowork.silencioTotal.ayuda")}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors",
        si ? "border-warning/40 bg-warning/15 text-warning" : "border-border bg-muted text-foreground active:bg-muted/70",
        className,
      )}
    >
      {si ? <BellOff className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      {si ? t("cowork.silencioTotal.prendido") : t("cowork.silencioTotal.boton")}
    </button>
  );
}

/** Pastilla fija mientras el silencio total está prendido; tocarla lo apaga. En Cowork
 *  no sale (ahí ya está el botón). */
export function PastillaSilencioTotal() {
  const { t } = useLanguage();
  const [si, fijar] = useSilencioTotal();
  const { pathname } = useLocation();
  if (!si || pathname.startsWith("/cowork")) return null;
  return (
    <button
      type="button"
      onClick={() => fijar(false)}
      title={t("cowork.silencioTotal.quitarAyuda")}
      className="fixed left-1/2 top-[calc(0.5rem+env(safe-area-inset-top))] z-[60] inline-flex h-9 -translate-x-1/2 items-center gap-1.5 rounded-full border border-warning/40 bg-background/90 px-3.5 text-xs font-semibold text-warning shadow-sm backdrop-blur"
    >
      <BellOff className="h-3.5 w-3.5" />
      {t("cowork.silencioTotal.prendido")} · {t("cowork.silencioTotal.quitar")}
    </button>
  );
}
