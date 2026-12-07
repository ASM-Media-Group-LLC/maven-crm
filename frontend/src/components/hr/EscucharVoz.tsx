import { useEffect, useRef, useState } from "react";
import { Play, Square } from "lucide-react";
import { urlVozArgos } from "@/lib/vozArgos";
import { useLanguage } from "@/hooks/useLanguage";

// ▶ para oír exactamente lo que Argos le dijo a la persona (Alvaro, 07/12/2026).
// Busca el audio que ya existe (lib/vozArgos): no genera nada ni gasta.
// Un solo audio a la vez en toda la página.
let sonando: { audio: HTMLAudioElement; parar: () => void } | null = null;

export function EscucharVoz({ texto }: { texto: string }) {
  const { t } = useLanguage();
  const [estado, setEstado] = useState<"quieto" | "sonando" | "no">("quieto");
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);

  const tocar = async () => {
    if (estado === "sonando") { sonando?.parar(); return; }
    sonando?.parar();
    const audio = new Audio(await urlVozArgos(texto));
    const parar = () => { audio.pause(); if (vivo.current) setEstado("quieto"); if (sonando?.audio === audio) sonando = null; };
    sonando = { audio, parar };
    audio.onended = parar;
    audio.onerror = () => { if (sonando?.audio === audio) sonando = null; if (vivo.current) setEstado("no"); };
    setEstado("sonando");
    audio.play().catch(() => { if (vivo.current) setEstado("no"); });
  };

  if (estado === "no") return <span className="shrink-0 text-xs text-muted-foreground">{t("hr.voz.noDisponible")}</span>;
  const Icono = estado === "sonando" ? Square : Play;
  return (
    <button type="button" onClick={() => void tocar()}
      aria-label={estado === "sonando" ? t("hr.voz.parar") : t("hr.voz.escuchar")}
      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-border/60 px-2.5 text-xs font-medium text-foreground hover:bg-foreground/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground">
      <Icono className="h-3 w-3" aria-hidden />
      {estado === "sonando" ? t("hr.voz.parar") : t("hr.voz.escuchar")}
    </button>
  );
}
