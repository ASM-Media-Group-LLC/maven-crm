import { useMiniaturaLlamada } from "@/pages/messenger/videocall/BarraMiniaturaLlamada";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Video, Loader2, DoorClosed, Clock, UserX } from "lucide-react";
import LiveKitCallView from "@/pages/messenger/videocall/LiveKitCallView";
import { LlamadaEnVentanaFlotante } from "@/components/LlamadaEnVentanaFlotante";
import BotonPantallaCompleta from "@/pages/messenger/videocall/BotonPantallaCompleta";
import { cerrarVentanaDeLlamada } from "@/lib/escritorio";
import { docPipSupported } from "@/pages/cowork/usePipWindow";
import { useMeetGuest } from "@/hooks/useMeetGuest";
import { normalizeRoomCode } from "@/lib/coworkRoomCode";
import { useLanguage } from "@/hooks/useLanguage";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/conexionSupabase";
import { jsonSeguro, limpiarNombreDeInvitado } from "@/lib/invitadoDeAfuera";

// Ruta PÚBLICA (/entrar/:code). Es el ÚNICO link que hace falta compartir de una
// reunión, porque atiende los dos casos como el modo "Trusted" de Google Meet:
//
//   · quien tiene cuenta en Maven (la "organización") no golpea: entra directo;
//   · quien no la tiene pone su nombre, pide entrada y espera que alguien de
//     adentro lo admita.
//
// El token de LiveKit del invitado lo emite la edge `meet-guest` recién cuando
// alguien lo admitió — nunca antes.
//
// 02/12/2026 (Alvaro): lo que se COMPARTE ahora es el link directo /unirse.
// Esta página queda para los links /entrar que ya se mandaron.
export default function MeetGuestPage() {
  const { t } = useLanguage();
  const { code: rawCode } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const code = normalizeRoomCode(rawCode || "");
  const { status, error, roomName, guestName, call, knock, getToken, leave, telemetria, salidaForzada } = useMeetGuest(code);
  const [name, setName] = useState("");
  // La misma limpieza que el servidor (sin invisibles ni RTL, 02/12/2026).
  const nombreLimpio = limpiarNombreDeInvitado(name);
  const [checkingSession, setCheckingSession] = useState(true);
  // El invitado colgó. Antes esto era `window.location.reload()`: la página se
  // recargaba, el invitado seguía admitido y volvía DERECHO a la llamada, así
  // que colgar se sentía como un refresco que no hacía nada (Jhon, 09/09).
  // Y salir TERMINA la admisión: volver a entrar es pedir permiso de nuevo.
  const [sali, setSali] = useState(false);
  const estadoMiniatura = useMiniaturaLlamada(status === "admitted" && !!call && !sali);

  useEffect(() => {
    if (code.length !== 6) {
      setCheckingSession(false);
      return;
    }
    let alive = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        if (alive) setCheckingSession(false);
        return;
      }
      try {
        const res = await fetch(
          `${SUPABASE_URL}/functions/v1/meet-room`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: SUPABASE_PUBLISHABLE_KEY,
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ action: "joinByCode", code }),
          }
        );
        const json = await jsonSeguro(res) as { room?: { isHost?: boolean; name: string; livekit_room_name: string } };
        if (!alive) return;
        if (res.ok && json.room) {
          const params = new URLSearchParams();
          if (json.room.isHost) params.set("admin", "1");
          params.set("name", json.room.name);
          navigate(
            `/call/${encodeURIComponent(json.room.livekit_room_name)}?${params.toString()}`,
            { replace: true }
          );
          return;
        }
      } catch {
        /* si falla, cae al formulario de invitado */
      }
      if (alive) setCheckingSession(false);
    })();
    return () => { alive = false; };
  }, [code, navigate]);

  if (checkingSession) {
    return (
      <Shell>
        <Loader2 className="h-6 w-6 animate-spin text-primary/60" />
      </Shell>
    );
  }

  if (code.length !== 6) {
    return (
      <Shell>
        <p className="text-foreground font-semibold text-center">{t("meet.guest.invalidLink")}</p>
        <p className="text-sm text-muted-foreground text-center">
          {t("meet.guest.invalidLinkHint")}
        </p>
      </Shell>
    );
  }

  // Admitido: la llamada es la misma vista que usa todo Maven, con el token que
  // emitió la edge tras la admisión (sin permisos de moderación).
  if (status === "admitted" && call && !sali) {
    return (
      <div className="h-dvh w-full bg-background">
        {/* Igual que en la videollamada: esta pestaña es solo la reunión, así
            que si el invitado se va a otro programa la pierde de vista. */}
        <LlamadaEnVentanaFlotante activa>
          <LiveKitCallView
            estadoMiniatura={estadoMiniatura}
            autoPip={!docPipSupported()}
            roomName={call.room}
            // Con este nombre lo ven los de adentro: no depende del idioma del invitado.
            displayName={guestName || "Invitado"}
            callDisplayName={roomName || t("meet.guest.meetingFallback")}
            isAdmin={false}
            getToken={getToken}
            initialMicOn={false}
            initialCamOn={false}
            // Sus cortes se miden por meet-guest, y si la conexión falla solo
            // ve «Reintentar»: «Volver» le gastaba la admisión.
            telemetria={telemetria}
            sinVolverEnError
            // 02/12/2026: sin «Copiar enlace» ni menús de moderación, y si lo
            // sacan o termina la reunión, su pantalla final.
            hideShareLink
            soyInvitado
            onSalidaForzada={salidaForzada}
            // Salir en la app cierra la ventana de la reunión (02/12/2026, como Zoom).
            onLeave={() => { setSali(true); void Promise.resolve(leave()).finally(cerrarVentanaDeLlamada); }}
            accionesBarra={<BotonPantallaCompleta estadoMiniatura={estadoMiniatura} />}
          />
        </LlamadaEnVentanaFlotante>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <Shell>
        <div className="flex items-center justify-center h-14 w-14 rounded-full bg-destructive/10">
          <DoorClosed className="h-7 w-7 text-destructive" />
        </div>
        <p className="text-foreground font-semibold text-center">{t("meet.guest.denied")}</p>
        <p className="text-sm text-muted-foreground text-center">
          {t("meet.guest.deniedHint")}
        </p>
      </Shell>
    );
  }

  // Lo sacó el anfitrión (02/12/2026): sin «Pedir entrada de nuevo».
  if (status === "removed") {
    return (
      <Shell>
        <div className="flex items-center justify-center h-14 w-14 rounded-full bg-destructive/10">
          <UserX className="h-7 w-7 text-destructive" />
        </div>
        <p className="text-foreground font-semibold text-center" data-testid="invitado-sacado">{t("meet.final.sacado")}</p>
        <p className="text-sm text-muted-foreground text-center">{t("meet.final.sacadoHint")}</p>
      </Shell>
    );
  }

  if (status === "ended") {
    return (
      <Shell>
        <p className="text-foreground font-semibold text-center">{t("meet.guest.ended")}</p>
        <p className="text-sm text-muted-foreground text-center">
          {t("meet.guest.endedHint")}
        </p>
      </Shell>
    );
  }

  if (sali) {
    return (
      <Shell>
        <div className="flex items-center justify-center h-14 w-14 rounded-full bg-muted">
          <DoorClosed className="h-7 w-7 text-muted-foreground" />
        </div>
        <p className="text-foreground font-semibold text-center">{t("meet.guest.left")}</p>
        <p className="text-sm text-muted-foreground text-center">
          {t("meet.guest.leftHint")}
        </p>
        {/* Vuelve al formulario, NO a la llamada: la admisión se terminó al
            salir y alguien de adentro tiene que aprobarlo de nuevo. */}
        <Button variant="outline" className="mt-1 w-full" onClick={() => setSali(false)}>
          {t("meet.guest.askAgain")}
        </Button>
      </Shell>
    );
  }

  if (status === "pending" || status === "knocking") {
    return (
      <Shell>
        <div className="flex items-center justify-center h-14 w-14 rounded-full bg-primary/10">
          <Clock className="h-7 w-7 text-primary" />
        </div>
        <p className="text-foreground font-semibold text-center">{t("meet.guest.waiting")}</p>
        <p className="text-sm text-muted-foreground text-center">
          {roomName ? t("meet.guest.askedToJoinRoom", { name: roomName }) : t("meet.guest.askedToJoin")}{" "}
          {t("meet.guest.waitingHint")}
        </p>
        <Loader2 className="h-5 w-5 animate-spin text-primary/60 mt-1" />
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="flex items-center justify-center h-14 w-14 rounded-full bg-primary/10">
        <Video className="h-7 w-7 text-primary" />
      </div>
      <p className="text-foreground font-semibold text-center">{t("meet.guest.askTitle")}</p>
      <p className="text-xs text-muted-foreground text-center">
        {t("common.code")} <span className="font-mono tracking-[0.2em]">{code}</span>
      </p>
      <div className="w-full flex flex-col gap-2 mt-1">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 40))}
          onKeyDown={(e) => { if (e.key === "Enter" && nombreLimpio) void knock(nombreLimpio); }}
          placeholder={t("meet.guest.yourName")}
          className="rounded-full text-center"
        />
        <Button
          onClick={() => { if (nombreLimpio) void knock(nombreLimpio); }}
          disabled={!nombreLimpio}
          className="w-full rounded-full"
        >
          {t("meet.guest.ask")}
        </Button>
        <p className="text-[11px] text-muted-foreground/70 text-center">
          {t("meet.guest.nameHint")}
        </p>
        {/* Quien SÍ tiene cuenta no debería golpear como invitado: entra
            directo. El returnTo lo devuelve a ESTA página tras loguearse —
            y la verificación de sesión de arriba lo mete a la reunión sin
            más pasos (antes el login lo dejaba tirado en el dashboard). */}
        <Button
          variant="ghost"
          className="w-full rounded-full text-muted-foreground"
          onClick={() => navigate(`/login?returnTo=${encodeURIComponent(`/entrar/${code}`)}`)}
        >
          {t("meet.guest.haveAccount")}

        </Button>
      </div>
      {error && <p className="text-xs text-destructive text-center">{error}</p>}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-center min-h-dvh p-4 bg-background">
      <div className="flex flex-col items-center gap-3 bg-card border border-border/50 rounded-3xl px-6 md:px-10 py-8 md:py-10 max-w-sm w-full shadow-sm">
        {children}
      </div>
    </div>
  );
}
