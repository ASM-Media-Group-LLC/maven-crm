import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { avisarPersona } from "@/lib/avisoPersona";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { Loader2, Heart, Check, Mail, PenLine, MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { EN_IPHONE } from "@/lib/enIphone";
import { NAV_CATALOG } from "@/lib/navCatalog";
import {
  KARMA_ORDER, KarmaStarKey, KarmaProfile,
  isKarmaLegend, useKarmaProfile, useSendKarma,
} from "../useKarmaProfile";
import { useLanguage } from "@/hooks/useLanguage";
import type { Language, TranslationKey } from "@/lib/i18n";
import type { Traductor } from "../preview";

/** Nombre de la pantalla actual para el botón "volver" del chat. Sale del
    catálogo de navegación, así cualquier pantalla que muestre la ficha queda
    con su nombre real sin tocar nada acá. */
//
// Es solo el texto del botón (lo ve la misma persona al instante), no una clave:
// en inglés sale del i18nKey del catálogo; en español, el título de siempre. Sin
// pantalla conocida va vacío y MessengerPage pone "atrás" en el idioma de quien mira.
function nombreDeLaPantalla(ruta: string, t: Traductor, lang: Language): string {
  const item = NAV_CATALOG
    .filter((n) => ruta === n.url || ruta.startsWith(`${n.url}/`))
    .sort((a, b) => b.url.length - a.url.length)[0];
  if (!item) return "";
  return lang === "en" && item.i18nKey ? t(item.i18nKey) : item.title.split(" · ").pop()!;
}

const STAR_PATH = "M12 2.4l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.3 6.2 20.3l1.1-6.45L2.6 9.25l6.5-.95z";
const STAR_LABEL: Record<KarmaStarKey, TranslationKey> = {
  rendimiento: "messenger.karma.rendimiento", actividad: "messenger.karma.actividad", constancia: "messenger.karma.constancia",
  productividad: "messenger.karma.productividad", companerismo: "messenger.karma.companerismo",
};
const GOLD = "#e59321";

function Star({ filled, special, tip }: { filled: boolean; special?: boolean; tip?: string }) {
  return (
    <div className={cn("kp-star", filled && "filled", special && "special")} tabIndex={tip ? 0 : -1}>
      <svg className="kp-glyph kp-star-empty" viewBox="0 0 24 24" aria-hidden>
        <path d={STAR_PATH} fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      {filled && (
        <svg className="kp-glyph kp-star-fill" viewBox="0 0 24 24" aria-hidden>
          <path d={STAR_PATH} fill="url(#kpGold)" />
        </svg>
      )}
      {tip && <span className="kp-tip" dangerouslySetInnerHTML={{ __html: tip }} />}
    </div>
  );
}

/* Correo de la persona, debajo del rol: clic = copiar la dirección COMPLETA
   (el chip la trunca), y al lado el lápiz para escribirle desde el correo de
   Maven — solo si quien mira tiene casilla y el módulo Correo. */
function ContactoCorreo({ email, puedeEscribir, onEscribir, onMensaje }: { email: string; puedeEscribir: boolean; onEscribir: () => void; onMensaje?: () => void }) {
  const { t } = useLanguage();
  const [copiado, setCopiado] = useState(false);
  const reloj = useRef<number | null>(null);
  useEffect(() => () => { if (reloj.current) window.clearTimeout(reloj.current); }, []);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiado(true);
      if (reloj.current) window.clearTimeout(reloj.current);
      reloj.current = window.setTimeout(() => setCopiado(false), 1800);
      toast.success(t("messenger.karma.correoCopiado"), { description: email });
    } catch {
      // Sin permiso de portapapeles (o contexto no seguro): que al menos vea la dirección.
      toast.error(t("common.couldNotCopy"), { description: email });
    }
  };

  return (
    <div className="mt-2 flex items-center justify-center gap-1.5 px-1">
      {email && (
      <button
        type="button"
        onClick={copiar}
        title={t("messenger.karma.clicParaCopiar", { email })}
        aria-label={t("messenger.karma.copiarCorreo", { email })}
        className={cn(
          "min-w-0 inline-flex items-center gap-1.5 max-w-full text-[11.5px] font-medium",
          "bg-muted border border-border rounded-full pl-2.5 pr-3 py-1.5 cursor-copy transition-colors",
          copiado ? "text-success border-success/40" : "text-muted-foreground hover:text-foreground hover:border-foreground/25",
        )}
      >
        {copiado ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Mail className="h-3.5 w-3.5 shrink-0" />}
        <span className="truncate">{copiado ? t("messenger.karma.correoCopiado") : email}</span>
      </button>
      )}
      {puedeEscribir && (
        <button
          type="button"
          onClick={onEscribir}
          title={t("messenger.karma.escribirCorreo")}
          aria-label={t("messenger.karma.escribirCorreo")}
          className="shrink-0 h-[30px] w-[30px] inline-flex items-center justify-center rounded-full bg-muted border border-border text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors"
        >
          <PenLine className="h-3.5 w-3.5" />
        </button>
      )}
      {onMensaje && (
        <button
          type="button"
          onClick={onMensaje}
          title={t("messenger.karma.mandarMensaje")}
          aria-label={t("messenger.karma.mandarMensaje")}
          className="shrink-0 h-[30px] w-[30px] inline-flex items-center justify-center rounded-full bg-muted border border-border text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors"
        >
          <MessageCircle className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  const { language } = useLanguage();
  return (
    <div className="bg-muted/40 border border-border rounded-2xl p-3">
      <div className="text-[10.5px] text-muted-foreground font-semibold">{label}</div>
      <div className="font-mono font-bold text-[22px] leading-tight mt-1 tabular-nums">{value.toLocaleString(language === "en" ? "en-US" : "es")}</div>
      <div className="text-[10px] text-muted-foreground/70 mt-0.5">{sub}</div>
    </div>
  );
}

function CardBody({ data, onSend, sending, onEscribirCorreo, onMensaje }: { data: KarmaProfile; onSend: () => void; sending: boolean; onEscribirCorreo: (email: string) => void; onMensaje?: () => void }) {
  const { t } = useLanguage();
  const legend = isKarmaLegend(data);
  const admin = data.viewer_is_admin;
  // Las estrellas se rellenan EN ORDEN (izquierda→derecha): las ganadas primero,
  // las pendientes después. Así 1 estrella siempre aparece en la 1ª posición.
  // La especial (karma votado) va aparte, en su posición fija al final.
  const earnedKeys = KARMA_ORDER.filter((k) => data.stars[k]);
  const pendingKeys = KARMA_ORDER.filter((k) => !data.stars[k]);
  const packed = [...earnedKeys, ...pendingKeys];
  const earned = earnedKeys.map((k) => t(STAR_LABEL[k]));

  return (
    <div className={cn("kp-card", legend && "kp-legend", !legend && admin && "kp-admin")}>
      {/* gradientes dorados para el relleno de las estrellas */}
      <svg className="kp-defs" aria-hidden>
        <defs>
          <linearGradient id="kpGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffdd82" />
            <stop offset="1" stopColor="#e59321" />
          </linearGradient>
        </defs>
      </svg>

      {legend && (
        <div className="kp-ribbon">{t("messenger.karma.votadoPorEquipo", { pct: data.vote_pct })}</div>
      )}
      <div className="kp-banner" />

      <div className="px-5 pb-5">
        <div className="-mt-11 flex justify-center">
          <UserAvatar name={data.name} src={data.avatar_url} seed={data.avatar_seed} size="xl" ring />
        </div>

        <h2 className="kp-name text-center text-2xl font-bold mt-3 leading-tight tracking-tight">
          {data.name || t("messenger.usuario")}
        </h2>
        <div className="flex justify-center mt-2">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground/80 bg-muted border border-border px-3 py-1.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-primary" /> {data.role}
          </span>
        </div>

        {(data.email || onMensaje) && (
          <ContactoCorreo
            email={data.email ?? ""}
            puedeEscribir={!!data.email && data.viewer_can_mail && !data.is_self}
            onEscribir={() => onEscribirCorreo(data.email!)}
            onMensaje={onMensaje}
          />
        )}

        {/* Karma Points */}
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-muted-foreground">Karma Points</span>
            <span className="text-[11px] font-bold font-mono" style={{ color: GOLD }}>{data.stars_count} / 5</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            {packed.map((k, i) => {
              const filled = i < earnedKeys.length;
              return (
                <Star
                  key={k}
                  filled={filled}
                  tip={admin ? `<b>${t(STAR_LABEL[k])}</b>${filled ? t("messenger.karma.conseguida") : t("messenger.karma.bloqueada")} · ${data.admin?.criteria?.[k]?.rule ?? ""}` : undefined}
                />
              );
            })}
            {data.special && (
              <>
                <div className="kp-sep" />
                <Star special filled tip={admin ? `<b>${t("messenger.karma.karmaVotado")}</b>${t("messenger.karma.karmaVotadoTip")}` : undefined} />
              </>
            )}
          </div>
          <div className="text-center text-[11.5px] text-muted-foreground mt-3 min-h-[16px]">
            {admin
              ? (earned.length ? <b className="font-medium">{earned.join(" · ")}</b> : t("messenger.karma.sinEstrellas"))
              : (data.stars_count ? t("messenger.karma.estrellasDe5", { n: data.stars_count }) : t("messenger.karma.todaviaSinEstrellas"))}
          </div>
        </div>

        {/* Mandar karma — solo en fichas de otras personas */}
        {!data.is_self && (
          <div className="mt-5">
            <button
              type="button"
              onClick={onSend}
              disabled={data.viewer_has_sent || legend || sending}
              className={cn(
                "w-full flex items-center justify-center gap-2 font-bold text-sm py-3 rounded-2xl transition active:translate-y-px",
                legend ? "kp-btn-legend cursor-default"
                  : data.viewer_has_sent ? "kp-btn-sent cursor-default"
                    : "kp-btn-primary hover:brightness-110",
              )}
            >
              {legend ? <>{t("messenger.karma.yaEsLeyenda")}</>
                : data.viewer_has_sent ? <><Check className="h-4 w-4" /> {t("messenger.karma.leMandaste")}</>
                  : sending ? <Loader2 className="h-4 w-4 animate-spin" />
                    : <><Heart className="h-[17px] w-[17px] fill-current" /> {t("messenger.karma.mandarKarma")}</>}
            </button>
          </div>
        )}

        {/* Medidor "Karma del equipo" hacia el 70% — visible para TODOS (propia o ajena) */}
        {!legend && (
          <div className={data.is_self ? "mt-5" : "mt-3"}>
            <div className="flex justify-between text-[11px] text-muted-foreground mb-1.5 font-semibold">
              <span>{t("messenger.karma.karmaDelEquipo")}</span>
              <span className="font-mono" style={{ color: GOLD }}>{data.vote_pct}%</span>
            </div>
            <div className="kp-track"><div className="kp-fill" style={{ width: `${Math.min(100, data.vote_pct)}%` }} /><div className="kp-goal" /></div>
            <div className="text-[10.5px] text-muted-foreground/70 mt-1.5 text-center">{t("messenger.karma.al70")}</div>
          </div>
        )}

        {/* Vista admin: enviados / recibidos / Hubstaff */}
        {admin && data.admin && (
          <div className="mt-5 pt-4 border-t border-dashed border-border">
            <div className="flex items-center gap-2 text-xs font-bold mb-3" style={{ color: "#5b8cff" }}>
              {t("messenger.karma.vistaAdmin")}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Stat label={t("messenger.karma.enviados")} value={data.admin.msgs_sent_30d} sub={t("messenger.karma.ultimos30")} />
              <Stat label={t("messenger.karma.recibidos")} value={data.admin.msgs_recv_30d} sub={t("messenger.karma.ultimos30")} />
              {!EN_IPHONE && <div className="col-span-2 bg-muted/40 border border-border rounded-2xl p-3">
                <div className="text-[10.5px] text-muted-foreground font-semibold">{t("messenger.karma.productividadHubstaff")}</div>
                {data.admin.hub_activity_30d != null ? (
                  <>
                    <div className="flex items-center gap-3 mt-2">
                      <div className="kp-track flex-1"><div className="kp-fill" style={{ width: `${data.admin.hub_activity_30d}%`, background: "linear-gradient(90deg,#3ecf8e,#5b8cff)" }} /></div>
                      <span className="font-mono font-bold text-[15px]" style={{ color: "#3ecf8e" }}>{data.admin.hub_activity_30d}%</span>
                    </div>
                    <div className="text-[10px] text-muted-foreground/70 mt-1">
                      {data.admin.hub_hours_30d != null
                        ? t("messenger.karma.actividadPromedioHoras", { h: data.admin.hub_hours_30d })
                        : t("messenger.karma.actividadPromedio")}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-muted-foreground/70 mt-1.5">{t("messenger.karma.sinHubstaff")}</div>
                )}
              </div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProfileCard({ userId, onClose }: { userId: string | null; onClose: () => void }) {
  const open = !!userId;
  const location = useLocation();
  const { t, language } = useLanguage();
  const { data, isLoading } = useKarmaProfile(userId);
  const sendKarma = useSendKarma();
  const navigate = useNavigate();
  const invalid = !!data && (data as unknown as { error?: string }).error != null;

  const handleSend = () => {
    if (!userId || !data || data.viewer_has_sent || isKarmaLegend(data)) return;
    sendKarma.mutate(userId, {
      // El karma es de una persona a otra: el aviso lleva la cara de quien lo
      // recibió, que es lo que hace que se entienda sin leerlo.
      onSuccess: (nueva) => {
        const estrellas = nueva?.stars_count ?? data.stars_count;
        const quien = data.name ?? t("messenger.karma.estaPersona");
        avisarPersona({
          nombre: quien, foto: data.avatar_url, seed: data.avatar_seed,
          titulo: t("messenger.karma.leMandasteA", { name: quien }),
          detalle: estrellas ? t("messenger.karma.ahoraTiene", { n: estrellas }) : undefined,
          tono: "bien",
          id: `karma-${userId}`,
        });
      },
      onError: () => toast.error(t("messenger.karma.noSePudoMandar")),
    });
  };

  // Escribirle: se va al correo de Maven con el destinatario ya puesto.
  const escribirCorreo = (email: string) => {
    onClose();
    navigate(`/correo?to=${encodeURIComponent(email)}`);
  };

  // Mandarle un mensaje: abre (o crea) el DM en Messenger. Si la ficha se abrió
  // desde OTRA pantalla, viaja el "volver" para que el chat muestre el back a
  // la izquierda de la foto y se pueda regresar a donde estaba.
  const enMessenger = location.pathname.startsWith("/messenger");
  const mandarMensaje = !userId || data?.is_self ? undefined : () => {
    onClose();
    const p = new URLSearchParams({ dm: userId });
    if (!enMessenger) {
      p.set("back", location.pathname);
      p.set("backName", nombreDeLaPantalla(location.pathname, t, language));
    }
    navigate(`/messenger?${p.toString()}`);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-none bg-transparent border-0 ring-0 shadow-none p-0 rounded-[26px] w-full max-w-[360px] overflow-visible">
        <DialogTitle className="sr-only">{t("messenger.karma.fichaDe", { name: data?.name ?? t("messenger.usuario") })}</DialogTitle>
        {isLoading || !data ? (
          <div className="kp-card">
            <div className="kp-banner" />
            <div className="px-5 pb-8">
              <div className="-mt-11 flex justify-center"><div className="h-16 w-16 rounded-full bg-muted animate-pulse" /></div>
              <div className="h-6 w-40 bg-muted rounded mx-auto mt-4 animate-pulse" />
              <div className="h-5 w-24 bg-muted rounded-full mx-auto mt-3 animate-pulse" />
              <div className="flex justify-center gap-2 mt-6">
                {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-8 w-8 rounded bg-muted animate-pulse" />)}
              </div>
            </div>
          </div>
        ) : invalid ? (
          <div className="kp-card"><div className="kp-banner" /><div className="px-5 py-10 text-center text-sm text-muted-foreground">{t("messenger.karma.noSePudoCargar")}</div></div>
        ) : (
          <CardBody data={data} onSend={handleSend} sending={sendKarma.isPending} onEscribirCorreo={escribirCorreo} onMensaje={mandarMensaje} />
        )}
      </DialogContent>
    </Dialog>
  );
}
