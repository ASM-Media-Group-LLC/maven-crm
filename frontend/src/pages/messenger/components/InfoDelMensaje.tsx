// «Info» de un mensaje propio, como WhatsApp (Alvaro, 01/12/2026; solo quien lo
// mandó): Leído por / Entregado a, cada uno con su hora. Se consulta al abrir.
import { useEffect, useState } from "react";
import { CheckCheck, Check, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { useLanguage } from "@/hooks/useLanguage";
import { infoDelMensaje, type ReciboConHora } from "@/hooks/useExtrasDelChat";
import type { UserProfile } from "../types";

function cuando(iso: string, language: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  const hora = d.toLocaleTimeString(language === "en" ? "en-US" : "es", { hour: "numeric", minute: "2-digit" });
  if (mismoDia) return hora;
  const fecha = d.toLocaleDateString(language === "en" ? "en-US" : "es", { day: "numeric", month: "short" });
  return `${fecha}, ${hora}`;
}

export default function InfoDelMensaje({ messageId, yo, participantes, profiles, onClose }: {
  messageId: string | null;
  yo?: string;
  participantes: string[];
  profiles: Record<string, UserProfile>;
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const [recibos, setRecibos] = useState<ReciboConHora[] | null>(null);
  useEffect(() => {
    if (!messageId) return;
    setRecibos(null);
    void infoDelMensaje(messageId).then(setRecibos);
  }, [messageId]);

  const otros = participantes.filter((id) => id !== yo);
  const de = (id: string) => recibos?.find((r) => r.user_id === id);
  const leidos = otros.filter((id) => de(id)?.read_at).sort((a, b) => (de(b)!.read_at! > de(a)!.read_at! ? 1 : -1));
  const entregados = otros.filter((id) => !de(id)?.read_at && de(id)?.delivered_at);
  const pendientes = otros.filter((id) => !de(id)?.read_at && !de(id)?.delivered_at);

  const Persona = ({ id, hora }: { id: string; hora?: string | null }) => (
    <div className="flex items-center gap-3 py-1.5">
      <UserAvatar name={profiles[id]?.full_name} src={profiles[id]?.avatar_url} seed={profiles[id]?.avatar_seed} size="sm" />
      <span className="min-w-0 flex-1 truncate text-sm">{profiles[id]?.full_name ?? "—"}</span>
      {hora && <span className="shrink-0 text-xs text-muted-foreground">{cuando(hora, language)}</span>}
    </div>
  );

  return (
    <Dialog open={!!messageId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm rounded-panel">
        <DialogHeader><DialogTitle>{t("messenger.extras.infoTitulo")}</DialogTitle></DialogHeader>
        {!recibos ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto">
            <section>
              <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <CheckCheck className="h-3.5 w-3.5 text-primary" /> {t("messenger.extras.leidoPor", { n: leidos.length })}
              </p>
              {leidos.length ? leidos.map((id) => <Persona key={id} id={id} hora={de(id)?.read_at} />)
                : <p className="py-1 text-xs text-muted-foreground">{t("messenger.extras.nadieTodavia")}</p>}
            </section>
            {(entregados.length > 0 || pendientes.length > 0) && (
              <section>
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <CheckCheck className="h-3.5 w-3.5" /> {t("messenger.extras.entregadoA", { n: entregados.length })}
                </p>
                {entregados.map((id) => <Persona key={id} id={id} hora={de(id)?.delivered_at} />)}
                {pendientes.length > 0 && (
                  <>
                    <p className="mb-1 mt-3 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <Check className="h-3.5 w-3.5" /> {t("messenger.extras.sinEntregar", { n: pendientes.length })}
                    </p>
                    {pendientes.map((id) => <Persona key={id} id={id} />)}
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
