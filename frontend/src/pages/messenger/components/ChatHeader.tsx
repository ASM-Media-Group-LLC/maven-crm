import { BOTON_BARRA, LINEA } from "../estetica";
import { usePermissions } from "@/hooks/usePermissions";
import { useState, useRef, useEffect } from "react";
import {
  Video, Phone, Search, MoreVertical, ArrowLeft, Bell, FileText, Users,
  Pin, PinOff, Archive, Trash2, Settings, Pencil, Check, PanelRight, Flag, Ban,
} from "lucide-react";
import { abrirBloqueo, abrirReporte, useBloqueados } from "./Moderacion";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ConversationWithDetails, UserProfile } from "../types";
import { cn } from "@/lib/utils";
import { useOnlinePresence } from "@/hooks/useOnlinePresence";
import { getStatusColor, getStatusLabel } from "./StatusPicker";
import { useAuth } from "@/hooks/useAuth";
import AvatarUpload from "./AvatarUpload";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { getInitials, puedeVerLaListaDeMiembros } from "../utils";
import { avisarEvento, type ClienteParaAvisos } from "../avisoDeSistema";
import { useLanguage } from "@/hooks/useLanguage";
import { textoUltimaVez, useUltimaVezDe } from "../ultimaVez";
import { useContactosRestringidos } from "@/hooks/useContactosRestringidos";
import BannerReconectando from "@/components/messenger/BannerReconectando";
import { useDevolverLlamada } from "@/hooks/useDevolverLlamada";
import { FUNCION_LLAMAR, FUNCION_LLAMAR_GRUPO, puedeIniciarDesdeElChat } from "@/lib/permisoDeLlamar";

interface ChatHeaderProps {
  conversation: ConversationWithDetails;
  profiles: Record<string, UserProfile>;
  typingUsers: string[];
  onSearchToggle: () => void;
  onBack: () => void;
  onStartVideoCall: (conv: ConversationWithDetails, tipo?: "audio" | "video") => void;
  onOpenProfile?: (userId: string) => void;
  onOpenNotificationSettings: () => void;
  onOpenSharedFiles: () => void;
  onOpenGroupMembers?: () => void;
  onAvatarChanged?: () => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  canDelete?: boolean;
  // Se llegó a este chat desde una MENCIÓN en otro chat: botón para volver a
  // ese grupo (salto y vuelta). Ausente = entrada normal, sin botón.
  returnTo?: { name: string; onBack: () => void } | null;
  /** Tocar el nombre abre/cierra la ficha de la derecha, como WhatsApp. */
  onToggleInfo?: () => void;
  infoAbierta?: boolean;
}

