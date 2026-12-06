import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, MessageCircle, Search, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { profileName } from "../utils";
import type { UserProfile } from "../types";

// COMPARTIR CONTACTO COMO WHATSAPP (Alvaro, 04/12/2026): la tarjeta de alguien de
// la empresa; tocar «Enviar mensaje» abre (o crea) su chat. La base no deja
// compartir a alguien de otra empresa (chat_contacto_de_mi_empresa).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

export function CompartirContactoDialog({ conversationId, abierto, onClose, profiles }: {
  conversationId: string; abierto: boolean; onClose: () => void; profiles: Record<string, UserProfile>;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [busca, setBusca] = useState("");
  const [mandando, setMandando] = useState<string | null>(null);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return Object.values(profiles)
      .filter((p) => p.id !== user?.id && !(p as { deleted_at?: string | null }).deleted_at)
      .map((p) => ({ id: p.id, nombre: profileName(p), avatar: p.avatar_url }))
      .filter((p) => !q || p.nombre.toLowerCase().includes(q))
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
      .slice(0, 80);
  }, [profiles, busca, user?.id]);

  const cerrar = () => { setBusca(""); onClose(); };
  const mandar = async (id: string, nombre: string) => {
    if (!user) return;
    setMandando(id);
    const { error } = await sinTipar.from("chat_messages").insert({
      conversation_id: conversationId, sender_id: user.id, type: "text", content: `👤 ${nombre}`, contacto_id: id,
    });
    setMandando(null);
    if (error) { toast.error(t("messenger.contacto.fallo")); return; }
    void supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId).then(() => {}, () => {});
    cerrar();
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => { if (!o && !mandando) cerrar(); }}>
      <DialogContent className="flex max-h-[80dvh] max-w-md flex-col gap-3 p-4">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><UserRound className="h-4 w-4" /> {t("messenger.contacto.titulo")}</DialogTitle></DialogHeader>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t("messenger.contacto.buscar")} autoFocus
            className="h-10 w-full rounded-full bg-foreground/[0.06] pl-9 pr-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {lista.map((p) => (
            <button key={p.id} type="button" disabled={!!mandando} onClick={() => void mandar(p.id, p.nombre)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-foreground/[0.05] disabled:opacity-60">
              <UserAvatar name={p.nombre} src={p.avatar} size="sm" className="h-9 w-9" />
              <span className="min-w-0 flex-1 truncate text-sm">{p.nombre}</span>
              {mandando === p.id && <Loader2 className="h-4 w-4 animate-spin" />}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** La tarjeta dentro de la burbuja. */
export function TarjetaDeContacto({ userId, esMio, profiles }: { userId: string; esMio: boolean; profiles: Record<string, UserProfile> }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const p = profiles[userId];
  const nombre = profileName(p, t("messenger.usuario"));
  return (
    <div className="flex w-64 max-w-full flex-col">
      <div className="flex items-center gap-3 py-1">
        <UserAvatar name={nombre} src={p?.avatar_url} size="sm" className="h-11 w-11" />
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{nombre}</span>
      </div>
      {userId !== user?.id && (
        <button type="button" onClick={(e) => { e.stopPropagation(); navigate(`/messenger?dm=${encodeURIComponent(userId)}`); }}
          className={cn("mt-2 flex items-center justify-center gap-2 border-t pt-2 text-sm font-medium",
            esMio ? "border-primary-foreground/15 text-primary-foreground" : "border-border/60 text-primary")}>
          <MessageCircle className="h-4 w-4" /> {t("messenger.contacto.enviarMensaje")}
        </button>
      )}
    </div>
  );
}
