// «Info» de un mensaje propio, como WhatsApp (Alvaro, 01/12/2026; solo quien lo
// mandó): Leído (✓✓ azul) / Entregado (✓✓ gris) / Sin entregar (✓), cada uno
// con su hora. Se consulta al abrir. Se abre desde el menú del mensaje («Info»)
// o tocando los ✓ de la burbuja propia, en la pantalla grande, el teléfono y la
// ventanita flotante.
//
// ⚠️ Grupos con «ver miembros solo admins»: acá se listaría a TODOS los
// miembros (incluidos los que no lo recibieron), que es justo lo que ese candado
// esconde. Para quien no puede ver la lista van solo las cuentas, sin nombres
// (ver puedeVerLaListaDeMiembros).
import { useEffect, useState, type ReactNode } from "react";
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

export default function InfoDelMensaje({ messageId, yo, participantes, profiles, onClose, aCiegas = false }: {
  messageId: string | null;
  yo?: string;
  /** Sin permiso para ver la lista de miembros: solo cuentas, sin nombres. */
  aCiegas?: boolean;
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

  const Seccion = ({ icono, titulo, vacio, children }: { icono: ReactNode; titulo: string; vacio?: string; children: ReactNode }) => {
    const hay = Array.isArray(children) ? children.length > 0 : !!children;
    return (
      <section>
        <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">{icono} {titulo}</p>
        {hay ? children : vacio && !aCiegas ? <p className="py-1 text-xs text-muted-foreground">{vacio}</p> : null}
      </section>
    );
  };

  return (
    <Dialog open={!!messageId} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm rounded-panel">
        <DialogHeader><DialogTitle>{t("messenger.extras.infoTitulo")}</DialogTitle></DialogHeader>
        {!recibos ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto">
            <Seccion
              icono={<CheckCheck className="h-3.5 w-3.5 text-visto" strokeWidth={2.75} data-visto="leido" />}
              titulo={t("messenger.extras.leidoPor", { n: leidos.length })}
              vacio={t("messenger.extras.nadieTodavia")}
            >
              {!aCiegas && leidos.map((id) => <Persona key={id} id={id} hora={de(id)?.read_at} />)}
            </Seccion>
            {entregados.length > 0 && (
              <Seccion
                icono={<CheckCheck className="h-3.5 w-3.5" data-visto="entregado" />}
                titulo={t("messenger.extras.entregadoA", { n: entregados.length })}
              >
                {!aCiegas && entregados.map((id) => <Persona key={id} id={id} hora={de(id)?.delivered_at} />)}
              </Seccion>
            )}
            {pendientes.length > 0 && (
              <Seccion
                icono={<Check className="h-3.5 w-3.5" data-visto="enviado" />}
                titulo={t("messenger.extras.sinEntregar", { n: pendientes.length })}
              >
                {!aCiegas && pendientes.map((id) => <Persona key={id} id={id} />)}
              </Seccion>
            )}
            {aCiegas && <p className="text-xs text-muted-foreground">{t("messenger.extras.infoSoloCuentas")}</p>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