export default function ChatHeader({
  conversation, profiles, typingUsers, returnTo,
  onSearchToggle, onBack, onStartVideoCall, onOpenProfile,
  onOpenNotificationSettings, onOpenSharedFiles, onOpenGroupMembers,
  onAvatarChanged,
  isPinned, onTogglePin, onArchive, onDelete, canDelete,
  onToggleInfo, infoAbierta,
}: ChatHeaderProps) {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const { canFunction } = usePermissions();
  // LLAMAR ES UN ACCESO (02/12/2026): cerrado por defecto. 1 a 1 con N:msg.llamar
  // (o devolviendo una perdida de esta persona, 30 min); grupo con
  // N:msg.llamar_grupo. La base lo vuelve a revisar al crear la llamada.
  const llamar = canFunction(FUNCION_LLAMAR, false);
  const llamarGrupo = canFunction(FUNCION_LLAMAR_GRUPO, false);
  const { isOnline, getStatus, getStatusText, getStatusColorPersonal } = useOnlinePresence();

  const isGroup = conversation.type === "group";
  const { bloqueados, cambiar: cambiarBloqueo } = useBloqueados();
  const isAdmin = isGroup && conversation.participants.some(
    p => p.user_id === user?.id && p.role === "admin"
  );
  // "Ver miembros solo admins": a un no-admin le ocultamos la lista y el conteo.
  const canSeeMembers = puedeVerLaListaDeMiembros(conversation, user?.id);
  // "Editar info solo admins": quién puede cambiar nombre/foto del grupo (default 'admins').
  const canEditInfo = isAdmin || (conversation.info_permission ?? "admins") === "all";
  // Click en el nombre abre el panel SOLO si puedes verlo (admin siempre; no-admin solo si
  // members_visibility='all'). Antes se colaba el panel de miembros ignorando el candado.
  const nameOpensPanel = isGroup && !!onOpenGroupMembers && canSeeMembers;

  // Renombrar el grupo desde el encabezado (lápiz al lado del nombre).
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);
  const startRename = () => { setNameValue(conversation.name || conversation.displayName); doneRef.current = false; setEditingName(true); };
  const cancelRename = () => { doneRef.current = true; setEditingName(false); };
  const saveRename = async () => {
    if (doneRef.current) return; // evita doble-guardado (blur tras Enter/click)
    doneRef.current = true;
    setEditingName(false);
    const v = nameValue.trim();
    if (!v || v === (conversation.name || conversation.displayName)) return;
    const { data, error } = await supabase
      .from("chat_conversations").update({ name: v }).eq("id", conversation.id).select("id");
    if (error || !data || data.length === 0) { toast.error(t("messenger.header.noSePudoRenombrar")); return; }
    // El aviso «X cambió el nombre del grupo a "…"» lo arma la base con el nombre
    // de quien renombra (avisoDeSistema.ts). Se guarda en español: es dato.
    await avisarEvento(supabase as unknown as ClienteParaAvisos, conversation.id, "renombro", { texto: v });
    onAvatarChanged?.();
  };
  useEffect(() => { if (editingName) { nameInputRef.current?.focus(); nameInputRef.current?.select(); } }, [editingName]);

  const otherParticipant = !isGroup
    ? conversation.participants.find(p => p.user_id !== user?.id)
    : null;
  const otherUserId = otherParticipant?.user_id;
  // Un chatter solo llama a su supervisor (Alvaro, 18/11/2026): en un directo con
  // alguien a quien no puede llamar, no hay botones de llamada (la base frena igual).
  const restringidos = useContactosRestringidos();
  const devolver = useDevolverLlamada(!isGroup && !llamar && otherUserId !== user?.id ? otherUserId : null);
  const funcionLlamar = puedeIniciarDesdeElChat({ esGrupo: isGroup, llamar, llamarGrupo, devolver });
  // Sin la opción (ni llamada por devolver), no hay botones de llamar.
  const puedeLlamar = funcionLlamar && (isGroup || !otherUserId || !restringidos.has(otherUserId));
  const otherProfile = otherUserId ? profiles[otherUserId] : null;
  const online = otherUserId ? isOnline(otherUserId) : false;
  const status = otherUserId ? getStatus(otherUserId) : null;
  const colorPersonal = otherUserId ? getStatusColorPersonal(otherUserId) : null;
  // Estado personalizado de la otra persona (texto libre): si lo tiene, manda sobre
  // la etiqueta fija ("Disponible"/"Ausente"), como en Google Chat.
  const statusText = otherUserId ? getStatusText(otherUserId) : "";
  // «últ. vez hoy 10:42»: solo si la Posición de esa persona lo muestra (la base decide).
  const { data: ultimaVez } = useUltimaVezDe(!isGroup && otherUserId !== user?.id ? otherUserId : null, !online);

  const typingNames = typingUsers
    .map(id => profiles[id]?.full_name?.split(" ")[0] || t("messenger.header.alguien"))
    .join(", ");

  const onlineCount = isGroup
    ? conversation.participants.filter(p => isOnline(p.user_id)).length
    : 0;

  const subtitle = typingNames
    ? (typingUsers.length > 1
        ? t("messenger.header.estanEscribiendo", { nombres: typingNames })
        : t("messenger.header.estaEscribiendo", { nombres: typingNames }))
    : isGroup
      ? (canSeeMembers
          ? (onlineCount > 0
              ? t("messenger.header.miembrosEnLinea", { n: conversation.participants.length, online: onlineCount })
              : t("messenger.header.miembros", { n: conversation.participants.length }))
          : t("messenger.header.grupo"))
      : statusText
        ? statusText
        : online
          ? getStatusLabel(status, online, t)
          : ultimaVez
            ? textoUltimaVez(ultimaVez, t, language === "en" ? "en-US" : "es")
            : t("messenger.status.desconectado");

  const avatarUrl = isGroup
    ? conversation.avatar_url
    : otherProfile?.avatar_url;

  const handleGroupAvatarChange = async (url: string) => {
    const { error } = await supabase
      .from("chat_conversations")
      .update({ avatar_url: url })
      .eq("id", conversation.id);
    if (error) {
      toast.error(t("messenger.header.errorAvatarGrupo"));
    } else {
      onAvatarChanged?.();
    }
  };

  const handleProfileAvatarChange = async (url: string) => {
    if (!user) return;
    const { error } = await supabase
      .from("profiles")
      .update({ avatar_url: url })
      .eq("id", user.id);
    if (error) {
      toast.error(t("messenger.header.errorTuAvatar"));
    } else {
      onAvatarChanged?.();
    }
  };

  return (
    // Barra del chat: plana, separada de los mensajes con la línea fina (estética de
    // Cowork, 29/11/2026). Todos los botones miden 36 px.
    // pt-safe en el teléfono (02/12/2026): con el chat abierto la barra de arriba de Maven
    // se esconde y este encabezado queda pegado al borde: sin el margen del notch, el
    // nombre quedaba debajo de la hora del iPhone (app y PWA instalada). En la
    // computadora el margen es 0.
    <div className={cn("shrink-0 border-b pt-safe md:pt-0", LINEA)}>
      <div className="flex min-h-[60px] items-center gap-3 px-3 sm:px-4 py-2.5">
        <Button variant="ghost" size="icon" aria-label={t("messenger.header.volverALista")} title={t("messenger.header.volverALista")} className={cn(BOTON_BARRA, "md:hidden")} onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
        </Button>

        {/* Volver al grupo desde el que se clickeó la mención (también en desktop). */}
        {returnTo && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("messenger.header.volverA", { name: returnTo.name })}
            title={t("messenger.header.volverA", { name: returnTo.name })}
            className={cn(BOTON_BARRA, "text-primary hover:text-primary")}
            onClick={returnTo.onBack}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}

        <div className="relative">
          {isGroup && canEditInfo ? (
            <AvatarUpload
              currentUrl={avatarUrl}
              displayName={conversation.displayName}
              onAvatarChanged={handleGroupAvatarChange}
              size="sm"
              isGroup
              editable
            />
          ) : !isGroup && otherUserId && otherUserId !== user?.id ? (
            // Avatar de la otra persona: click → abre su ficha de Karma Points.
            <button
              type="button"
              onClick={() => onOpenProfile?.(otherUserId)}
              title={t("messenger.header.verFicha")}
              className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <AvatarUpload
                currentUrl={avatarUrl}
                seed={otherProfile?.avatar_seed}
                displayName={conversation.displayName}
                onAvatarChanged={handleProfileAvatarChange}
                size="sm"
                editable={false}
              />
            </button>
          ) : !isGroup ? (
            <AvatarUpload
              currentUrl={avatarUrl}
              seed={otherProfile?.avatar_seed}
              displayName={conversation.displayName}
              onAvatarChanged={handleProfileAvatarChange}
              size="sm"
              editable={otherUserId === user?.id || !otherUserId}
            />
          ) : (
            /* Avatar de GRUPO (miembro sin admin): conserva su estilo actual, no es una persona */
            <Avatar className="h-9 w-9 shrink-0">
              {avatarUrl && <AvatarImage src={avatarUrl} alt={conversation.displayName} className="object-cover" />}
              <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                {getInitials(conversation.displayName)}
              </AvatarFallback>
            </Avatar>
          )}
          {!isGroup && (
            <span className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card z-10",
              getStatusColor(status, online, colorPersonal)
            )} />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {editingName ? (
            <div className="flex items-center gap-1.5">
              <input
                ref={nameInputRef}
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); saveRename(); }
                  if (e.key === "Escape") { e.preventDefault(); cancelRename(); }
                }}
                onBlur={saveRename}
                maxLength={60}
                className="flex-1 min-w-0 bg-transparent border-b border-primary/50 text-sm font-semibold text-foreground outline-none py-0.5"
              />
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={saveRename} className="shrink-0 text-primary hover:opacity-80" aria-label={t("messenger.header.guardarNombre")}>
                <Check className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <p
                className={cn("font-display font-semibold text-[15px] text-foreground truncate leading-tight", (nameOpensPanel || onToggleInfo) && "cursor-pointer hover:underline")}
                onClick={nameOpensPanel ? onOpenGroupMembers : onToggleInfo}
                title={nameOpensPanel ? t("messenger.header.verConfigGrupo") : onToggleInfo ? t("messenger.ficha.ver") : conversation.displayName}
              >
                {conversation.displayName}
              </p>
              {isGroup && canEditInfo && (
                <button type="button" onClick={startRename} className="shrink-0 text-muted-foreground hover:text-primary transition-colors max-md:hidden" title={t("messenger.header.editarNombre")} aria-label={t("messenger.header.editarNombreGrupo")}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          {subtitle && (
            <p className={cn(
              "text-xs leading-tight mt-0.5 truncate",
              typingNames ? "text-primary animate-pulse" : online ? "text-success" : "text-muted-foreground"
            )}>
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Llamada de voz (sin cámara) y videollamada, como en Skype. */}
          {puedeLlamar && (
            <>
              <Button variant="ghost" size="icon" className={BOTON_BARRA} onClick={() => onStartVideoCall(conversation, "audio")} title={!llamar && !isGroup ? t("messenger.llamada.devolver") : t("messenger.header.llamadaDeVoz")} aria-label={t("messenger.header.llamadaDeVoz")}>
                <Phone className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className={BOTON_BARRA} onClick={() => onStartVideoCall(conversation, "video")} title={t("messenger.header.videollamada")} aria-label={t("messenger.header.videollamada")}>
                <Video className="h-4 w-4" />
              </Button>
            </>
          )}
          {onToggleInfo && (
            <Button variant="ghost" size="icon" onClick={onToggleInfo}
              className={cn(BOTON_BARRA, "hidden lg:inline-flex", infoAbierta && "bg-foreground/[0.07] text-foreground")}
              title={t("messenger.ficha.ver")} aria-label={t("messenger.ficha.ver")} aria-pressed={!!infoAbierta}>
              <PanelRight className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="ghost" size="icon" className={BOTON_BARRA}
            onClick={onSearchToggle}
            title={t("common.search")}
            aria-label={t("common.search")}
          >
            <Search className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t("messenger.header.masOpciones")} title={t("messenger.header.masOpciones")} className={BOTON_BARRA}>
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-panel">
              {onTogglePin && (
                <DropdownMenuItem onClick={onTogglePin}>
                  {isPinned ? <PinOff className="h-3.5 w-3.5 mr-2" /> : <Pin className="h-3.5 w-3.5 mr-2" />}
                  {isPinned ? t("messenger.sidebar.desanclar") : t("messenger.sidebar.anclar")}
                </DropdownMenuItem>
              )}
              {onArchive && (
                <DropdownMenuItem onClick={onArchive}>
                  <Archive className="h-3.5 w-3.5 mr-2" /> {t("messenger.sidebar.archivar")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenSharedFiles}>
                <FileText className="h-3.5 w-3.5 mr-2" /> {t("messenger.header.archivosCompartidos")}
              </DropdownMenuItem>
              {isGroup && isAdmin && onOpenGroupMembers && (
                <DropdownMenuItem onClick={onOpenGroupMembers}>
                  <Settings className="h-3.5 w-3.5 mr-2" /> {t("messenger.header.configGrupo")}
                </DropdownMenuItem>
              )}
              {isGroup && canSeeMembers && onOpenGroupMembers && (
                <DropdownMenuItem onClick={onOpenGroupMembers}>
                  <Users className="h-3.5 w-3.5 mr-2" /> {t("messenger.header.miembrosDelGrupo")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={onOpenNotificationSettings}>
                <Bell className="h-3.5 w-3.5 mr-2" /> {t("messenger.header.notificaciones")}
              </DropdownMenuItem>
              {/* Reportar y bloquear en un privado (exigencia de la App Store). */}
              {!isGroup && otherUserId && otherUserId !== user?.id && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => abrirReporte({ userId: otherUserId, nombre: otherProfile?.full_name ?? "" })}>
                    <Flag className="h-3.5 w-3.5 mr-2" /> {t("messenger.moderar.reportarPersona", { name: otherProfile?.full_name ?? "" })}
                  </DropdownMenuItem>
                  {bloqueados.has(otherUserId) ? (
                    <DropdownMenuItem onClick={() => cambiarBloqueo.mutate({ userId: otherUserId, bloquear: false })}>
                      <Ban className="h-3.5 w-3.5 mr-2" /> {t("messenger.moderar.desbloquear", { name: otherProfile?.full_name ?? "" })}
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem className="text-destructive" onClick={() => abrirBloqueo({ userId: otherUserId, nombre: otherProfile?.full_name ?? "" })}>
                      <Ban className="h-3.5 w-3.5 mr-2" /> {t("messenger.moderar.bloquear", { name: otherProfile?.full_name ?? "" })}
                    </DropdownMenuItem>
                  )}
                </>
              )}
              {canDelete && onDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={onDelete}
                    className="text-destructive focus:text-destructive focus:bg-destructive/10"
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-2" /> {isGroup ? t("messenger.sidebar.eliminarGrupo") : t("messenger.sidebar.eliminarChat")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {/* Franja fina de "reconectando" cuando el realtime se cae (cubre esta vista
          y la ventanita del muelle, que comparten este encabezado). */}
      <BannerReconectando />
    </div>
  );
}
