import { useMiniaturaLlamada } from "@/pages/messenger/videocall/BarraMiniaturaLlamada";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Video, Loader2, LinkIcon, WifiOff, DoorClosed, CalendarClock, UserX, PhoneOff } from "lucide-react";
import LiveKitCallView from "@/pages/messenger/videocall/LiveKitCallView";
import { LlamadaEnVentanaFlotante } from "@/components/LlamadaEnVentanaFlotante";
import BotonPantallaCompleta from "@/pages/messenger/videocall/BotonPantallaCompleta";
import { cerrarVentanaDeLlamada } from "@/lib/escritorio";
import { docPipSupported } from "@/pages/cowork/usePipWindow";
import { useMeetLink } from "@/hooks/useMeetLink";
import { useLanguage } from "@/hooks/useLanguage";
import { jsonSeguro, limpiarNombreDeInvitado } from "@/lib/invitadoDeAfuera";

// Ruta PÚBLICA (/unirse/<link>). El link directo de invitado (Alvaro,
// 17/11/2026): «el invitado sin cuenta abre un link, escribe su nombre y
// entra», sin clave y sin sala de espera, como Google Meet.
//
// Sirve igual para un Meet y para una llamada del Messenger: qué sala abre lo
// decide el servidor (edge meet-guest) a partir del link, nunca esta página.
// El invitado no recibe sesión de Supabase: solo un token de LiveKit de esa sala.
export default function MeetLinkPage() {
  const { t, language } = useLanguage();
  const { link: rawLink } = useParams<{ link: string }>();
  const link = (rawLink || "").trim();
  const { estado, error, nombreSala, agendadaPara, miNombre, llamada, revisar, entrar, getToken, salir, salidaForzada } = useMeetLink(link);
  const estadoMiniatura = useMiniaturaLlamada(estado === "adentro" && !!llamada);
  const navigate = useNavigate();
  // El invitado de afuera escribe su nombre UNA vez: la próxima ya sale escrito.
  const [nombre, setNombre] = useState(() => leerNombreGuardado());
  const [sali, setSali] = useState(false);
  // COMO ZOOM (30/11/2026): con cuenta de Maven de la agencia del link se entra
  // con la cuenta, sin escribir el nombre. Mientras se revisa, «revisando».
  // 02/12/2026 (Alvaro): alguien del EQUIPO con sesión entra SIEMPRE como él
  // (su identidad de Maven: el reloj y Argos lo ven), nunca como invitado. Si
  // revisar su cuenta falla por la red, se ofrece reintentar en vez de dejarlo
  // entrar como guest_.
  const [conCuenta, setConCuenta] = useState<"revisando" | "no" | "fallo">(formaDeLinkOk(link) ? "revisando" : "no");
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    if (!formaDeLinkOk(link)) return;
    let vivo = true;
    setConCuenta("revisando");
    void entrarConMiCuenta(link).then((res) => {
      if (!vivo) return;
      if (res === "fallo") setConCuenta("fallo");
      else if (res) navigate(res, { replace: true });
      else setConCuenta("no");
    });
    return () => { vivo = false; };
  }, [link, navigate, intento]);

  // La misma limpieza que hace el servidor (sin invisibles ni RTL, 02/12/2026).
  const nombreLimpio = limpiarNombreDeInvitado(nombre);
  const nombreOk = !!nombreLimpio;
  const cuando = agendadaPara
    ? new Intl.DateTimeFormat(language, { dateStyle: "full", timeStyle: "short" }).format(new Date(agendadaPara))
    : null;

  if (estado === "adentro" && llamada) {
    return (
      <div className="h-dvh w-full bg-background">
        <LlamadaEnVentanaFlotante activa>
          <LiveKitCallView
            estadoMiniatura={estadoMiniatura}
            autoPip={!docPipSupported()}
            roomName={llamada.room}
            displayName={miNombre || nombreLimpio || nombre.trim()}
            callDisplayName={nombreSala || t("meet.guest.meetingFallback")}
            isAdmin={false}
            getToken={getToken}
            initialMicOn={false}
            initialCamOn={false}
            // El link interno de la sala no le sirve a un invitado: no se ofrece.
            hideShareLink
            soyInvitado
            onSalidaForzada={salidaForzada}
            // Salir en la app cierra la ventana de la reunión (02/12/2026, como Zoom).
            onLeave={() => { setSali(true); void Promise.resolve(salir()).finally(cerrarVentanaDeLlamada); }}
            accionesBarra={<BotonPantallaCompleta estadoMiniatura={estadoMiniatura} />}
          />
        </LlamadaEnVentanaFlotante>
      </div>
    );
  }

  if (conCuenta === "fallo") {
    return (
      <Marco>
        <Icono><WifiOff className="h-7 w-7 text-muted-foreground" /></Icono>
        <p className="text-center font-semibold text-foreground">{t("meet.link.failed")}</p>
        <p className="text-center text-sm text-muted-foreground">{t("meet.link.failedHint")}</p>
        <Button variant="outline" className="mt-1 w-full rounded-full" onClick={() => setIntento((n) => n + 1)}>
          {t("meet.link.retry")}
        </Button>
      </Marco>
    );
  }

  if (estado === "revisando" || conCuenta === "revisando") {
    return <Marco><Loader2 className="h-6 w-6 animate-spin text-primary/60" /></Marco>;
  }

  // Lo sacó el anfitrión (02/12/2026): pantalla final, sin «Volver a entrar».
  if (estado === "sacado") {
    return (
      <Marco>
        <Icono><UserX className="h-7 w-7 text-destructive" /></Icono>
        <p className="text-center font-semibold text-foreground" data-testid="invitado-sacado">{t("meet.final.sacado")}</p>
        <p className="text-center text-sm text-muted-foreground">{t("meet.final.sacadoHint")}</p>
      </Marco>
    );
  }

  if (estado === "terminada") {
    return (
      <Marco>
        <Icono><PhoneOff className="h-7 w-7 text-muted-foreground" /></Icono>
        <p className="text-center font-semibold text-foreground" data-testid="reunion-terminada">{t("meet.final.terminada")}</p>
        <p className="text-center text-sm text-muted-foreground">{t("meet.final.terminadaHint")}</p>
      </Marco>
    );
  }

  if (estado === "invalido") {
    return (
      <Marco>
        <Icono><LinkIcon className="h-7 w-7 text-muted-foreground" /></Icono>
        <p className="text-center font-semibold text-foreground">{t("meet.link.invalid")}</p>
        <p className="text-center text-sm text-muted-foreground">{error || t("meet.link.invalidHint")}</p>
      </Marco>
    );
  }

  if (estado === "error") {
    return (
      <Marco>
        <Icono><WifiOff className="h-7 w-7 text-muted-foreground" /></Icono>
        <p className="text-center font-semibold text-foreground">{t("meet.link.failed")}</p>
        <p className="text-center text-sm text-muted-foreground">{t("meet.link.failedHint")}</p>
        <Button variant="outline" className="mt-1 w-full rounded-full" onClick={() => void revisar()}>
          {t("meet.link.retry")}
        </Button>
      </Marco>
    );
  }

  return (
    <Marco>
      <Icono>
        {sali ? <DoorClosed className="h-7 w-7 text-primary" /> : <Video className="h-7 w-7 text-primary" />}
      </Icono>
      <p className="text-center font-semibold text-foreground">
        {sali ? t("meet.link.left") : t("meet.link.joinTitle")}
      </p>
      {nombreSala && (
        <p className="text-center text-sm text-muted-foreground">{t("meet.link.joinTo", { name: nombreSala })}</p>
      )}
      {cuando && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <CalendarClock className="h-3.5 w-3.5" />
          {t("meet.link.scheduledFor", { when: cuando })}
        </p>
      )}
      <div className="mt-1 flex w-full flex-col gap-2">
        {!sali && (
          <Input
            value={nombre}
            onChange={(e) => setNombre(e.target.value.slice(0, 40))}
            onKeyDown={(e) => { if (e.key === "Enter" && nombreLimpio && estado === "listo") { guardarNombre(nombreLimpio); void entrar(nombreLimpio); } }}
            placeholder={t("meet.link.yourName")}
            aria-label={t("meet.link.yourName")}
            autoFocus
            className="rounded-full text-center"
          />
        )}
        <Button
          onClick={() => { setSali(false); const n = miNombre || nombreLimpio || ""; guardarNombre(n); void entrar(n); }}
          disabled={(!sali && !nombreOk) || estado === "entrando"}
          className="w-full gap-2 rounded-full"
        >
          {estado === "entrando" && <Loader2 className="h-4 w-4 animate-spin" />}
          {estado === "entrando" ? t("meet.link.joining") : sali ? t("meet.link.rejoin") : t("meet.link.join")}
        </Button>
        {!sali && <p className="text-center text-[11px] text-muted-foreground/70">{t("meet.link.nameHint")}</p>}
      </div>
      {error && <p className="text-center text-xs text-destructive">{error}</p>}
    </Marco>
  );
}

