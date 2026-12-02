import { useState } from "react";
import { copiarConAviso } from "@/lib/copiarConAviso";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { copiarTexto } from "@/lib/copiarTexto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Video, Plus, KeyRound, Loader2, Copy, Link2, PhoneOff, ArrowRight, Pencil, Pin, PinOff, GripVertical, MoreHorizontal, RotateCw } from "lucide-react";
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
import { useRoleTier } from "@/hooks/useRoleTier";
import { usePuedoInvitarExternos } from "@/hooks/usePuedoInvitarExternos";
import { linkParaCompartir } from "@/lib/meetLinkInvitado";
import AgendarMeet from "./AgendarMeet";
import { abrirLlamada } from "@/lib/abrirLlamada";
import { PageHeader } from "@/components/ui/page-header";
import { BarraCargando } from "@/components/ui/BarraCargando";
import { FalloArgos, VacioArgos } from "@/components/hr/PiezasArgos";

// Botón chico fantasma de cabecera, como en Argos.
const BOTON_CABEZA = "h-8 shrink-0 gap-1.5 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, CabezaMeet } from "./PiezasMeet";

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
    myRooms, setMyRooms, loading, error,
    createRoom, joinByCode, resolveByLivekitRoom, renameRoom, setPinned, reorder, endRoom, refresh,
  } = useMeetRooms();
  const { t } = useLanguage();
  const formato = useFormato();
  const [renameTarget, setRenameTarget] = useState<MeetRoom | null>(null);
  const [verTodas, setVerTodas] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const { explicitPermission } = usePermissions();
  const [creating, setCreating] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [joining, setJoining] = useState(false);

  // Crear una reunión: supervisores y arriba (Alvaro, 17/11/2026; los chatters
  // no). Arriba de ese piso, un admin puede quitar el permiso por rol desde
  // Administración → Roles (misma regla que aplica la edge meet-room).
  const { isSupervisorOrAbove } = useRoleTier();
  const canCreate = isSupervisorOrAbove && (explicitPermission("Meet", "Crear reunión") ?? true);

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
      toast.error(mensajeAmigable(e, t("meet.createError")));
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    const parsed = parseJoinInput(joinInput);
    if (!parsed.code && !parsed.livekitRoom) return;
    setJoining(true);
    try {
      const room = parsed.livekitRoom
        ? await resolveByLivekitRoom(parsed.livekitRoom)
        : await joinByCode(parsed.code!);
      setJoinInput("");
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
      toast.error(mensajeAmigable(e, t("meet.invite.error")));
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

  const togglePin = async (room: MeetRoom) => {
    try {
      await setPinned(room.id, !room.pinned);
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("meet.pinError")));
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
    return !parsed.livekitRoom && !isCompleteRoomCode(parsed.code || "");
  })();

  const hayCodigo = joinInput.trim().length > 0;
  // Pocas a la vista (las 6 más arriba) y «Ver todas» para el resto: una pared de
  // 37 filas iguales se veía repetida y amontonada (Alvaro, 02/12/2026).
  const LIMITE = 8;
  const visibles = verTodas ? myRooms : myRooms.slice(0, LIMITE);
  const loc = formato.intl("es-CO");
  const diaDe = (iso?: string) => {
    const d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return null;
    return {
      dia: d.getDate(),
      mes: d.toLocaleDateString(loc, { month: "short" }).replace(/\.$/, ""),
      hora: d.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" }),
    };
  };

  return (
    <Page className="fondo-glass">
    {/* MEET CON LA ESTÉTICA DE ARGOS (Alvaro, 02/12/2026: «aplicar toda la estética de
        Argos sobre toda la plataforma»): la cabecera de Argos (ícono chico, título, gris
        y botones chicos fantasma a la derecha), la franja de números que además filtra
        (Todas · Soy anfitrión · Me invitaron · Fijadas), una fila de controles (entrar
        con código o enlace) y las reuniones como FILAS parejas con línea fina, en vez de
        tarjetas grandes con degradado. */}
    <div className="flex flex-col gap-5 pb-24">
      <PageHeader
        title="Meet"
        subtitle={myRooms.length > 0 ? t("meet.subtitleBack") : t("meet.subtitleNew")}
        icon={<Video className="h-5 w-5" />}
        compacto
        iconClassName="h-auto w-auto rounded-none bg-transparent text-muted-foreground [&_svg]:h-5 [&_svg]:w-5"
        actions={canCreate ? (
          <div className="flex items-center gap-1.5">
            <AgendarMeet onAgendada={() => void refresh()} claseBoton={BOTON_CABEZA} />
            <Button onClick={handleCreate} disabled={creating} className="h-8 shrink-0 gap-1.5 rounded-full px-3.5 text-xs">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {t("meet.new")}
            </Button>
          </div>
        ) : undefined}
      />

      {/* Fila de controles, como la de Argos: entrar con código o enlace. */}
      <div className="flex w-full items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !joinDisabled && handleJoin()}
            placeholder={t("meet.joinPlaceholder")}
            aria-label={t("meet.joinWith")}
            className={`h-10 rounded-full pl-10 ${hayCodigo ? "font-mono" : ""}`}
          />
        </div>
        <Button onClick={handleJoin} disabled={joinDisabled} variant="ghost" className="h-10 shrink-0 gap-1.5 rounded-full bg-foreground/[0.07] px-4 text-sm">
          {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("meet.join")}
        </Button>
      </div>

      {loading && <BarraCargando />}

      {/* Un fallo no es «vacío»: si la lista no llegó, se dice y se ofrece reintentar. */}
      {!loading && error && (
        <FalloArgos texto={t("meet.loadError")} boton={t("common.retry")} onReintentar={() => void refresh()} />
      )}

      {!loading && !error && myRooms.length === 0 && (
        <VacioArgos icono={<Video />}>{canCreate ? t("meet.emptyHintCreate") : t("meet.emptyHintJoin")}</VacioArgos>
      )}

      {!loading && myRooms.length > 0 && (
        <div className="flex w-full flex-col gap-2">
          {/* Una lista limpia: fecha a la izquierda, nombre, y solo «Unirse» a la vista.
              Copiar, fijar, renombrar y terminar viven en el ⋯ de cada fila. */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {visibles.map((room) => {
              const fecha = diaDe(room.created_at);
              const frenar = (e: { stopPropagation: () => void }) => e.stopPropagation();
              return (
                <div
                  key={room.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${t("meet.join")}: ${room.name}`}
                  onClick={() => openCall(room)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCall(room); }
                  }}
                  className="group flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border border-border/50 bg-foreground/[0.025] p-3 text-left outline-none transition-colors hover:border-border hover:bg-foreground/[0.05] focus-visible:border-primary/60"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-foreground/[0.06] leading-none" aria-hidden>
                      <span className="text-sm font-semibold tabular-nums text-foreground">{fecha?.dia ?? "·"}</span>
                      <span className="mt-0.5 text-[10px] capitalize text-muted-foreground">{fecha?.mes ?? ""}</span>
                    </span>
                    <div className="flex items-center gap-0.5">
                      {room.pinned && <Pin className="h-3.5 w-3.5 text-warning" aria-label={t("meet.unpin")} />}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon"
                            className="-mr-1 -mt-1 h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground tactil:h-9 tactil:w-9"
                            title={t("meet.card.menu")} aria-label={t("meet.card.menu")} onClick={frenar} onKeyDown={frenar}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56" onClick={frenar} onKeyDown={frenar}>
                          <DropdownMenuItem onClick={() => copyCode(room)}>
                            <Copy className="mr-2 h-4 w-4" /> {t("meet.copyCode")}
                            <span className="ml-auto font-mono text-[11px] tracking-[0.15em] text-muted-foreground">{room.code}</span>
                          </DropdownMenuItem>
                          {puedeInvitar && (
                            <DropdownMenuItem onClick={() => void copyLink(room)}>
                              <Link2 className="mr-2 h-4 w-4" /> {t("meet.copyLink")}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem onClick={() => void togglePin(room)}>
                            {room.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                            {room.pinned ? t("meet.unpin") : t("meet.pin")}
                          </DropdownMenuItem>
                          {room.isHost && (
                            <>
                              <DropdownMenuItem onClick={() => { setRenameTarget(room); setRenameValue(room.name); }}>
                                <Pencil className="mr-2 h-4 w-4" /> {t("meet.renameAria")}
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => void handleEnd(room)}>
                                <PhoneOff className="mr-2 h-4 w-4" /> {t("meet.end")}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{room.name}</div>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${room.isHost ? "bg-success" : "bg-muted-foreground/50"}`} aria-hidden />
                      <span className="truncate">{room.isHost ? t("meet.rol.anfitrion") : t("meet.rol.invitado")}{fecha ? ` · ${fecha.hora}` : ""}</span>
                    </div>
                  </div>
                  <span className="inline-flex h-8 w-full items-center justify-center rounded-full bg-marca/15 text-xs font-semibold text-marca-texto transition-colors group-hover:bg-marca group-hover:text-marca-foreground">
                    {t("meet.join")}
                  </span>
                </div>
              );
            })}
          </div>
          {myRooms.length > LIMITE && (
            <button type="button" onClick={() => setVerTodas((v) => !v)}
              className="self-start rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground">
              {verTodas ? t("meet.verMenos") : t("meet.verTodas", { n: myRooms.length })}
            </button>
          )}
        </div>
      )}

      <Dialog open={!!renameTarget} onOpenChange={(v) => { if (!v) setRenameTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>{t("meet.nameTitle")}</DialogTitle></DialogHeader>
          <div className="space-y-2 py-1">
            <Label htmlFor="meet-room-name">{t("meet.nameLabel")}</Label>
            <Input
              id="meet-room-name"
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
