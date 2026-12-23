import { useState } from "react";
import { copiarConAviso } from "@/lib/copiarConAviso";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { copiarTexto } from "@/lib/copiarTexto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Video, Plus, KeyRound, Loader2, Copy, Link2, PhoneOff, Pencil, MoreHorizontal, CalendarPlus, DoorOpen } from "lucide-react";
import { Page } from "@/components/ui/page";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useFormato } from "@/hooks/useFormato";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useMeetRooms, MeetRoom } from "@/hooks/useMeetRooms";
import { usePermissions } from "@/hooks/usePermissions";
import { isCompleteRoomCode } from "@/lib/coworkRoomCode";
import { parseJoinInput } from "@/lib/meetJoinInput";
import { useLanguage } from "@/hooks/useLanguage";
import { FUNCION_CREAR_MEET, mensajeDeLlamar } from "@/lib/permisoDeLlamar";
import { usePuedoInvitarExternos } from "@/hooks/usePuedoInvitarExternos";
import { linkParaCompartir } from "@/lib/meetLinkInvitado";
import AgendarMeet from "./AgendarMeet";
import { abrirLlamada } from "@/lib/abrirLlamada";
import { PageHeader } from "@/components/ui/page-header";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { FalloArgos } from "@/components/hr/PiezasArgos";


