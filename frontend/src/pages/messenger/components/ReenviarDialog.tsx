import { useMemo, useState } from "react";
import { Check, Forward, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/hooks/useAuth";
import { useChatShared } from "@/hooks/ChatProvider";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "../types";

// REENVIAR COMO WHATSAPP (Alvaro, 04/12/2026): se elige hasta 5 chats y a cada uno
// le llega una COPIA con la marca «Reenviado». La base decide si se puede mandar
// ahí (grupos de anuncios, archivos por Posición, bloqueos): si un chat no deja,
// se avisa cuál y los demás se mandan igual.

export const MAXIMO_REENVIOS = 5;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

/** Lo que se copia del mensaje original al reenviarlo. */
export function copiaParaReenviar(m: ChatMessage, conversationId: string, senderId: string) {
  return {
    conversation_id: conversationId,
    sender_id: senderId,
    content: m.content,
    type: m.type,
    file_url: m.file_url,
    file_name: m.file_name,
    content_rich: m.content_rich ?? null,
    contacto_id: m.contacto_id ?? null,
    reenviado: true,
  };
}

export default function ReenviarDialog({ mensaje, onClose }: { mensaje: ChatMessage | null; onClose: () => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { conversations } = useChatShared();
  const [busca, setBusca] = useState("");
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [mandando, setMandando] = useState(false);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return conversations
      .filter((c) => !q || c.displayName.toLowerCase().includes(q))
      .slice(0, 60);
  }, [conversations, busca]);

  const cerrar = () => { setBusca(""); setElegidos([]); onClose(); };
  const alternar = (id: string) => setElegidos((e) =>
    e.includes(id) ? e.filter((x) => x !== id) : e.length >= MAXIMO_REENVIOS ? e : [...e, id]);

  const reenviar = async () => {
    if (!mensaje || !user || elegidos.length === 0) return;
    setMandando(true);
    const fallidos: string[] = [];
    for (const conv of elegidos) {
      const { error } = await sinTipar.from("chat_messages").insert(copiaParaReenviar(mensaje, conv, user.id));
      if (error) fallidos.push(conversations.find((c) => c.id === conv)?.displayName ?? "—");
      else void supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conv).then(() => {}, () => {});
    }
    setMandando(false);
    if (fallidos.length) toast.error(t("messenger.reenviar.noEn", { chats: fallidos.join(", ") }));
    if (fallidos.length < elegidos.length) toast.success(t("messenger.reenviar.listo"));
    cerrar();
  };

  return (
    <Dialog open={!!mensaje} onOpenChange={(o) => { if (!o && !mandando) cerrar(); }}>
      <DialogContent className="flex max-h-[80dvh] max-w-md flex-col gap-3 p-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Forward className="h-4 w-4" /> {t("messenger.reenviar.titulo")}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("messenger.reenviar.buscar")} autoFocus
            className="h-10 w-full rounded-full bg-foreground/[0.06] pl-9 pr-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {lista.map((c) => {
            const si = elegidos.includes(c.id);
            return (
              <button key={c.id} type="button" onClick={() => alternar(c.id)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-foreground/[0.05]", si && "bg-primary/[0.08]")}>
                <UserAvatar name={c.displayName} src={c.type === "group" ? c.avatar_url : c.participants.find((p) => p.user_id !== user?.id)?.profile?.avatar_url} size="sm" className="h-9 w-9" />
                <span className="min-w-0 flex-1 truncate text-sm">{c.displayName}</span>
                <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border", si ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
                  {si && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">{t("messenger.reenviar.cuantos", { n: elegidos.length, max: MAXIMO_REENVIOS })}</span>
          <Button onClick={() => void reenviar()} disabled={mandando || elegidos.length === 0} className="rounded-full">
            {mandando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Forward className="h-4 w-4" />}
            {t("messenger.reenviar.boton")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
