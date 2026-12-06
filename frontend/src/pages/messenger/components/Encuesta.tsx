import { useState } from "react";
import { useCanalQueRevive } from "@/hooks/useCanalQueRevive";
import { BarChart3, Check, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { profileName } from "../utils";
import type { UserProfile } from "../types";

// ENCUESTAS COMO WHATSAPP (Alvaro, 04/12/2026). El mensaje (es_encuesta) lleva el
// texto «📊 pregunta» para la lista de chats y las notificaciones; la pregunta, las
// opciones y los votos viven en chat_encuestas / chat_votos. Votar otra opción en
// una encuesta de UNA respuesta cambia el voto (lo hace la base).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

export const OPCIONES_MAX = 12;

/** Las opciones que se guardan: sin vacías ni repetidas. */
export function opcionesLimpias(opciones: string[]): string[] {
  const vistas = new Set<string>();
  const out: string[] = [];
  for (const o of opciones) {
    const t = o.trim().slice(0, 100);
    if (!t || vistas.has(t.toLowerCase())) continue;
    vistas.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, OPCIONES_MAX);
}

export function CrearEncuestaDialog({ conversationId, abierto, onClose }: { conversationId: string; abierto: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [pregunta, setPregunta] = useState("");
  const [opciones, setOpciones] = useState(["", ""]);
  const [varias, setVarias] = useState(false);
  const [mandando, setMandando] = useState(false);
  const limpias = opcionesLimpias(opciones);
  const lista = pregunta.trim().length > 0 && limpias.length >= 2;

  const cerrar = () => { setPregunta(""); setOpciones(["", ""]); setVarias(false); onClose(); };

  const mandar = async () => {
    if (!user || !lista) return;
    setMandando(true);
    const p = pregunta.trim().slice(0, 300);
    const { data: msg, error } = await sinTipar.from("chat_messages").insert({
      conversation_id: conversationId, sender_id: user.id, type: "text", content: `📊 ${p}`, es_encuesta: true,
    }).select("id").single();
    if (error || !msg) { setMandando(false); toast.error(t("messenger.encuesta.fallo")); return; }
    const { error: e2 } = await sinTipar.from("chat_encuestas").insert({ message_id: msg.id, pregunta: p, opciones: limpias, varias });
    if (e2) {
      // Sin su encuesta, el mensaje no sirve: se borra para no dejar un «📊» suelto.
      await supabase.from("chat_messages").update({ is_deleted: true }).eq("id", msg.id);
      setMandando(false); toast.error(t("messenger.encuesta.fallo")); return;
    }
    void supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId).then(() => {}, () => {});
    setMandando(false);
    cerrar();
  };

  return (
    <Dialog open={abierto} onOpenChange={(o) => { if (!o && !mandando) cerrar(); }}>
      <DialogContent className="flex max-h-[85dvh] max-w-md flex-col gap-4 p-5">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><BarChart3 className="h-4 w-4" /> {t("messenger.encuesta.crear")}</DialogTitle></DialogHeader>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t("messenger.encuesta.pregunta")}
          <input value={pregunta} onChange={(e) => setPregunta(e.target.value)} maxLength={300} autoFocus placeholder={t("messenger.encuesta.preguntaEj")}
            className="h-10 rounded-lg bg-foreground/[0.06] px-3 text-sm font-normal focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
        </label>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto">
          <p className="text-sm font-medium">{t("messenger.encuesta.opciones")}</p>
          {opciones.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input value={o} maxLength={100} placeholder={t("messenger.encuesta.opcionN", { n: i + 1 })}
                onChange={(e) => setOpciones((l) => l.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-9 min-w-0 flex-1 rounded-lg bg-foreground/[0.06] px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" />
              {opciones.length > 2 && (
                <button type="button" onClick={() => setOpciones((l) => l.filter((_, j) => j !== i))} aria-label={t("messenger.encuesta.quitarOpcion")}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06]"><X className="h-4 w-4" /></button>
              )}
            </div>
          ))}
          {opciones.length < OPCIONES_MAX && (
            <button type="button" onClick={() => setOpciones((l) => [...l, ""])} className="flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-sm text-primary hover:bg-primary/[0.08]">
              <Plus className="h-4 w-4" /> {t("messenger.encuesta.agregarOpcion")}
            </button>
          )}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t("messenger.encuesta.varias")}
          <Switch checked={varias} onCheckedChange={setVarias} />
        </label>
        <Button onClick={() => void mandar()} disabled={!lista || mandando} className="rounded-full">
          {mandando && <Loader2 className="h-4 w-4 animate-spin" />} {t("messenger.encuesta.mandar")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

interface DatosEncuesta { pregunta: string; opciones: string[]; varias: boolean; votos: { user_id: string; opcion: number }[] }

/** La encuesta dentro de la burbuja: votar, cuántos van y quiénes (al pasar el mouse). */
export function EncuestaEnBurbuja({ messageId, esMio, profiles }: { messageId: string; esMio: boolean; profiles: Record<string, UserProfile> }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const clave = ["chat-encuesta", messageId];
  const q = useQuery({
    queryKey: clave,
    staleTime: 30_000,
    // El mensaje puede llegar por tiempo real un instante antes que su encuesta.
    retry: 3,
    retryDelay: 800,
    queryFn: async (): Promise<DatosEncuesta> => {
      const [e, v] = await Promise.all([
        sinTipar.from("chat_encuestas").select("pregunta, opciones, varias").eq("message_id", messageId).maybeSingle(),
        sinTipar.from("chat_votos").select("user_id, opcion").eq("message_id", messageId),
      ]);
      if (e.error || !e.data) throw new Error("sin encuesta");
      return { ...e.data, votos: v.data ?? [] };
    },
  });

  // Votos en vivo; el canal revive solo tras un corte de red.
  const recargar = () => { void qc.invalidateQueries({ queryKey: ["chat-encuesta", messageId] }); };
  useCanalQueRevive({
    topic: `encuesta-${messageId}`,
    armar: (canal) => canal.on("postgres_changes",
      { event: "*", schema: "public", table: "chat_votos", filter: `message_id=eq.${messageId}` }, recargar),
    alRevivir: recargar,
  });

  if (q.isLoading) return <div className="flex w-64 justify-center py-3"><Loader2 className="h-4 w-4 animate-spin opacity-60" /></div>;
  if (!q.data) return null;
  const { pregunta, opciones, varias, votos } = q.data;
  const personas = new Set(votos.map((v) => v.user_id)).size;
  const mios = new Set(votos.filter((v) => v.user_id === user?.id).map((v) => v.opcion));

  const votar = async (i: number) => {
    if (!user) return;
    const quitar = mios.has(i);
    const r = quitar
      ? await sinTipar.from("chat_votos").delete().eq("message_id", messageId).eq("user_id", user.id).eq("opcion", i)
      : await sinTipar.from("chat_votos").insert({ message_id: messageId, opcion: i });
    if (r.error) toast.error(t("messenger.encuesta.falloVoto"));
    void qc.invalidateQueries({ queryKey: clave });
  };

  return (
    <div className="flex w-72 max-w-full flex-col gap-2">
      <p className="text-[15px] font-semibold leading-snug">{pregunta}</p>
      <p className={cn("flex items-center gap-1 text-xs", esMio ? "text-primary-foreground/70" : "text-muted-foreground")}>
        <BarChart3 className="h-3.5 w-3.5" /> {t(varias ? "messenger.encuesta.eligeVarias" : "messenger.encuesta.eligeUna")}
      </p>
      {opciones.map((o, i) => {
        const quienes = votos.filter((v) => v.opcion === i).map((v) => v.user_id);
        const pct = personas ? Math.round((quienes.length / personas) * 100) : 0;
        const si = mios.has(i);
        return (
          <button key={i} type="button" onClick={(e) => { e.stopPropagation(); void votar(i); }}
            title={quienes.map((u) => profileName(profiles[u], t("messenger.usuario"))).join(", ") || undefined}
            className="flex flex-col gap-1 rounded-lg py-1 text-left">
            <span className="flex w-full items-center gap-2 text-sm">
              <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center border-2", varias ? "rounded-md" : "rounded-full",
                si ? (esMio ? "border-primary-foreground bg-primary-foreground text-primary" : "border-primary bg-primary text-primary-foreground")
                   : (esMio ? "border-primary-foreground/50" : "border-muted-foreground/50"))}>
                {si && <Check className="h-3 w-3" strokeWidth={3.5} />}
              </span>
              <span className="min-w-0 flex-1 break-words">{o}</span>
              <span className="text-xs tabular-nums opacity-75">{quienes.length}</span>
            </span>
            <span className={cn("ml-7 h-1.5 overflow-hidden rounded-full", esMio ? "bg-primary-foreground/15" : "bg-foreground/[0.08]")}>
              <span className={cn("block h-full rounded-full transition-all", esMio ? "bg-primary-foreground/70" : "bg-primary")} style={{ width: `${pct}%` }} />
            </span>
          </button>
        );
      })}
      <p className={cn("text-xs", esMio ? "text-primary-foreground/70" : "text-muted-foreground")}>
        {personas === 1 ? t("messenger.encuesta.unVoto") : t("messenger.encuesta.votos", { n: personas })}
      </p>
    </div>
  );
}
