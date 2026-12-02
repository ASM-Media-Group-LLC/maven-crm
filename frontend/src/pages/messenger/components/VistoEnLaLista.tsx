// El ✓ / ✓✓ / ✓✓ azul delante de la vista previa en la lista de chats, cuando
// el último mensaje es mío (como WhatsApp; Alvaro, 01/12/2026). El estado lo
// arma hooks/vistosDeLaLista con la misma regla que la burbuja.
import { Check, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";
import type { ConversationWithDetails } from "../types";

export default function VistoEnLaLista({ conversation, userId, className }: {
  conversation: Pick<ConversationWithDetails, "lastMessage" | "ultimoVisto">;
  userId?: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const ultimo = conversation.lastMessage;
  const visto = conversation.ultimoVisto;
  if (!ultimo || !userId || ultimo.sender_id !== userId || ultimo.is_deleted || ultimo.type === "system") return null;
  // Sin dato para ESTE mensaje (la consulta falló o aún no llega): nada, antes
  // que un ✓ que podría ser mentira.
  if (!visto || visto.messageId !== ultimo.id) return null;
  const etiqueta = visto.estado === "leido"
    ? t("messenger.receipt.listaLeido")
    : visto.estado === "entregado"
      ? t("messenger.receipt.listaEntregado")
      : t("messenger.receipt.enviado");
  const clase = cn("h-3.5 w-3.5 shrink-0", className);
  return (
    <span className="inline-flex shrink-0" role="img" aria-label={etiqueta} title={etiqueta} data-visto={visto.estado}>
      {visto.estado === "enviado"
        ? <Check className={cn(clase, "text-muted-foreground")} />
        : <CheckCheck className={cn(clase, visto.estado === "leido" ? "text-visto" : "text-muted-foreground")} strokeWidth={visto.estado === "leido" ? 2.5 : 2} />}
    </span>
  );
}
