import type { ReactNode } from "react";
import { useState } from "react";
import { copiarConAviso } from "@/lib/copiarConAviso";
import { mensajeDeLlamar } from "@/lib/permisoDeLlamar";
import { copiarTexto } from "@/lib/copiarTexto";
import { CalendarCheck, CalendarPlus, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getPublicBaseUrl } from "@/lib/getPublicUrl";
import { invocarMeetRoom } from "@/lib/meetLinkInvitado";
import { useLanguage } from "@/hooks/useLanguage";
import { useFormato } from "@/hooks/useFormato";
import { arreglarAmPm, usaReloj24 } from "@/lib/formatoHora";
import { BOTON_SECUNDARIO } from "./PiezasMeet";

// «Agendar un Meet para una hora con invitación por correo con el link»
// (Alvaro, 17/11/2026). La edge meet-room (acción schedule) crea la reunión,
// el link directo de invitado y manda el correo armado del lado del servidor.
// Si el correo no está configurado, la reunión igual queda y el link se copia.
// `disparador`: dibujar otro botón para abrirla (los botones grandes de Meet, 03/12/2026).
export default function AgendarMeet({ onAgendada, claseBoton, disparador }: { onAgendada?: () => void; claseBoton?: string; disparador?: (abrir: () => void) => ReactNode }) {
  const { t } = useLanguage();
  const formato = useFormato();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [cuando, setCuando] = useState("");
  const [correos, setCorreos] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<string | null>(null);
  // Si el enlace ya quedó copiado solo, se dice en la tarjeta (antes se copiaba
  // en silencio y nadie sabía si tenía que copiarlo o no).
  const [copiadoSolo, setCopiadoSolo] = useState(false);
  const [paraCuando, setParaCuando] = useState<string | null>(null);

  const cerrar = (v: boolean) => {
    setAbierto(v);
    if (!v) { setListo(null); setNombre(""); setCuando(""); setCorreos(""); setCopiadoSolo(false); setParaCuando(null); }
  };

  const agendar = async () => {
    const fecha = cuando ? new Date(cuando) : null;
    if (!fecha || isNaN(fecha.getTime())) { toast.error(t("meet.schedule.badDate")); return; }
    setEnviando(true);
    try {
      const r = await invocarMeetRoom("schedule", {
        name: nombre.trim(),
        startsAt: fecha.toISOString(),
        emails: correos,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const url = `${getPublicBaseUrl()}/unirse/${r.link}`;
      setListo(url);
      // La hora a la vista, en palabras y con el reloj de la empresa (AM/PM o militar).
      setParaCuando(arreglarAmPm(fecha.toLocaleString(formato.intl("es-CO"), {
        weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: !usaReloj24(),
      })));
      // Se intenta copiar de una vez; la tarjeta dice si se copió o no.
      setCopiadoSolo(await copiarTexto(url));
      const c = r.correo ?? {};
      if (c.pedidos && !c.configurado) toast.warning(t("meet.schedule.noMail"));
      else if (c.enviados) toast.success(t("meet.schedule.sent", { n: c.enviados }));
      else toast.success(t("meet.schedule.done"));
      if (c.fallidos?.length) toast.error(t("meet.schedule.someFailed", { list: c.fallidos.join(", ") }));
      onAgendada?.();
    } catch (e) {
      toast.error(mensajeDeLlamar(e, t("meet.schedule.error")));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      {disparador ? disparador(() => setAbierto(true)) : (
        <Button variant={claseBoton ? "ghost" : "outline"} className={claseBoton ?? `${BOTON_SECUNDARIO} bg-card/40`} onClick={() => setAbierto(true)}>
          <CalendarPlus className="h-4 w-4" />
          {t("meet.schedule.button")}
        </Button>
      )}
      <Dialog open={abierto} onOpenChange={cerrar}>
        <DialogContent className="sm:max-w-md max-sm:w-[calc(100%-1rem)] max-sm:max-h-[90dvh] max-sm:p-4 max-sm:[&>*]:min-w-0 max-md:[&_input]:text-base max-md:[&_input]:min-w-0 max-md:[&_input]:min-h-11 max-md:[&_textarea]:text-base max-md:[&_button]:min-h-11">
          <DialogHeader><DialogTitle>{t("meet.schedule.title")}</DialogTitle></DialogHeader>
          {listo ? (
            <div className="space-y-3 py-1">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06]">
                  <CalendarCheck className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-[15px] font-semibold text-foreground">{t("meet.schedule.done")}</p>
                  {paraCuando && <p className="text-xs text-muted-foreground">{t("meet.schedule.forWhen", { when: paraCuando })}</p>}
                </div>
              </div>
              {/* El enlace entero (envuelve), no cortado con «…». */}
              <div className="break-all rounded-panel border border-border/60 bg-background/60 px-3 py-2 font-mono text-[11px] text-foreground">{listo}</div>
              <p className="text-xs text-muted-foreground">{copiadoSolo ? t("meet.schedule.copiedAuto") : t("meet.schedule.copyHint")}</p>
              <Button
                className="w-full gap-2 rounded-full"
                onClick={() => void copiarConAviso(listo, t("meet.invite.copied"))}
              >
                <Copy className="h-4 w-4" /> {t("meet.invite.copy")}
              </Button>
            </div>
          ) : (
            <div className="space-y-3 py-1">
              <div className="space-y-1.5">
                <Label htmlFor="agendar-nombre">{t("meet.schedule.name")}</Label>
                <Input id="agendar-nombre" value={nombre} onChange={(e) => setNombre(e.target.value.slice(0, 80))} placeholder={t("meet.namePlaceholder")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agendar-cuando">{t("meet.schedule.when")}</Label>
                <Input id="agendar-cuando" type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="agendar-correos">{t("meet.schedule.emails")}</Label>
                <Textarea id="agendar-correos" rows={3} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" value={correos} onChange={(e) => setCorreos(e.target.value)} placeholder={t("meet.schedule.emailsPlaceholder")} />
                <p className="text-[11px] text-muted-foreground">{t("meet.schedule.emailsHint")}</p>
              </div>
            </div>
          )}
          {!listo && (
            <DialogFooter>
              <Button variant="ghost" className="rounded-full" onClick={() => cerrar(false)}>{t("common.cancel")}</Button>
              <Button onClick={() => void agendar()} disabled={enviando || !cuando} className="gap-2 rounded-full">
                {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
                {t("meet.schedule.submit")}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
