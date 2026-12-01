// «Ver texto» debajo de una nota de voz (Alvaro, 01/12/2026: bajo pedido, como
// WhatsApp; no se transcribe nada que nadie pidió). La primera vez se convierte y
// se guarda; después sale al instante para todos los del chat.
import { useState } from "react";
import { Loader2, Type } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import { transcribirNotaDeVoz } from "@/hooks/useExtrasDelChat";

export default function TextoDeNotaDeVoz({ messageId, esMio }: { messageId: string; esMio: boolean }) {
  const { t } = useLanguage();
  const [estado, setEstado] = useState<"nada" | "cargando" | "listo" | "error">("nada");
  const [texto, setTexto] = useState("");
  const [dudosa, setDudosa] = useState(false);
  const [abierto, setAbierto] = useState(true);

  const pedir = async () => {
    if (estado === "listo") { setAbierto((v) => !v); return; }
    setEstado("cargando");
    const r = await transcribirNotaDeVoz(messageId);
    if (!r) { setEstado("error"); return; }
    setTexto(r.texto); setDudosa(r.dudosa); setEstado("listo"); setAbierto(true);
  };

  const tenue = esMio ? "text-primary-foreground/70 hover:text-primary-foreground" : "text-muted-foreground hover:text-foreground";
  return (
    <div className="mt-1">
      <button type="button" onClick={() => void pedir()} disabled={estado === "cargando"}
        className={cn("inline-flex items-center gap-1 text-[11px] font-medium transition-colors", tenue)}>
        {estado === "cargando" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Type className="h-3 w-3" />}
        {estado === "cargando" ? t("messenger.extras.convirtiendo")
          : estado === "listo" ? (abierto ? t("messenger.extras.ocultarTexto") : t("messenger.extras.verTexto"))
          : estado === "error" ? t("messenger.extras.textoError")
          : t("messenger.extras.verTexto")}
      </button>
      {estado === "listo" && abierto && (
        <p className={cn("mt-1 max-w-[18rem] whitespace-pre-wrap break-words text-[13px] leading-snug", esMio ? "text-primary-foreground/90" : "text-foreground/90")}>
          {texto}
          {dudosa && <span className={cn("ml-1 text-[11px] italic", esMio ? "text-primary-foreground/60" : "text-muted-foreground")}>{t("messenger.extras.textoDudoso")}</span>}
        </p>
      )}
    </div>
  );
}
