import { useState } from "react";
import { copiarConAviso } from "@/lib/copiarConAviso";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { copiarTexto } from "@/lib/copiarTexto";
import { getPublicBaseUrl } from "@/lib/getPublicUrl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Video, Plus, KeyRound, Loader2, Copy, Link2, PhoneOff, ArrowRight, Pencil, Pin, PinOff, GripVertical, MoreHorizontal, RotateCw } from "lucide-react";
import { Page } from "@/components/ui/page";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useFormato } from "@/hooks/useFormato";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useMeetRooms, MeetRoom } from "@/hooks/useMeetRooms";
import { usePermissions } from "@/hooks/usePermissions";
import { isCompleteRoomCode } from "@/lib/coworkRoomCode";
import { parseJoinInput } from "@/lib/meetJoinInput";
import { useLanguage } from "@/hooks/useLanguage";
import { useRoleTier } from "@/hooks/useRoleTier";
import { invocarMeetRoom } from "@/lib/meetLinkInvitado";
import AgendarMeet from "./AgendarMeet";
import { abrirLlamada } from "@/lib/abrirLlamada";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, CabezaMeet, cuandoSeCreo } from "./PiezasMeet";

// El link que se COMPARTE es /entrar/<código>, no /call/<sala>: esa página manda
// a la llamada a quien tiene cuenta en Maven y le pide entrada a quien no la
// tiene (sala de espera). Un link a /call/ directo dejaría al invitado externo
// mirando la pantalla de login.
function shareLink(room: MeetRoom) {
  return `${getPublicBaseUrl()}/entrar/${room.code}`;
}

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

  // El link que se comparte: para supervisores y arriba, el DIRECTO de invitado
  // (/unirse/…: escribe su nombre y entra, sin sala de espera). Para el resto,
  // /entrar/<código>: los de Maven entran y alguien de afuera tiene que esperar
  // a que un supervisor lo admita. Si pedir el directo falla, cae al de código.
  const linkParaCompartir = async (room: MeetRoom): Promise<string> => {
    if (!isSupervisorOrAbove) return shareLink(room);
    try {
      const r = await invocarMeetRoom("inviteLink", { livekitRoom: room.livekit_room_name });
      return `${getPublicBaseUrl()}/unirse/${r.link}`;
    } catch {
      return shareLink(room);
    }
  };

  const handleCreate = async () => {
    setCreating(true);
    try {
      const room = await createRoom();
      openCall(room);
      // «Link copiado» solo si de verdad se copió; si no, el link va en el aviso
      // para copiarlo a mano (28/11/2026).
      const link = await linkParaCompartir(room);
      const copiado = await copiarTexto(link);
      toast.success(t("meet.created", { code: room.code }), {
        description: copiado ? t("meet.createdDesc") : `${t("common.copiarAMano")} ${link}`,
        duration: copiado ? undefined : 20_000,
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
    await copiarConAviso(await linkParaCompartir(room), t("meet.linkCopied"));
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

  // Se reordena en pantalla primero y se guarda después: arrastrar y ver el
  // ítem volver a su lugar mientras responde el servidor se siente roto.
  const onDragEnd = async (result: DropResult) => {
    if (!result.destination || result.destination.index === result.source.index) return;
    const next = [...myRooms];
    const [movida] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, movida);
    setMyRooms(next);
    try {
      await reorder(next.map((r) => r.id));
    } catch {
      toast.error(t("meet.orderError"));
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

  return (
    <Page className="fondo-glass">
    {/* La portada con la estética de Cowork (Alvaro, 29/11/2026: «es lo que manda
        para la plataforma»): una sola tarjeta arriba con el ícono redondo, el
        título grande y el gris; «Nueva reunión» en píldora y «Agendar» con borde
        fino; tras la línea fina, entrar con código o enlace. Debajo, cada reunión
        es una tarjeta como las salas de Cowork: título, gris (quién eres y cuándo
        se creó), línea fina y la acción abajo a la derecha. */}
    <div className="flex flex-col gap-6 pb-24">
      <CabezaMeet
        titulo="Meet"
        sub={myRooms.length > 0 ? t("meet.subtitleBack") : t("meet.subtitleNew")}
        icono={<Video className="text-primary" />}
        acciones={canCreate ? (
          <>
            <AgendarMeet onAgendada={() => void refresh()} />
            <Button onClick={handleCreate} disabled={creating} className={BOTON_PRINCIPAL}>
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {t("meet.new")}
            </Button>
          </>
        ) : undefined}
      >
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <span className="text-xs text-muted-foreground">{t("meet.joinWith")}</span>
          <div className="flex w-full gap-2 md:w-auto">
            <Input
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !joinDisabled && handleJoin()}
              placeholder={t("meet.joinPlaceholder")}
              aria-label={t("meet.joinWith")}
              className={`min-w-0 flex-1 rounded-full md:w-72 md:flex-none ${hayCodigo ? "font-mono" : ""}`}
            />
            <Button onClick={handleJoin} disabled={joinDisabled} className="shrink-0 gap-1 rounded-full">
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {t("meet.join")}
            </Button>
          </div>
        </div>
      </CabezaMeet>

      {loading && (
        <div className="flex flex-col gap-3" aria-busy="true">
          {[0, 1].map((i) => (
            <div key={i} className="tarjeta-sesion flex flex-col gap-3 p-5">
              <div className="h-4 w-1/3 animate-pulse rounded-full bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded-full bg-muted/70" />
              <div className="mt-1 border-t border-border/40 pt-2.5"><div className="ml-auto h-4 w-16 animate-pulse rounded-full bg-muted/70" /></div>
            </div>
          ))}
        </div>
      )}

      {/* Un fallo no es «vacío»: si la lista no llegó, se dice y se ofrece reintentar. */}
      {!loading && error && (
        <div role="alert" className="tarjeta-ficha flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="font-display text-[15px] font-semibold text-foreground">{t("meet.loadError")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("meet.loadErrorHint")}</p>
          </div>
          <Button variant="outline" className={BOTON_SECUNDARIO} onClick={() => void refresh()}>
            <RotateCw className="h-4 w-4" /> {t("common.retry")}
          </Button>
        </div>
      )}

      {!loading && !error && myRooms.length === 0 && (
        <div className="tarjeta-ficha flex flex-col items-center gap-3 px-5 py-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-primary/20 to-accent/20">
            <Video className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="font-display text-[15px] font-semibold text-foreground">{t("meet.empty")}</p>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
              {canCreate ? t("meet.emptyHintCreate") : t("meet.emptyHintJoin")}
            </p>
          </div>
        </div>
      )}

      {!loading && myRooms.length > 0 && (
        <div className="w-full flex flex-col gap-2">
          <h2 className="text-xs font-semibold text-muted-foreground px-1">
            {t("meet.openRooms", { n: myRooms.length })}
          </h2>
          {/* Lista (no grilla): las reuniones se ordenan arrastrando y el
              arrastre va en una sola columna. Las fijadas van arriba (el orden
              lo pone el hook). */}
          <DragDropContext onDragEnd={onDragEnd}>
            <Droppable droppableId="meet-rooms">
              {(dropProvided) => (
                <div
                  ref={dropProvided.innerRef}
                  {...dropProvided.droppableProps}
                  className="flex flex-col gap-3"
                >
                  {myRooms.map((room, index) => {
                    const creada = cuandoSeCreo(room.created_at, formato.intl("es-CO"), t);
                    const frenar = (e: { stopPropagation: () => void }) => e.stopPropagation();
                    return (
                    <Draggable key={room.id} draggableId={room.id} index={index}>
                      {(dragProvided, snapshot) => (
                        // La TARJETA ENTERA entra a la reunión, como en Cowork. Los
                        // botones de adentro frenan el clic para no entrar sin querer.
                        <div
                          ref={dragProvided.innerRef}
                          {...dragProvided.draggableProps}
                          role="button"
                          tabIndex={0}
                          aria-label={`${t("meet.join")}: ${room.name}`}
                          onClick={() => openCall(room)}
                          onKeyDown={(e) => {
                            if (e.target !== e.currentTarget) return;
                            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openCall(room); }
                          }}
                          className={`tarjeta-sesion group flex cursor-pointer flex-col gap-3 p-4 text-left outline-none sm:p-5 ${
                            snapshot.isDragging ? "border-primary shadow-lg" : ""
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <span
                              {...dragProvided.dragHandleProps}
                              onClick={frenar}
                              className="-ml-1 mt-0.5 shrink-0 cursor-grab text-muted-foreground/40 hover:text-muted-foreground active:cursor-grabbing"
                              title={t("meet.dragToReorder")}
                              aria-label={t("meet.reorder")}
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                {/* El nombre entero, sin cortar: envuelve si es largo. */}
                                <span className="min-w-0 break-words font-display text-[15px] font-semibold leading-snug text-foreground">{room.name}</span>
                                {/* Solo el anfitrión puede renombrar: el nombre lo ven
                                    todos los que tienen la reunión en su lista. */}
                                {room.isHost && (
                                  <button
                                    type="button"
                                    className="shrink-0 rounded-full p-1 text-muted-foreground/50 transition-colors hover:text-primary"
                                    title={t("meet.renameTitle")}
                                    aria-label={t("meet.renameAria")}
                                    onClick={(e) => { frenar(e); setRenameTarget(room); setRenameValue(room.name); }}
                                  >
                                    <Pencil className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                              <div className="mt-0.5 text-xs text-muted-foreground">
                                {room.isHost ? t("meet.card.host") : t("meet.card.guest")}
                                {creada ? ` · ${creada}` : ""}
                              </div>
                            </div>

                            <Button
                              variant="ghost"
                              size="icon"
                              className={`-mt-1 h-8 w-8 shrink-0 rounded-full tactil:h-10 tactil:w-10 ${room.pinned ? "text-primary" : "text-muted-foreground/70 hover:text-primary"}`}
                              title={room.pinned ? t("meet.unpin") : t("meet.pin")}
                              aria-label={room.pinned ? t("meet.unpin") : t("meet.pin")}
                              onClick={(e) => { frenar(e); void togglePin(room); }}
                            >
                              {room.pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
                            </Button>
                            {/* Terminar es destructivo: va en el ⋯, como «Finalizar» en
                                Cowork, para no dispararlo sin querer. */}
                            {room.isHost && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="-mr-1.5 -mt-1 h-8 w-8 shrink-0 rounded-full text-muted-foreground/70 hover:text-foreground tactil:h-10 tactil:w-10"
                                    title={t("meet.card.menu")}
                                    aria-label={t("meet.card.menu")}
                                    onClick={frenar}
                                    onKeyDown={frenar}
                                  >
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-52" onClick={frenar} onKeyDown={frenar}>
                                  <DropdownMenuItem onClick={() => { setRenameTarget(room); setRenameValue(room.name); }}>
                                    <Pencil className="mr-2 h-4 w-4" /> {t("meet.renameAria")}
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => void handleEnd(room)}>
                                    <PhoneOff className="mr-2 h-4 w-4" /> {t("meet.end")}
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </div>

                          {/* Pie: el código y el enlace para compartir a la izquierda;
                              la acción, fina, abajo a la derecha (como en Cowork). */}
                          <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-border/40 pt-2.5">
                            <button
                              type="button"
                              onClick={(e) => { frenar(e); copyCode(room); }}
                              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border/60 bg-background/40 px-2.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary tactil:h-9"
                              title={t("meet.copyCode")}
                            >
                              <KeyRound className="h-3 w-3" />
                              <span className="font-mono tracking-[0.2em]">{room.code}</span>
                              <Copy className="h-3 w-3 opacity-60" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { frenar(e); void copyLink(room); }}
                              className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary tactil:h-9"
                              title={t("meet.copyLink")}
                              aria-label={t("meet.copyLink")}
                            >
                              <Link2 className="h-3.5 w-3.5" /> {t("meet.copyLinkShort")}
                            </button>
                            <span className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-primary transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none">
                              {t("meet.join")} <ArrowRight className="h-3.5 w-3.5" />
                            </span>
                          </div>
                        </div>
                      )}
                    </Draggable>
                    );
                  })}
                  {dropProvided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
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