// La llamada vive en /call/:roomName (VideoCallPage + livekit-token), igual que
// cualquier otra videollamada de Maven. Se abre en pestaña aparte para que quien
// está en la reunión pueda seguir usando el CRM sin cortar el audio.
function openCall(room: MeetRoom) {
  const params = new URLSearchParams();
  if (room.isHost) params.set("admin", "1");
  params.set("name", room.name);
  const url = `/call/${encodeURIComponent(room.livekit_room_name)}?${params.toString()}`;
  const target = `call-${room.livekit_room_name}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  abrirLlamada(url, target);
}

export default function MeetPage() {
  const {
    myRooms, historial = [], loading, error,
    createRoom, joinByCode, resolveByLivekitRoom, renameRoom, endRoom, refresh, miSala,
  } = useMeetRooms();
  const { t } = useLanguage();
  const formato = useFormato();
  const [renameTarget, setRenameTarget] = useState<MeetRoom | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const { canFunction } = usePermissions();
  const [creating, setCreating] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [unirseAbierto, setUnirseAbierto] = useState(false);
  const [abriendoSala, setAbriendoSala] = useState(false);

  // Crear una reunión (y agendarla): LLAMAR ES UN ACCESO (Alvaro, 02/12/2026).
  // Solo con N:meet.crear en la Posición (o el interruptor de la persona);
  // cerrado por defecto. La edge meet-room lo vuelve a revisar.
  const canCreate = canFunction(FUNCION_CREAR_MEET, false);

  // UN SOLO LINK (Alvaro, 02/12/2026): todos comparten el link DIRECTO de
  // invitado (/unirse/…: escribe su nombre y entra, sin sala de espera), también
  // quien no es supervisor (queda a nombre de quien creó la reunión, lo decide
  // la edge). /entrar/<código> ya no se reparte; si pedir el link falla, el
  // error se avisa en vez de copiar otro.
  const linkParaCompartirDe = (room: MeetRoom): Promise<string> => linkParaCompartir(room.livekit_room_name);
  // Quién puede: la Posición decide (N:meet.invitar_externos) o supervisor y
  // arriba. Sin eso no se ofrece copiar el link (02/12/2026).
  const puedeInvitar = usePuedoInvitarExternos();

  const handleCreate = async () => {
    setCreating(true);
    try {
      const room = await createRoom();
      openCall(room);
      // «Link copiado» solo si de verdad se copió; si no, el link va en el aviso
      // para copiarlo a mano (28/11/2026).
      const link = puedeInvitar ? await linkParaCompartirDe(room).catch(() => null) : null;
      const copiado = link ? await copiarTexto(link) : false;
      toast.success(t("meet.created", { code: room.code }), {
        description: copiado ? t("meet.createdDesc") : link ? `${t("common.copiarAMano")} ${link}` : undefined,
        duration: copiado || !link ? undefined : 20_000,
      });
    } catch (e: any) {
      toast.error(mensajeDeLlamar(e, t("meet.createError")));
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    const parsed = parseJoinInput(joinInput);
    // El link que se comparte (/unirse/…): se abre su página, que deja entrar
    // con la cuenta de Maven o como invitado.
    if (parsed.enlace) { setUnirseAbierto(false); abrirLlamada(`/unirse/${encodeURIComponent(parsed.enlace)}`, "call-unirse"); setJoinInput(""); return; }
    if (!parsed.code && !parsed.livekitRoom) return;
    setJoining(true);
    try {
      const room = parsed.livekitRoom
        ? await resolveByLivekitRoom(parsed.livekitRoom)
        : await joinByCode(parsed.code!);
      setJoinInput("");
      setUnirseAbierto(false);
      openCall(room);
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("meet.joinError")));
    } finally {
      setJoining(false);
    }
  };

  const copyLink = async (room: MeetRoom) => {
    try {
      await copiarConAviso(await linkParaCompartirDe(room), t("meet.linkCopied"));
    } catch (e) {
      toast.error(mensajeDeLlamar(e, t("meet.invite.error")));
    }
  };

  const copyCode = (room: MeetRoom) => {
    void copiarConAviso(room.code, t("meet.codeCopied", { code: room.code }));
  };

  const doRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    setRenaming(true);
    try {
      await renameRoom(renameTarget.id, renameValue.trim());
      setRenameTarget(null);
      toast.success(t("meet.renamed"));
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("meet.renameError")));
    } finally {
      setRenaming(false);
    }
  };

  const handleEnd = async (room: MeetRoom) => {
    if (!window.confirm(t("meet.endConfirm", { name: room.name }))) return;
    try {
      await endRoom(room.id);
      toast.success(t("meet.ended"));
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("meet.endError")));
    }
  };

  const joinDisabled = joining || (() => {
    const parsed = parseJoinInput(joinInput);
    return !parsed.enlace && !parsed.livekitRoom && !isCompleteRoomCode(parsed.code || "");
  })();

  const abrirMiSala = async () => {
    setAbriendoSala(true);
    try {
      openCall(await miSala());
    } catch (e: any) {
      toast.error(mensajeDeLlamar(e, t("meet.createError")));
    } finally {
      setAbriendoSala(false);
    }
  };

  const hayCodigo = joinInput.trim().length > 0;
  const loc = formato.intl("es-CO");
  const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" }) : "";
  const diaDe = (iso?: string | null) => {
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return null;
    return { dia: d.getDate(), mes: d.toLocaleDateString(loc, { month: "short" }).replace(/\.$/, "") };
  };

  // COMO ZOOM (Alvaro, 03/12/2026): arriba los 4 botones grandes; debajo, lo que
  // está pasando ahora, lo que viene (agendadas) y el historial en lista fina.
  const ahora = Date.now();
  const miSalaAbierta = myRooms.find((r) => r.personal && r.isHost);
  const proximas = myRooms
    .filter((r) => !r.personal && r.scheduled_for && new Date(r.scheduled_for).getTime() > ahora - 15 * 60_000)
    .sort((a, b) => String(a.scheduled_for).localeCompare(String(b.scheduled_for)));
  const enCurso = myRooms.filter((r) => !proximas.includes(r) && !(r.personal && r.isHost));
  const HISTORIAL_VISIBLE = 12;
  const historialVisible = verTodas ? historial : historial.slice(0, HISTORIAL_VISIBLE);
  // Historial por día: «Hoy», «Ayer» o la fecha, como la lista de Zoom.
  const etiquetaDia = (iso?: string | null) => {
    if (!iso) return "";
    const d = new Date(iso); const hoy = new Date();
    const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
    if (d.toDateString() === hoy.toDateString()) return t("meet.hist.hoy");
    if (d.toDateString() === ayer.toDateString()) return t("meet.hist.ayer");
    return d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
  };
  const duracion = (r: MeetRoom) => {
    const ini = r.created_at ? new Date(r.created_at).getTime() : NaN;
    const fin = r.ended_at ? new Date(r.ended_at).getTime() : NaN;
    if (!Number.isFinite(ini) || !Number.isFinite(fin) || fin <= ini) return null;
    const min = Math.round((fin - ini) / 60_000);
    // Números humanos: «45 min», «2 h», «más de un día».
    if (min < 1) return null;
    if (min < 60) return t("meet.hist.min", { n: min });
    if (min < 24 * 60) return t("meet.hist.horas", { n: Math.round(min / 60) });
    return t("meet.hist.dias");
  };
  const grupos: { dia: string; filas: MeetRoom[] }[] = [];
  for (const r of historialVisible) {
    const dia = etiquetaDia(r.ended_at ?? r.created_at);
    const ult = grupos[grupos.length - 1];
    if (ult && ult.dia === dia) ult.filas.push(r); else grupos.push({ dia, filas: [r] });
  }

  const frenar = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const menuDe = (room: MeetRoom) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 max-md:h-11 max-md:w-11 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
          title={t("meet.card.menu")} aria-label={t("meet.card.menu")} onClick={frenar} onKeyDown={frenar}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 max-md:[&_[role=menuitem]]:min-h-11" onClick={frenar} onKeyDown={frenar}>
        <DropdownMenuItem onClick={() => copyCode(room)}>
          <Copy className="mr-2 h-4 w-4" /> {t("meet.copyCode")}
          <span className="ml-auto font-mono text-[11px] tracking-[0.15em] text-muted-foreground">{room.code}</span>
        </DropdownMenuItem>
        {puedeInvitar && (
          <DropdownMenuItem onClick={() => void copyLink(room)}>
            <Link2 className="mr-2 h-4 w-4" /> {t("meet.copyLink")}
          </DropdownMenuItem>
        )}
        {room.isHost && (
          <>
            <DropdownMenuItem onClick={() => { setRenameTarget(room); setRenameValue(room.name); }}>
              <Pencil className="mr-2 h-4 w-4" /> {t("meet.renameAria")}
            </DropdownMenuItem>
            {!room.personal && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => void handleEnd(room)}>
                  <PhoneOff className="mr-2 h-4 w-4" /> {t("meet.end")}
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // Una fila fina con fecha, nombre y «Entrar» (para lo que está abierto o viene).
  const filaAbierta = (room: MeetRoom, cuando: string | null | undefined) => {
    const f = diaDe(cuando);
    return (
      <div key={room.id} className="flex min-w-0 items-center gap-3 max-md:gap-1.5 border-b border-border/40 py-2.5 last:border-b-0">
        <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-foreground/[0.06] leading-none" aria-hidden>
          <span className="text-sm font-semibold tabular-nums text-foreground">{f?.dia ?? "·"}</span>
          <span className="mt-0.5 text-[10px] capitalize text-muted-foreground">{f?.mes ?? ""}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="max-md:[overflow-wrap:anywhere] md:truncate text-sm font-medium text-foreground">{room.name}</div>
          <div className="md:truncate text-xs text-muted-foreground">
            {hora(cuando)} · {room.isHost ? t("meet.rol.anfitrion") : t("meet.rol.invitado")}
          </div>
        </div>
        <Button size="sm" onClick={() => openCall(room)} className="h-8 max-md:min-h-11 shrink-0 rounded-full px-4 max-md:px-3 text-xs">{t("meet.join")}</Button>
        {menuDe(room)}
      </div>
    );
  };

  const BOTON_GRANDE = "group flex flex-col items-center gap-2.5 rounded-2xl p-3 max-sm:p-1.5 max-sm:gap-1.5 text-center outline-none transition-colors hover:bg-foreground/[0.04] focus-visible:bg-foreground/[0.06] disabled:opacity-60";
  const ICONO_GRANDE = "flex h-16 w-16 max-sm:h-12 max-sm:w-12 items-center justify-center rounded-2xl transition-opacity group-hover:opacity-90 [&_svg]:h-7 [&_svg]:w-7";

  return (
    <Page className="fondo-glass">
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 max-sm:gap-5 pb-24">
      <PageHeader
        title="Meet"
        subtitle={t("meet.subtitleZoom")}
        icon={<Video className="h-5 w-5" />}
        compacto
        iconClassName="h-auto w-auto rounded-none bg-transparent text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
      />

      {/* Los 4 botones grandes, como la portada de Zoom. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {canCreate && (
          <button type="button" onClick={() => void handleCreate()} disabled={creating} className={BOTON_GRANDE}>
            <span className={`${ICONO_GRANDE} bg-marca text-marca-foreground shadow-sm`}>
              {creating ? <Loader2 className="animate-spin" /> : <Video />}
            </span>
            <span className="text-sm font-medium text-foreground">{t("meet.new")}</span>
          </button>
        )}
        <button type="button" onClick={() => setUnirseAbierto(true)} className={BOTON_GRANDE}>
          <span className={`${ICONO_GRANDE} bg-foreground/[0.08] text-foreground`}><Plus /></span>
          <span className="text-sm font-medium text-foreground">{t("meet.unirse")}</span>
        </button>
        {canCreate && (
          <AgendarMeet onAgendada={() => void refresh()} disparador={(abrir) => (
            <button type="button" onClick={abrir} className={BOTON_GRANDE}>
              <span className={`${ICONO_GRANDE} bg-foreground/[0.08] text-foreground`}><CalendarPlus /></span>
              <span className="text-sm font-medium text-foreground">{t("meet.programar")}</span>
            </button>
          )} />
        )}
        {canCreate && (
          <button type="button" onClick={() => void abrirMiSala()} disabled={abriendoSala} className={BOTON_GRANDE}>
            <span className={`${ICONO_GRANDE} bg-foreground/[0.08] text-foreground`}>
              {abriendoSala ? <Loader2 className="animate-spin" /> : <DoorOpen />}
            </span>
            <span className="text-sm font-medium text-foreground">{t("meet.miSala")}</span>
          </button>
        )}
      </div>

      {canCreate && miSalaAbierta && (
        <div className="-mt-4 flex flex-wrap items-center justify-center gap-2 max-sm:mt-0 max-sm:gap-y-0 text-xs text-muted-foreground">
          <span>{t("meet.miSalaCodigo")}</span>
          <span className="font-mono tracking-[0.15em] text-foreground">{miSalaAbierta.code}</span>
          {puedeInvitar && (
            <button type="button" onClick={() => void copyLink(miSalaAbierta)} className="rounded-full px-2 py-0.5 max-md:min-h-11 whitespace-nowrap font-medium text-marca-texto hover:bg-marca/10">
              {t("meet.copyLinkShort")}
            </button>
          )}
        </div>
      )}

      {loading && <BarraCargando />}
      {!loading && error && (
        <FalloArgos texto={t("meet.loadError")} boton={t("common.retry")} onReintentar={() => void refresh()} />
      )}

      {!loading && !error && enCurso.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">{t("meet.abiertasAhora")}</h2>
          <div>{enCurso.map((r) => filaAbierta(r, r.created_at))}</div>
        </section>
      )}

      {!loading && !error && (
        <section>
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">{t("meet.proximas")}</h2>
          {proximas.length > 0
            ? <div>{proximas.map((r) => filaAbierta(r, r.scheduled_for))}</div>
            : <p className="py-3 text-sm text-muted-foreground">{t("meet.sinProximas")}</p>}
        </section>
      )}

      {!loading && !error && historial.length > 0 && (
        <section>
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">{t("meet.historial")}</h2>
          {grupos.map((g) => (
            <div key={g.dia} className="mt-3 first:mt-1">
              <div className="mb-0.5 text-[11px] font-medium capitalize text-muted-foreground/80">{g.dia}</div>
              {g.filas.map((r) => {
                const dur = duracion(r);
                return (
                  <div key={r.id} className="flex min-w-0 items-center gap-3 border-b border-border/30 py-2 last:border-b-0">
                    <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">{hora(r.created_at)}</span>
                    <span className="min-w-0 flex-1 max-md:[overflow-wrap:anywhere] md:truncate text-sm text-foreground">{r.name}</span>
                    <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{r.isHost ? t("meet.rol.anfitrion") : t("meet.rol.invitado")}</span>
                    {dur && <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{dur}</span>}
                  </div>
                );
              })}
            </div>
          ))}
          {historial.length > HISTORIAL_VISIBLE && (
            <button type="button" onClick={() => setVerTodas((v) => !v)}
              className="mt-2 rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground">
              {verTodas ? t("meet.verMenos") : t("meet.verTodas", { n: historial.length })}
            </button>
          )}
        </section>
      )}

      {/* «Unirse», como Zoom: una ventanita con el código o el link. */}
      <Dialog open={unirseAbierto} onOpenChange={setUnirseAbierto}>
        <DialogContent className="sm:max-w-sm max-sm:w-[calc(100%-1rem)] max-sm:max-h-[90dvh] max-sm:p-4 max-sm:[&_button]:min-h-11">
          <DialogHeader className="max-sm:min-h-8 max-sm:justify-center max-sm:px-9"><DialogTitle>{t("meet.unirseTitulo")}</DialogTitle></DialogHeader>
          <div className="relative py-1">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !joinDisabled && void handleJoin()}
              placeholder={t("meet.joinPlaceholder")}
              aria-label={t("meet.joinWith")}
              autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go"
              aria-invalid={hayCodigo && !joining && joinDisabled}
              aria-describedby={hayCodigo && !joining && joinDisabled ? "meet-entrada-invalida" : undefined}
              className={`h-11 rounded-full pl-10 max-md:text-base ${hayCodigo ? "font-mono" : ""}`}
              autoFocus
            />
          </div>
          {hayCodigo && !joining && joinDisabled && (
            <p className="text-sm text-muted-foreground" id="meet-entrada-invalida">{t("meet.revisarEnlace")}</p>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setUnirseAbierto(false)}>{t("common.cancel")}</Button>
            <Button onClick={() => void handleJoin()} disabled={joinDisabled} className="rounded-full px-5">
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("meet.join")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!renameTarget} onOpenChange={(v) => { if (!v) setRenameTarget(null); }}>
        <DialogContent className="sm:max-w-sm max-sm:w-[calc(100%-1rem)] max-sm:max-h-[90dvh] max-sm:p-4 max-sm:[&_button]:min-h-11">
          <DialogHeader className="max-sm:min-h-8 max-sm:justify-center max-sm:px-9"><DialogTitle>{t("meet.nameTitle")}</DialogTitle></DialogHeader>
          <div className="space-y-2 py-1">
            <Label htmlFor="meet-room-name">{t("meet.nameLabel")}</Label>
            <Input
              id="meet-room-name"
              className="max-sm:h-11 max-sm:text-base"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value.slice(0, 80))}
              onKeyDown={(e) => { if (e.key === "Enter" && renameValue.trim()) void doRename(); }}
              placeholder={t("meet.namePlaceholder")}
              autoFocus
            />
            <p className="text-[11px] text-muted-foreground">
              {t("meet.nameHint")}
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameTarget(null)}>{t("common.cancel")}</Button>
            <Button onClick={() => void doRename()} disabled={!renameValue.trim() || renaming}>
              {renaming ? t("meet.saving") : t("common.save")}

            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
    </Page>
  );
}
