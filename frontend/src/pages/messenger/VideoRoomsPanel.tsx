import { useState } from "react";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { linkParaCompartir } from "@/lib/meetLinkInvitado";
import { useNavigate } from "react-router-dom";
import { Video, Plus, Link2, X, Users2, KeyRound, Copy, PhoneOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { useMeetRooms, MeetRoom } from "@/hooks/useMeetRooms";
import { parseJoinInput } from "@/lib/meetJoinInput";
import { abrirLlamada } from "@/lib/abrirLlamada";
import { useLanguage } from "@/hooks/useLanguage";
import { usePermissions } from "@/hooks/usePermissions";
import { FUNCION_CREAR_MEET, mensajeDeLlamar } from "@/lib/permisoDeLlamar";

interface VideoRoomsPanelProps {
  onClose: () => void;
}

// Atajo a las reuniones desde Messenger: estás chateando y quieres llamar.
//
// ANTES este panel tenía su propio mecanismo de salas viviendo en el `useState`
// de MessengerPage: se perdían al recargar, no existían para nadie más, y la
// lista renderizaba avatares de una lista siempre vacía con un badge "EN VIVO"
// que no podía encenderse nunca (isActive quedaba en false para siempre). Peor:
// su link era /call/<sala>, que a un invitado sin cuenta lo deja en el login.
//
// Ahora es la MISMA cosa que /meet: reuniones de verdad, con código y sala de
// espera para externos. Este panel es solo la puerta corta.
export default function VideoRoomsPanel({ onClose }: VideoRoomsPanelProps) {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { myRooms, loading, createRoom, joinByCode, resolveByLivekitRoom, endRoom } = useMeetRooms();
  const [joinInput, setJoinInput] = useState("");
  const [creating, setCreating] = useState(false);
  // Crear un Meet es un acceso de la Posición (02/12/2026); entrar, no.
  const { canFunction } = usePermissions();
  const puedeCrear = canFunction(FUNCION_CREAR_MEET, false);
  const [joining, setJoining] = useState(false);

  const openCall = (room: MeetRoom) => {
    const params = new URLSearchParams();
    if (room.isHost) params.set("admin", "1");
    params.set("name", room.name);
    const url = `/call/${encodeURIComponent(room.livekit_room_name)}?${params.toString()}`;
    const target = `call-${room.livekit_room_name}`.replace(/[^a-zA-Z0-9_-]/g, "-");
    abrirLlamada(url, target);
  };

  // El link que se comparte es el directo de invitado /unirse/… (Alvaro,
  // 02/12/2026: un solo link; /entrar/<código> ya no se reparte).
  const shareLink = (room: MeetRoom) => linkParaCompartir(room.livekit_room_name);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const room = await createRoom();
      openCall(room);
      await shareLink(room).then((l) => navigator.clipboard.writeText(l)).catch(() => { /* sin link o sin portapapeles */ });
      toast.success(t("messenger.rooms.creada", { codigo: room.code }), { description: t("messenger.rooms.linkCopiado") });
    } catch (e: any) {
      toast.error(mensajeDeLlamar(e, t("messenger.rooms.noSePudoCrear")));
    } finally {
      setCreating(false);
    }
  };

  const parsed = parseJoinInput(joinInput);
  const entradaValida = !!(parsed.code || parsed.livekitRoom || parsed.enlace);
  const handleJoin = async () => {
    if (!entradaValida || joining) return;
    // El link que se comparte (/unirse/…): se abre su página, que deja entrar
    // con la cuenta de Maven o como invitado.
    if (parsed.enlace) { abrirLlamada(`/unirse/${encodeURIComponent(parsed.enlace)}`, "call-unirse"); setJoinInput(""); return; }
    if (!parsed.code && !parsed.livekitRoom) return;
    setJoining(true);
    try {
      const room = parsed.livekitRoom
        ? await resolveByLivekitRoom(parsed.livekitRoom)
        : await joinByCode(parsed.code!);
      setJoinInput("");
      openCall(room);
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("messenger.rooms.noSePudoEntrar")));
    } finally {
      setJoining(false);
    }
  };

  const handleEnd = async (room: MeetRoom) => {
    if (!window.confirm(t("messenger.rooms.confirmarTerminar", { name: room.name }))) return;
    try {
      await endRoom(room.id);
      toast.success(t("messenger.rooms.terminada"));
    } catch (e: any) {
      toast.error(mensajeAmigable(e, t("messenger.rooms.noSePudoTerminar")));
    }
  };

  return (
    <div className="flex flex-col h-full bg-card border-r border-border">
      <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <Video className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">{t("messenger.rooms.reuniones")}</h2>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t("common.close")}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="shrink-0 p-4 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <Button onClick={handleCreate} disabled={creating || !puedeCrear} className="h-auto py-3 flex-col gap-1 rounded-2xl">
            {creating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            <span className="text-xs">{t("common.newF")}</span>
          </Button>
          <Button
            variant="outline"
            onClick={() => document.getElementById("join-link-input")?.focus()}
            className="h-auto py-3 flex-col gap-1 rounded-2xl"
          >
            <Link2 className="h-5 w-5" />
            <span className="text-xs">{t("messenger.incoming.unirse")}</span>
          </Button>
          <Button variant="secondary" onClick={() => navigate("/cowork")} className="h-auto py-3 flex-col gap-1 rounded-2xl">
            <Users2 className="h-5 w-5" />
            <span className="text-xs">Cowork</span>
          </Button>
        </div>

        <div className="flex gap-2">
          <Input
            id="join-link-input"
            placeholder={t("messenger.rooms.codigoOEnlace")}
            className="h-9 min-w-0 max-md:h-11 bg-primary/5 border-0 text-xs max-md:text-base rounded-full"
            aria-label={t("messenger.rooms.codigoOEnlace")}
            autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="go"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleJoin()}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleJoin}
            disabled={!entradaValida || joining}
            className="rounded-full max-md:h-11"
            title={t("messenger.rooms.entrarConCodigo")}
          >
            {joining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("messenger.rooms.entrar")}
          </Button>
        </div>

        {joinInput.trim() && !entradaValida && <p className="text-xs text-muted-foreground">{t("meet.revisarEnlace")}</p>}
        <button
          type="button"
          onClick={() => navigate("/meet")}
          className="text-[11px] text-muted-foreground hover:text-primary transition-colors w-full text-center"
        >
          {t("messenger.rooms.verTodasEnMeet")}
        </button>
      </div>

      <ScrollArea className="flex-1 px-4 pb-4">
        {!loading && myRooms.length === 0 && (
          <p className="text-xs text-muted-foreground text-center px-2 py-6">
            {t("messenger.rooms.sinReuniones")}
          </p>
        )}
        <div className="space-y-3">
          {myRooms.map((room) => (
            <Card key={room.id} className="border-0 rounded-3xl bg-primary/[0.04]">
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg flex items-center justify-center bg-primary/15 shrink-0">
                    <Video className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground truncate">{room.name}</p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(room.code);
                        toast.success(t("messenger.rooms.codigoCopiado", { codigo: room.code }));
                      }}
                      className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors"
                      title={t("messenger.rooms.copiarCodigo")}
                    >
                      <KeyRound className="h-2.5 w-2.5" />
                      <span className="font-mono tracking-[0.15em]">{room.code}</span>
                      <Copy className="h-2.5 w-2.5 opacity-60" />
                    </button>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1 h-8 text-xs"
                    title={t("messenger.rooms.entrarA", { name: room.name })}
                    onClick={() => openCall(room)}
                  >
                    {t("messenger.rooms.entrar")}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    title={t("messenger.rooms.copiarLink")}
                    onClick={() => {
                      void shareLink(room)
                        .then((l) => navigator.clipboard.writeText(l))
                        .then(() => toast.success(t("messenger.rooms.linkCopiadoSirve")))
                        .catch((e) => toast.error(mensajeAmigable(e)));
                    }}
                  >
                    <Link2 className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
                    title={t("messenger.rooms.terminarReunion")}
                    onClick={() => handleEnd(room)}
                  >
                    <PhoneOff className="h-3 w-3" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}