function Icono({ children }: { children: React.ReactNode }) {
  return <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">{children}</div>;
}

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="vidrio flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl px-6 py-8 md:px-10 md:py-10">
        {children}
      </div>
    </div>
  );
}

// ── Como Zoom (30/11/2026) ──────────────────────────────────────────────────

const CLAVE_NOMBRE = "maven.meet.miNombre";
function leerNombreGuardado(): string {
  try { return (localStorage.getItem(CLAVE_NOMBRE) ?? "").slice(0, 40); } catch { return ""; }
}
function guardarNombre(n: string) {
  try { if (n.trim().length >= 2) localStorage.setItem(CLAVE_NOMBRE, n.trim().slice(0, 40)); } catch { /* sin almacenamiento */ }
}
const formaDeLinkOk = (l: string) => /^[0-9a-f]{32}\.[A-Za-z0-9_-]{32}$/.test(l);

/** Si hay sesión de Maven y la persona es de la agencia del link: la ruta de la
 *  llamada con su cuenta (entra con SU identidad, con los mismos chequeos del
 *  link en el servidor). null = no tiene sesión o no es de esa empresa: entra
 *  como invitado. "fallo" = tiene sesión pero no se pudo revisar (red, 5xx):
 *  no se la manda a entrar como invitado (02/12/2026). */
