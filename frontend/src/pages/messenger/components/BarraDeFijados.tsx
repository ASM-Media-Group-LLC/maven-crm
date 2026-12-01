// Barrita de mensajes FIJADOS arriba del chat, como WhatsApp (Alvaro, 01/12/2026).
// Muestra uno; tocarla lleva a ese mensaje y la siguiente vez muestra el próximo.
// Con varios, unas rayitas a la izquierda dicen cuál es de cuántos.
import { useEffect, useState } from "react";
import { Pin, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import type { MensajeFijado } from "@/hooks/useExtrasDelChat";
import type { UserProfile } from "../types";

export function resumenDeMensaje(m: { content: string | null; type: string; file_name: string | null }, t: (k: string) => string) {
  const texto = (m.content ?? "").replace(/\s+/g, " ").trim();
  if (texto) return texto;
  if (m.type === "image") return t("messenger.extras.foto");
  if (m.type === "video") return t("messenger.extras.video");
  if (m.file_name?.startsWith("voice-note")) return t("messenger.extras.notaDeVoz");
  return m.file_name ?? t("messenger.extras.archivo");
}

export default function BarraDeFijados({ fijados, profiles, puedeQuitar, onIr, onQuitar }: {
  fijados: MensajeFijado[];
  profiles: Record<string, UserProfile>;
  puedeQuitar: boolean;
  onIr: (messageId: string) => void;
  onQuitar: (messageId: string) => void;
}) {
  const { t } = useLanguage();
  const [i, setI] = useState(0);
  useEffect(() => { if (i >= fijados.length) setI(0); }, [fijados.length, i]);
  if (fijados.length === 0) return null;
  const actual = fijados[Math.min(i, fijados.length - 1)];
  const autor = profiles[actual.sender_id]?.full_name?.split(" ")[0];

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border/60 bg-background/40 px-3 py-1.5 dark:border-white/[0.06]">
      {fijados.length > 1 && (
        <div className="flex h-8 flex-col justify-center gap-0.5" aria-hidden>
          {fijados.map((f, n) => (
            <span key={f.message_id} className={cn("w-0.5 flex-1 rounded-full", n === i ? "bg-primary" : "bg-foreground/15")} />
          ))}
        </div>
      )}
      <button type="button"
        onClick={() => { onIr(actual.message_id); setI((v) => (v + 1) % fijados.length); }}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-foreground/[0.04]"
        title={t("messenger.extras.irAlFijado")}>
        <Pin className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold text-primary">
            {fijados.length > 1 ? t("messenger.extras.fijadoNdeM", { n: i + 1, m: fijados.length }) : t("messenger.extras.fijado")}
          </span>
          <span className="block truncate text-xs text-foreground/80">
            {autor ? <span className="text-muted-foreground">{autor}: </span> : null}
            {resumenDeMensaje(actual, t)}
          </span>
        </span>
      </button>
      {puedeQuitar && (
        <button type="button" onClick={() => onQuitar(actual.message_id)}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
          title={t("messenger.extras.desfijar")} aria-label={t("messenger.extras.desfijar")}>
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