export async function entrarConMiCuenta(link: string): Promise<string | null | "fallo"> {
  let conSesion = false;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return null;
    conSesion = true;
    const cabeceras = { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}` };
    const r = await fetch(`${SUPABASE_URL}/functions/v1/meet-guest`, { method: "POST", headers: cabeceras, body: JSON.stringify({ action: "memberLink", link }) });
    const j = await jsonSeguro(r) as { ok?: boolean; tipo?: string; code?: string; room?: string; roomName?: string };
    // 4xx: el link no sirve (vencido, terminó…): la página de invitado lo dice.
    if (r.status >= 500 || r.status === 429) return "fallo";
    if (!r.ok || !j.ok) return null;
    if (j.tipo === "llamada" && j.room) {
      const p = new URLSearchParams();
      if (j.roomName) p.set("name", j.roomName);
      return `/call/${encodeURIComponent(j.room)}?${p.toString()}`;
    }
    if (j.tipo === "meet" && j.code) {
      const m = await fetch(`${SUPABASE_URL}/functions/v1/meet-room`, { method: "POST", headers: cabeceras, body: JSON.stringify({ action: "joinByCode", code: j.code }) });
      const mj = await jsonSeguro(m) as { room?: { isHost?: boolean; name: string; livekit_room_name: string } };
      if (m.status >= 500) return "fallo";
      if (!m.ok || !mj.room) return null;
      const p = new URLSearchParams();
      if (mj.room.isHost) p.set("admin", "1");
      p.set("name", mj.room.name);
      return `/call/${encodeURIComponent(mj.room.livekit_room_name)}?${p.toString()}`;
    }
    return null;
  } catch {
    return conSesion ? "fallo" : null;
  }
}
