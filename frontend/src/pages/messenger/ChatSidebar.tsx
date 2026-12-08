import InstalarMaven from "@/components/pwa/InstalarMaven";
import { esTactil } from "@/lib/plataformaPwa";
import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { Search, Pin, PinOff, GripVertical, Home, AtSign, Star, Mail, MailOpen, ChevronDown, ChevronRight, ChevronsUpDown, ChevronsDownUp, X, User, MessageSquare, Archive, MoreVertical, Trash2, Bell, BellOff, Plus, Pencil, SquarePen } from "lucide-react";
import type { MensajeDestacado } from "@/hooks/useExtrasDelChat";
import { resumenDeMensaje } from "./components/BarraDeFijados";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";
import { BotonSilenciarCanal } from "@/components/BotonSilenciarCanal";
import { useGlobalSearch, type GlobalSearchResult } from "@/hooks/useGlobalSearch";
import { formatDistanceToNow } from "date-fns";
import { useFormato } from "@/hooks/useFormato";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConversationWithDetails } from "./types";
import { formatTime, truncate, getMessagePreview } from "./preview";
import VistoEnLaLista from "./components/VistoEnLaLista";
import { cn } from "@/lib/utils";
import { useOnlinePresence } from "@/hooks/useOnlinePresence";
import { useIsMobile } from "@/hooks/use-mobile";
import { useAuth } from "@/hooks/useAuth";
import { useUserRole } from "@/hooks/useUserRole";
import StatusPicker, { getStatusColor } from "./components/StatusPicker";
import DeleteChatDialog from "./components/DeleteChatDialog";
import EtiquetaApi from "./components/EtiquetaApi";
import { useMentionedConversations } from "@/hooks/useMentionedConversations";
import { getDraft, getDraftAttachmentCount } from "./drafts";
import { BOTON_BARRA, LINEA } from "./estetica";
import { useTypingInbox } from "@/hooks/useTypingInbox";

interface ChatSidebarProps {
  conversations: ConversationWithDetails[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onSelectContact: (userId: string) => void;
  onDeleteChat: (chatId: string) => Promise<boolean>;
  loading: boolean;
  profiles: Record<string, import("./types").UserProfile>;
  isPinned: (id: string) => boolean;
  onTogglePin: (id: string) => void;
  pinnedOrder: string[];
  onReorderPinned: (orderedIds: string[]) => void;
  isArchived: (id: string) => boolean;
  onToggleArchive: (id: string) => void;
  onToggleMute: (id: string, muted: boolean) => void;
  onMarkRead: (id: string) => void;
  onMarkUnread: (id: string) => Promise<"ok" | "sin-mensajes" | "error">;
  /** Mis mensajes destacados ⭐ (todos los chats) y cómo ir a uno. */
  destacados?: MensajeDestacado[];
  onAbrirMensaje?: (conversationId: string, messageId: string) => void;
}


/** La gente que coincide con la búsqueda y con la que NO hay chat todavía
 *  (sin tildes ni mayúsculas, por cualquier parte del nombre). Hasta 20. */
export function personasQueCoinciden<P extends { id: string; full_name?: string | null }>(
  gente: P[], busqueda: string, conChat: Set<string>,
): P[] {
  const limpiar = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const q = limpiar(busqueda);
  if (!q) return [];
  return gente.filter((p) => !conChat.has(p.id) && limpiar(p.full_name || "").includes(q)).slice(0, 50);
}

export default function ChatSidebar({
  conversations, activeChatId, onSelectChat, onNewChat,
  onSelectContact, onDeleteChat, loading, profiles,
  isPinned, onTogglePin, pinnedOrder, onReorderPinned, isArchived, onToggleArchive, onToggleMute, onMarkRead, onMarkUnread,
  destacados = [], onAbrirMensaje,
}: ChatSidebarProps) {
  const { user } = useAuth();
  const { isAdmin } = useUserRole();
  const f = useFormato();
  const { t } = useLanguage();
  const { isOnline, getStatus, getStatusColorPersonal } = useOnlinePresence();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");
  const { results: globalResults, searching: globalSearching, search: globalSearch, clearResults: clearGlobalResults } = useGlobalSearch();

  useEffect(() => {
    if (search.trim().length >= 2) {
      globalSearch(search);
    } else {
      clearGlobalResults();
    }
  }, [search, globalSearch, clearGlobalResults]);
  const [deleteTarget, setDeleteTarget] = useState<ConversationWithDetails | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [draggingChatId, setDraggingChatId] = useState<string | null>(null);
  const [dmExpanded, setDmExpanded] = useState(true);
  const [groupsExpanded, setGroupsExpanded] = useState(true);

  const currentUserName = user ? profiles[user.id]?.full_name : null;

  const convIds = useMemo(() => conversations.map(c => c.id), [conversations]);
  const { mentionedIds } = useMentionedConversations(currentUserName, convIds);

  const filtered = useMemo(() => {
    return conversations.filter(c => {
      const matchesSearch = c.displayName.toLowerCase().includes(search.toLowerCase());
      // BUSCANDO, COMO WHATSAPP (30/11/2026): se busca en todos los chats, sin
      // importar la pestaña (archivados incluidos).
      if (search.trim()) return matchesSearch;
      // Tab "Archivados": muestra SOLO los archivados.
      if (tab === "archived") return matchesSearch && isArchived(c.id);
      // En cualquier otro tab, los archivados viven aparte (en su propio tab).
      if (isArchived(c.id)) return false;
      if (tab === "unread") return matchesSearch && c.unreadCount > 0;
      if (tab === "groups") return matchesSearch && c.type === "group";
      if (tab === "pinned") return matchesSearch && isPinned(c.id);
      if (tab === "mentions") return matchesSearch && mentionedIds.has(c.id);
      return matchesSearch;
    });
  }, [conversations, search, tab, isPinned, mentionedIds, isArchived]);

  const sorted = useMemo(() => {
    const pinRank = (id: string) => {
      const i = pinnedOrder.indexOf(id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    return [...filtered].sort((a, b) => {
      const aPinned = isPinned(a.id) ? 1 : 0;
      const bPinned = isPinned(b.id) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      // Fijados: por el orden manual (position). Normales: se mantiene el orden de
      // `filtered` (recencia) devolviendo 0 (sort estable).
      if (aPinned && bPinned) return pinRank(a.id) - pinRank(b.id);
      return 0;
    });
  }, [filtered, isPinned, pinnedOrder]);

  // Organización estilo Google Chat: los DMs y los grupos viven en secciones
  // separadas (antes iban mezclados y los grupos además tenían "Espacios").
  const sortedDirect = useMemo(() => sorted.filter(c => c.type !== "group"), [sorted]);

  // "Mensajes directos" muestra como mucho 10 (estilo Google Chat): con 25+
  // DMs la lista se hacía interminable y Grupos/Contactos quedaban a tres
  // scrolls de distancia. Reglas para que nada se PIERDA al recortar:
  //   · buscando, se muestran todos los resultados (recortar una búsqueda es mentir);
  //   · el chat ABIERTO nunca se esconde, esté donde esté en la lista;
  //   · el renglón "Mostrar todo" avisa cuántos quedan ocultos y cuántos de
  //     esos tienen no leídos — así un mensaje nuevo en el DM nº 14 no pasa
  //     desapercibido.
  // EN EL TELÉFONO, COMO WHATSAPP (dueño, 08/12/2026: «la mensajería no se siente tipo
  // WhatsApp en el teléfono»): título grande «Chats», los filtros en UNA fila que se
  // desliza, y una sola lista (directos y grupos juntos, por lo más reciente; los
  // fijados arriba) sin títulos de sección. En la computadora no cambia nada.
  const esTelefono = useIsMobile();
  const DM_VISIBLES = 10;
  const [dmMostrarTodos, setDmMostrarTodos] = useState(false);
  const dmRecorte = useMemo(() => {
    const recortar = !search.trim() && !dmMostrarTodos && sortedDirect.length > DM_VISIBLES;
    if (!recortar) return { visibles: sortedDirect, ocultos: [] as ConversationWithDetails[] };
    const visibles = sortedDirect.slice(0, DM_VISIBLES);
    const activoOculto = activeChatId ? sortedDirect.slice(DM_VISIBLES).find(c => c.id === activeChatId) : undefined;
    if (activoOculto) visibles.push(activoOculto);
    const ocultos = sortedDirect.slice(DM_VISIBLES).filter(c => c.id !== activoOculto?.id);
    return { visibles, ocultos };
  }, [sortedDirect, search, dmMostrarTodos, activeChatId]);
  const dmOcultosNoLeidos = useMemo(() => dmRecorte.ocultos.filter(c => c.unreadCount > 0).length, [dmRecorte.ocultos]);
  const sortedGroups = useMemo(() => sorted.filter(c => c.type === "group"), [sorted]);

  // Cuenta CONVERSACIONES, no mensajes: el chip filtra conversaciones, y así el
  // número coincide con el del icono del topbar y con las filas que quedan al
  // activarlo. El desglose por mensajes está en el badge de cada fila.
  const unreadTotal = useMemo(() => conversations.filter((c) => c.unreadCount > 0).length, [conversations]);
  const archivedCount = useMemo(() => conversations.filter(c => isArchived(c.id)).length, [conversations, isArchived]);

  const contacts = useMemo(() => {
    return Object.values(profiles)
      .filter(p => p.id !== user?.id)
      .sort((a, b) => {
        const aOn = isOnline(a.id);
        const bOn = isOnline(b.id);
        if (aOn && !bOn) return -1;
        if (!aOn && bOn) return 1;
        return (a.full_name || "").localeCompare(b.full_name || "");
      });
  }, [profiles, user?.id, isOnline]);


  // UN SOLO BUSCADOR (Alvaro, 18/11/2026: «search all chats y el + es pendejada
  // tener dos»). Buscando, además de los chats aparece la GENTE con la que
  // nunca has hablado: tocarla abre el chat nuevo, como hacía «Nuevo mensaje».
  // Quien ya tiene chat contigo sale arriba, en sus chats, no dos veces.
  const conChatDirecto = useMemo(() => {
    const ids = new Set<string>();
    for (const c of conversations) {
      if (c.type === "group") continue;
      for (const p of c.participants ?? []) if (p.user_id !== user?.id) ids.add(p.user_id);
    }
    return ids;
  }, [conversations, user?.id]);
  const personasNuevas = useMemo(
    () => personasQueCoinciden(contacts, search, conChatDirecto),
    [contacts, search, conChatDirecto],
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    await onDeleteChat(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
  };

  const handleDragStart = (e: React.DragEvent, convId: string) => {
    e.dataTransfer.setData("conversationId", convId);
    e.dataTransfer.effectAllowed = "move";
    setDraggingChatId(convId);
  };

  const handleDragEnd = () => {
    setDraggingChatId(null);
  };

  // ¿lo que se está arrastrando es un chat fijado? (habilita el reorden entre fijados)
  const draggedIsPinned = draggingChatId ? isPinned(draggingChatId) : false;

  // Soltar un fijado sobre otro fijado → mover el arrastrado a la posición del destino.
  const handleReorderDrop = (targetId: string) => {
    const dragged = draggingChatId;
    if (!dragged || dragged === targetId) return;
    if (!isPinned(dragged) || !isPinned(targetId)) return;
    const order = pinnedOrder.filter(id => id !== dragged);
    const to = order.indexOf(targetId);
    if (to === -1) return;
    order.splice(to, 0, dragged);
    onReorderPinned(order);
  };

  return (
    // Primer panel de la tarjeta del Messenger: sin vidrio ni borde propios (la
    // tarjeta y su línea fina los ponen), como la lista del Correo.
    <div className="relative flex flex-col h-full overflow-hidden">
      {esTelefono && (
        <button type="button" onClick={onNewChat}
          title={t("messenger.newChat.nuevoChat")} aria-label={t("messenger.newChat.nuevoChat")}
          className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-black/30 transition-transform active:scale-95">
          <SquarePen className="h-6 w-6" />
        </button>
      )}
      {/* Arriba: tu estado, el sonido del Messenger y el buscador, separados de la
          lista con la línea fina. Todos los controles miden lo mismo (36 px). */}
      <div className={cn("shrink-0 space-y-2.5 border-b px-3 pb-3 pt-3 max-md:border-b-0 max-md:pb-1", LINEA)}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {esTelefono
              ? <h1 className="truncate pl-1 font-display text-[26px] font-bold leading-none tracking-tight">{t("messenger.buscar.chats")}</h1>
              : <StatusPicker />}
          </div>
          <div className="flex items-center gap-1">
            {esTelefono && <StatusPicker />}
            <BotonSilenciarCanal channel="messenger" className={BOTON_BARRA} />
            {/* «Nuevo chat», como el lápiz de WhatsApp: toda la empresa A–Z y «Nuevo grupo».
                En el teléfono es el botón redondo de abajo (decidido 08/12/2026). */}
            <Button variant="ghost" size="icon" onClick={onNewChat} className={cn(BOTON_BARRA, "max-md:hidden")}
              title={t("messenger.newChat.nuevoChat")} aria-label={t("messenger.newChat.nuevoChat")}>
              <SquarePen className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* El buscador, en píldora como el del Correo. */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t("messenger.sidebar.buscarChatsOPersonas")}
            className="h-10 rounded-full border-border/60 bg-background/40 pl-10 pr-9 text-sm focus-visible:ring-1 focus-visible:ring-primary/30 md:h-9 max-md:border-transparent max-md:bg-foreground/[0.06] max-md:text-base"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label={t("common.clearSearch")}
              title={t("common.clearSearch")}
              className="absolute right-1.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* [&_[data-radix-scroll-area-viewport]>div]: Radix envuelve el contenido en un div
          display:table; min-width:100% que crece más que el viewport (nombres largos, URLs)
          y se comía el borde derecho (timestamps, badge de no-leídos). Forzarlo a block lo
          clampa al ancho del viewport y deja que truncate/min-w-0 funcionen. */}
      <ScrollArea className="flex-1 [&_[data-radix-scroll-area-viewport]>div]:!block">
        <div className="pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] max-md:pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
          {/* Solo en teléfono y solo si Maven no está instalada; en iPhone el push
              de mensajes no existe sin instalarla. Se puede posponer 7 días. */}
          <InstalarMaven variante="banner" className="mx-3 mb-2" />
          {/* Quick access section (escondida mientras se busca, como WhatsApp) */}
          {(() => {
            if (search.trim()) return null;
            const fichas = (
            <div className={cn("flex gap-1.5 px-3 pb-2", esTelefono ? "overflow-x-auto pt-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "flex-wrap")}>
              {[
                { key: "all", icon: Home, label: t("common.all"), badge: 0, canBadge: false },
                { key: "unread", icon: Mail, label: t("messenger.sidebar.noLeidos"), badge: unreadTotal, canBadge: true },
                ...(esTelefono ? [{ key: "groups", icon: Home, label: t("messenger.sidebar.grupos"), badge: 0, canBadge: false }] : []),
                { key: "mentions", icon: AtSign, label: t("messenger.sidebar.menciones"), badge: mentionedIds.size, canBadge: true },
                { key: "pinned", icon: Pin, label: t("messenger.sidebar.fijados"), badge: 0, canBadge: false },
                { key: "starred", icon: Star, label: t("messenger.extras.destacados"), badge: 0, canBadge: false },
                { key: "archived", icon: Archive, label: t("messenger.sidebar.archivados"), badge: archivedCount, canBadge: true },
              ].map(item => {
                const isActive = tab === item.key;
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    aria-pressed={isActive}
                    className={cn(
                      // Fichas en píldora de 32 px, como las de Cowork: la elegida, rellena.
                      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors max-md:h-9 max-md:px-3.5 max-md:text-[13px]",
                      isActive
                        ? "border-transparent bg-primary/[0.12] text-foreground max-md:bg-primary/20 max-md:text-primary"
                        : "border-border/70 text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground dark:border-white/[0.1] max-md:border-transparent max-md:bg-foreground/[0.06] max-md:dark:border-transparent"
                    )}
                  >
                    {/* En el teléfono las fichas van solo con la palabra, como en WhatsApp. */}
                    <Icon className="h-3.5 w-3.5 shrink-0 max-md:hidden" />
                    <span className="truncate">{item.label}</span>
                    {/* El hueco del badge se reserva SIEMPRE en los chips que pueden tenerlo
                        (invisible cuando es 0). El conteo de Menciones llega async unos
                        segundos después de montar (useMentionedConversations hace sus
                        propias consultas): si el badge aparecía de golpe, el chip se
                        ensanchaba y toda la fila flex-wrap se reacomodaba. */}
                    {item.canBadge && (
                      <Badge className={cn(
                        "h-4 min-w-4 px-1 text-[9px] bg-primary text-primary-foreground rounded-full font-bold",
                        // En el teléfono el hueco no se reserva: la fila se desliza, no se reacomoda.
                        item.badge === 0 && "invisible max-md:hidden",
                      )}>
                        {item.badge > 99 ? "99+" : item.badge > 0 ? item.badge : 0}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
            );
            // Teléfono: la fila de filtros sola, sin el título «Acceso rápido».
            return esTelefono ? fichas : <CollapsibleSection label={t("messenger.sidebar.accesoRapido")} defaultOpen>{fichas}</CollapsibleSection>;
          })()}

          {/* Secciones de conversaciones — estilo Google Chat: "Mensajes directos"
              y después "Grupos". En el tab Archivados va una sola sección combinada. */}
          {(() => {
            // Sección vacía: una línea chica alineada con las filas (antes un texto
            // suelto centrado que quedaba huérfano encima de «Grupos»).
            const renderConvs = (items: ConversationWithDetails[], emptyText: string) =>
              items.length === 0 ? (
                <p className="px-3 pb-2 pt-0.5 text-xs text-muted-foreground/80">{search ? t("common.noResultsShort") : emptyText}</p>
              ) : (
                items.map(conv => (
                  <ConversationItem
                    key={conv.id}
                    conversation={conv}
                    isActive={conv.id === activeChatId}
                    onClick={() => onSelectChat(conv.id)}
                    onDelete={() => setDeleteTarget(conv)}
                    isPinned={isPinned(conv.id)}
                    onTogglePin={() => onTogglePin(conv.id)}
                    onArchive={() => onToggleArchive(conv.id)}
                    isArchivedChat={isArchived(conv.id)}
                    onToggleMute={onToggleMute}
                    onMarkRead={() => onMarkRead(conv.id)}
                    onMarkUnread={() => onMarkUnread(conv.id)}
                    onDragStart={(e) => handleDragStart(e, conv.id)}
                    onDragEnd={handleDragEnd}
                    canReorderDrop={draggedIsPinned && isPinned(conv.id)}
                    onReorderDrop={() => handleReorderDrop(conv.id)}
                    isSystemAdmin={isAdmin}
                  />
                ))
              );

            // Encabezado de sección: etiqueta chica y apagada con su número al lado,
            // plegable como antes. `accion` = una píldora chica a la derecha.
            const sectionHeader = (label: string, count: number, expanded: boolean, toggle: () => void, accion?: React.ReactNode) => (
              <div className="flex items-center gap-1 pr-1">
                <button
                  type="button"
                  onClick={toggle}
                  aria-expanded={expanded}
                  className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{label}</span>
                  {count > 0 && (
                    <span className="tabular-nums text-muted-foreground/60">{count}</span>
                  )}
                </button>
                {accion}
              </div>
            );

            // BUSCANDO: un solo bloque «Chats» (directos y grupos, por recientes).
            if (search.trim()) {
              return (
                <div className="mt-1 px-2">
                  <p className="px-2 py-2 text-[11px] font-medium text-muted-foreground">{t("messenger.buscar.chats")}</p>
                  {renderConvs(sorted, "")}
                </div>
              );
            }
            // DESTACADOS ⭐ (como WhatsApp): los mensajes que marqué, de todos los chats.
            if (tab === "starred") {
              const nombreDelChat = (id: string) => conversations.find((c) => c.id === id)?.displayName ?? "—";
              return (
                <div className="mt-1 px-2">
                  <p className="px-2 py-2 text-[11px] font-medium text-muted-foreground">{t("messenger.extras.destacados")}</p>
                  {destacados.length === 0 ? (
                    <p className="px-3 py-6 text-center text-xs text-muted-foreground">{t("messenger.extras.sinDestacados")}</p>
                  ) : destacados.map((d) => (
                    <button key={d.message_id} type="button"
                      onClick={() => onAbrirMensaje?.(d.conversation_id, d.message_id)}
                      className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-foreground/[0.04]">
                      <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-current text-warning" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold">{nombreDelChat(d.conversation_id)}</span>
                          <span className="shrink-0 text-[10px] text-muted-foreground">{new Date(d.enviado_at).toLocaleDateString(f.intl(), { day: "numeric", month: "short" })}</span>
                        </span>
                        <span className="line-clamp-2 text-xs text-muted-foreground">
                          <span className="text-foreground/70">{profiles[d.sender_id]?.full_name?.split(" ")[0] ?? ""}: </span>
                          {resumenDeMensaje(d, t)}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              );
            }
            if (tab === "archived") {
              return (
                <div className="mt-1 px-2">
                  {sectionHeader(t("messenger.sidebar.archivados"), sorted.length, dmExpanded, () => setDmExpanded(!dmExpanded))}
                  {dmExpanded && renderConvs(sorted, t("messenger.sidebar.sinArchivados"))}
                </div>
              );
            }
            if (esTelefono) {
              return <div className="px-1.5">{renderConvs(sorted, t("messenger.sidebar.iniciaConversacion"))}</div>;
            }
            return (
              <>
                <div className="mt-1 px-2">
                  {sectionHeader(
                    t("messenger.sidebar.mensajesDirectos"), sortedDirect.length, dmExpanded, () => setDmExpanded(!dmExpanded),
                    // Sin directos todavía: «Inicia una conversación» pasa a ser una
                    // píldora chica junto al título, que abre «Nuevo mensaje».
                    sortedDirect.length === 0 && !search.trim() && tab === "all" ? (
                      <button
                        type="button"
                        onClick={onNewChat}
                        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-border/70 px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground dark:border-white/[0.1]"
                      >
                        <Plus className="h-3 w-3" />
                        {t("messenger.sidebar.nuevoMensaje")}
                      </button>
                    ) : undefined,
                  )}
                  {dmExpanded && (sortedDirect.length > 0 || search.trim() || tab !== "all") && renderConvs(dmRecorte.visibles, t("messenger.sidebar.iniciaConversacion"))}
                  {/* Renglón "Mostrar todo / Mostrar menos", alineado como un chat
                      más (el ícono ocupa la columna del avatar). */}
                  {dmExpanded && !search.trim() && sortedDirect.length > DM_VISIBLES && (
                    <button
                      type="button"
                      onClick={() => setDmMostrarTodos(v => !v)}
                      className="w-full flex items-center gap-3 px-3 py-2 rounded-panel text-left text-[13px] text-muted-foreground [@media(hover:hover)]:hover:bg-foreground/[0.04] hover:text-foreground transition-colors"
                    >
                      <span className="h-10 w-10 rounded-full bg-foreground/[0.05] flex items-center justify-center shrink-0">
                        {dmMostrarTodos ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
                      </span>
                      <span className="flex-1 min-w-0 truncate">
                        {dmMostrarTodos ? t("messenger.sidebar.mostrarMenos") : t("messenger.sidebar.mostrarTodo", { n: dmRecorte.ocultos.length })}
                      </span>
                      {!dmMostrarTodos && dmOcultosNoLeidos > 0 && (
                        <Badge className="h-5 min-w-5 justify-center px-1 text-[11px] tabular-nums bg-primary text-primary-foreground rounded-full shrink-0 font-semibold hover:bg-primary" title={t("messenger.sidebar.ocultosSinLeer", { n: dmOcultosNoLeidos })}>
                          {dmOcultosNoLeidos}
                        </Badge>
                      )}
                    </button>
                  )}
                </div>
                <div className="mt-1 px-2">
                  {sectionHeader(t("messenger.sidebar.grupos"), sortedGroups.length, groupsExpanded, () => setGroupsExpanded(!groupsExpanded))}
                  {groupsExpanded && renderConvs(sortedGroups, t("messenger.sidebar.sinGrupos"))}
                </div>
              </>
            );
          })()}

          {/* Gente con la que nunca has hablado, que coincide con la búsqueda. */}
          {search.trim() && personasNuevas.length > 0 && (
            <div className="mt-1 px-2">
              <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-muted-foreground">
                <User className="h-3.5 w-3.5" />
                <span>{t("messenger.buscar.contactos")}</span>
              </div>
              {personasNuevas.map((p) => {
                const online = isOnline(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => { onSelectContact(p.id); setSearch(""); }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-1.5 min-h-[40px] rounded-panel text-left [@media(hover:hover)]:hover:bg-foreground/[0.04] transition-colors"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar name={p.full_name || "?"} src={p.avatar_url} seed={p.avatar_seed} size="sm" className="h-7 w-7" />
                      <span className={cn(
                        "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-[1.5px] border-card",
                        getStatusColor(getStatus(p.id), online, getStatusColorPersonal(p.id)),
                      )} />
                    </div>
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground" title={p.full_name || undefined}>{p.full_name || t("messenger.sidebar.sinNombre")}</span>
                    <span className="shrink-0 text-[11px] text-primary">{t("messenger.sidebar.escribirle")}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Global message search results */}
          {search.trim().length >= 2 && (
            <div className="mt-1 px-2">
              <div className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-muted-foreground">
                <Search className="h-3.5 w-3.5" />
                <span>{t("messenger.sidebar.resultadosEnMensajes")}</span>
              </div>
              {globalSearching && globalResults.length === 0 && (
                <div className="flex items-center justify-center gap-2 py-4">
                  <div className="h-3.5 w-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  <p className="text-[11px] text-muted-foreground">{t("messenger.sidebar.buscando")}</p>
                </div>
              )}
              {!globalSearching && globalResults.length === 0 && (
                <p className="text-[11px] text-muted-foreground px-3 py-2">{t("messenger.sidebar.noSeEncontraronMensajes")}</p>
              )}
              {(() => {
                const grouped = globalResults.reduce<Record<string, { title: string; results: GlobalSearchResult[] }>>((acc, r) => {
                  if (!acc[r.conversationId]) acc[r.conversationId] = { title: r.conversationTitle, results: [] };
                  acc[r.conversationId].results.push(r);
                  return acc;
                }, {});
                return Object.entries(grouped).map(([convId, group]) => (
                  <div key={convId} className="mb-1">
                    <div className="flex items-center gap-1.5 px-3 py-1 rounded-control bg-foreground/[0.04]">
                      <MessageSquare className="h-3 w-3 text-primary shrink-0" />
                      <span className="text-[11px] font-semibold text-foreground truncate">{group.title}</span>
                      <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[9px] rounded-full ml-auto">
                        {group.results.length}
                      </Badge>
                    </div>
                    {group.results.map((r) => (
                      <button
                        key={r.messageId}
                        onClick={() => onSelectChat(r.conversationId)}
                        className="w-full text-left px-3 py-1.5 [@media(hover:hover)]:hover:bg-foreground/[0.04] transition-colors rounded-control"
                      >
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <User className="h-3 w-3 text-muted-foreground shrink-0" />
                          <span className="text-[11px] font-medium text-foreground">{r.senderName}</span>
                    {r.esApi && <EtiquetaApi nombre={r.senderName} persona={r.personaReal} esMio={false} />}
                          <span className="text-[10px] text-muted-foreground ml-auto shrink-0">
                            {formatDistanceToNow(new Date(r.createdAt), { addSuffix: true, locale: f.fechas })}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed truncate" title={r.content}>
                          {r.content}
                        </p>
                      </button>
                    ))}
                  </div>
                ));
              })()}
            </div>
          )}

        </div>
      </ScrollArea>

      <DeleteChatDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        chatName={deleteTarget?.displayName || ""}
        isGroup={deleteTarget?.type === "group"}
        onConfirm={handleConfirmDelete}
        isLoading={deleting}
      />
    </div>
  );
}

/* ── Collapsible Section Header ── */
function CollapsibleSection({ label, defaultOpen = true, children }: { label: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center gap-1.5 px-4 pb-1.5 pt-2.5 select-none text-muted-foreground hover:text-foreground transition-colors"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <span className="text-xs font-medium">{label}</span>
      </button>
      {open && children}
    </div>
  );
}

/* ── Conversation Item — M3 ── */
function ConversationItem({ conversation, isActive, onClick, onDelete, isPinned, onTogglePin, onArchive, isArchivedChat, onToggleMute, onMarkRead, onMarkUnread, onDragStart, onDragEnd, canReorderDrop, onReorderDrop, isSystemAdmin }: {
  conversation: ConversationWithDetails;
  isActive: boolean;
  onClick: () => void;
  onDelete: () => void;
  isPinned: boolean;
  onTogglePin: () => void;
  onArchive: () => void;
  isArchivedChat: boolean;
  onToggleMute: (id: string, muted: boolean) => void;
  onMarkRead: () => void;
  onMarkUnread: () => Promise<"ok" | "sin-mensajes" | "error">;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  canReorderDrop?: boolean;
  onReorderDrop?: () => void;
  isSystemAdmin?: boolean;
}) {
  const { user } = useAuth();
  const [reorderOver, setReorderOver] = useState(false);
  const isGroup = conversation.type === "group";
  const { isOnline, getStatus, getStatusColorPersonal } = useOnlinePresence();
  const isMuted = conversation.participants.find(p => p.user_id === user?.id)?.is_muted ?? false;
  const handleToggleMute = () => onToggleMute(conversation.id, !isMuted);
  const { t, language } = useLanguage();
  const handleMarkUnread = async () => {
    const r = await onMarkUnread();
    if (r === "sin-mensajes") toast.info(t("messenger.sinMensajesQueMarcar"));
    else if (r === "error") toast.error(t("messenger.noPudeMarcarNoLeido"));
  };

  const otherParticipant = !isGroup
    ? conversation.participants.find(p => p.user_id !== user?.id)
    : null;
  const online = otherParticipant ? isOnline(otherParticipant.user_id) : false;
  const status = otherParticipant ? getStatus(otherParticipant.user_id) : null;
  const colorPersonal = otherParticipant ? getStatusColorPersonal(otherParticipant.user_id) : null;
  const hasUnread = conversation.unreadCount > 0;

  // Borrador pendiente (estilo WhatsApp): si dejaste un mensaje a medias en este
  // chat, la lista lo recuerda. En el chat activo no hace falta — lo estás viendo.
  // Un borrador que es SOLO una captura pegada también cuenta: si la lista no lo
  // mostrara, parecería que la imagen se perdió.
  const draftTexto = !isActive ? getDraft(user?.id, conversation.id) : "";
  const draftAdjuntos = !isActive ? getDraftAttachmentCount(user?.id, conversation.id) : 0;
  const draft = draftTexto.replace(/\s*\n\s*/g, " ").trim()
    || (draftAdjuntos === 1
      ? t("messenger.sidebar.borradorUnAdjunto")
      : draftAdjuntos > 1
        ? t("messenger.sidebar.borradorAdjuntos", { n: draftAdjuntos })
        : "");
  // Precedencia estilo WhatsApp: escribiendo > borrador > último mensaje. Se
  // sustituye el TEXTO del <p> que ya existe (ya trae truncate), así que no hay
  // renglón nuevo ni salto de alto ni el agujero de min-w-0 de #1602.
  const escribiendo = !!useTypingInbox().quienEscribe(conversation.id);
  const lastMsgPreview = escribiendo
    ? t("messenger.sidebar.escribiendo")
    : draft
      ? t("messenger.sidebar.borrador", { draft })
      : getMessagePreview(conversation, user?.id, t);

  // En el teléfono la fila NO es arrastrable: iOS trata el primer toque sobre un
  // elemento `draggable` como intento de arrastre y hacía falta tocar dos veces
  // para abrir el chat. Reordenar fijados es de escritorio (el agarre ya era
  // `hidden sm:block`).
  const arrastrable = !esTactil();

  // DESLIZAR EL CHAT (como WhatsApp; decidido con el dueño 08/12/2026), solo con el
  // dedo: correr la fila a la izquierda deja ver «Fijar» y «Archivar». Mantener
  // apretado sigue abriendo el menú de siempre. Un toque con la fila corrida la cierra.
  const ANCHO_ACCIONES = 152;
  const [corrido, setCorrido] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const toque = useRef<{ x: number; y: number; base: number; horizontal: boolean | null; movio: boolean } | null>(null);
  const cerrarDesliz = () => setCorrido(0);
  const gestos = arrastrable ? {} : {
    onTouchStart: (e: React.TouchEvent) => {
      const p = e.touches[0];
      toque.current = { x: p.clientX, y: p.clientY, base: corrido, horizontal: null, movio: false };
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t0 = toque.current; if (!t0) return;
      const p = e.touches[0];
      const dx = p.clientX - t0.x, dy = p.clientY - t0.y;
      if (t0.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) t0.horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
      if (!t0.horizontal) return;
      t0.movio = true;
      setArrastrando(true);
      setCorrido(Math.max(0, Math.min(ANCHO_ACCIONES, t0.base - dx)));
    },
    onTouchEnd: () => {
      const t0 = toque.current;
      setArrastrando(false);
      if (t0?.horizontal) setCorrido((c) => (c > ANCHO_ACCIONES / 2 ? ANCHO_ACCIONES : 0));
    },
  };
  const alTocar = () => {
    // El toque que termina un deslizamiento no abre el chat; con la fila corrida, la cierra.
    if (toque.current?.movio) { toque.current.movio = false; return; }
    if (corrido > 0) { cerrarDesliz(); return; }
    onClick();
  };
  const accionDeslizada = (accion: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); cerrarDesliz(); accion(); };

  return (
    <div className={cn("relative", !arrastrable && "overflow-hidden")}>
    {!arrastrable && (
      <div aria-hidden={corrido === 0} className="absolute inset-y-0 right-0 flex"
        style={{ width: ANCHO_ACCIONES, transform: `translateX(${ANCHO_ACCIONES - corrido}px)`, transition: arrastrando ? "none" : "transform 180ms ease-out" }}>
        <button type="button" tabIndex={corrido ? 0 : -1} onClick={accionDeslizada(onTogglePin)}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-foreground/15 text-[11px] font-medium text-foreground">
          {isPinned ? <PinOff className="h-5 w-5" /> : <Pin className="h-5 w-5" />}
          {isPinned ? t("messenger.extras.desfijar") : t("messenger.sidebar.fijarCorto")}
        </button>
        <button type="button" tabIndex={corrido ? 0 : -1} onClick={accionDeslizada(onArchive)}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-primary text-[11px] font-medium text-primary-foreground">
          <Archive className="h-5 w-5" />
          {isArchivedChat ? t("messenger.sidebar.desarchivar") : t("messenger.sidebar.archivar")}
        </button>
      </div>
    )}
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          draggable={arrastrable}
          onDragStart={arrastrable ? onDragStart : undefined}
          onDragEnd={arrastrable ? () => { setReorderOver(false); onDragEnd(); } : undefined}
          onDragOver={arrastrable && canReorderDrop ? (e) => { e.preventDefault(); setReorderOver(true); } : undefined}
          onDragLeave={arrastrable && canReorderDrop ? () => setReorderOver(false) : undefined}
          onDrop={arrastrable && canReorderDrop ? (e) => { e.preventDefault(); setReorderOver(false); onReorderDrop?.(); } : undefined}
          onClick={alTocar}
          {...gestos}
          style={arrastrable ? undefined : { transform: `translateX(${-corrido}px)`, transition: arrastrando ? "none" : "transform 180ms ease-out", touchAction: "pan-y" }}
          className={cn(
            // FILA PLANA sobre el panel (Alvaro, 29/11/2026: «este diseño es feo»): sin
            // bloque oscuro por fila ni el «[» que dibujaba la barra de no leído
            // alrededor de la fila redondeada. La elegida, un relleno suave; el resto
            // solo se aclara al pasar el mouse.
            "w-full flex items-center gap-3 pl-3.5 pr-2.5 py-2.5 md:py-2 rounded-panel text-left transition-colors duration-150 group relative max-md:gap-3.5 max-md:pl-2.5 max-md:active:bg-foreground/[0.06]",
            // Los :hover SOLO con mouse: en iOS, un hover que cambia algo hace que el
            // primer toque cuente como "pasar por encima" y el segundo como click.
            isActive
              ? "bg-foreground/[0.06]"
              : "[@media(hover:hover)]:hover:bg-foreground/[0.035]",
            reorderOver && "ring-2 ring-primary/60 ring-inset"
          )}
        >
          {/* No leído: una barrita de 3 px DENTRO de la fila, a la izquierda. */}
          {hasUnread && (
            <span aria-hidden className="absolute left-1 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary max-md:hidden" />
          )}
          {/* Agarre para reordenar los fijados (solo con mouse): flota en el borde y no
              le quita ancho al nombre. */}
          {isPinned && (
            <GripVertical className="absolute -left-0.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground/40 shrink-0 opacity-0 [@media(hover:hover)]:group-hover:opacity-100 transition-opacity cursor-grab" />
          )}

          {/* Avatar */}
          <div className="relative shrink-0">
            {isGroup ? (
              // Cada grupo con SU color (el mismo tono por nombre que las iniciales de
              // las personas, de la paleta de la plataforma) y sus iniciales; antes
              // todos eran el mismo círculo gris con el ícono de gente. Si el grupo
              // tiene foto, la foto.
              <UserAvatar
                name={conversation.displayName}
                src={conversation.avatar_url}
                className="h-[52px] w-[52px] md:h-10 md:w-10"
              />
            ) : (
              <UserAvatar
                name={conversation.displayName}
                src={conversation.avatar_url || otherParticipant?.profile?.avatar_url}
                seed={otherParticipant?.profile?.avatar_seed}
                className="h-[52px] w-[52px] md:h-10 md:w-10"
              />
            )}
            {!isGroup && (
              <span className={cn(
                "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card",
                getStatusColor(status, online, colorPersonal)
              )} />
            )}
          </div>

          {/* Content. En el teléfono, una línea fina entre chats que arranca en el nombre. */}
          <div className="flex-1 min-w-0 max-md:-my-2.5 max-md:border-b max-md:border-border/30 max-md:py-3.5">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span
                className={cn(
                  "text-base md:text-sm min-w-0 flex items-center gap-1",
                  // Los nombres van como se escribieron (hay grupos EN MAYÚSCULAS), así
                  // que el grupo nunca pasa de medio: en negrita pesaba demasiado.
                  hasUnread && !isGroup ? "font-semibold text-foreground" : hasUnread ? "font-medium text-foreground" : "font-medium text-foreground/85"
                )}
                title={conversation.displayName}
              >
                {isPinned && <Pin className="h-3 w-3 text-primary shrink-0 inline" />}
                <span className="truncate">{conversation.displayName}</span>
              </span>
              <span className={cn(
                // El hueco de la derecha es para el ⋮, que solo existe con mouse.
                "text-xs tabular-nums shrink-0 flex items-center gap-1 text-muted-foreground [@media(hover:hover)]:group-hover:invisible",
                // En el teléfono, la hora del chat con mensajes nuevos va del color del globo.
                hasUnread && !isMuted && "max-md:font-medium max-md:text-primary",
              )}>
                {isMuted && <BellOff className="h-3 w-3 text-muted-foreground" />}
                {formatTime(conversation.lastMessage?.created_at, t, language)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              {/* ✓ del último mensaje si es mío (como WhatsApp), pegado a la vista previa. */}
              <span className="flex min-w-0 items-center gap-1">
              {!escribiendo && !draft && <VistoEnLaLista conversation={conversation} userId={user?.id} />}
              {/* La vista previa SÍ se corta con «…»: entera en el globito del mouse. */}
              <p
                className={cn(
                  "text-sm md:text-[13px] truncate",
                  escribiendo
                    ? "text-primary"
                    : hasUnread ? "text-foreground/80" : "text-muted-foreground"
                )}
                title={lastMsgPreview}
              >
                {truncate(lastMsgPreview, 80)}
              </p>
              </span>
              {hasUnread && (
                // Globo chico del color de la marca; silenciado, gris (como WhatsApp).
                <Badge className={cn(
                  "h-5 min-w-5 justify-center rounded-full border-0 px-1 text-[11px] font-semibold tabular-nums shrink-0 max-md:h-[22px] max-md:min-w-[22px] max-md:text-xs",
                  isMuted ? "bg-muted-foreground/25 text-foreground/80 hover:bg-muted-foreground/25" : "bg-primary text-primary-foreground hover:bg-primary",
                )}>
                  {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                </Badge>
              )}
            </div>
          </div>
          {/* 3-dot menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div
                role="button"
                tabIndex={0}
                onClick={e => e.stopPropagation()}
                // En táctil este ⋮ no se dibuja (las mismas acciones están en el menú
                // de mantener presionado); con mouse aparece al pasar por encima.
                aria-label={t("messenger.header.masOpciones")}
                className="absolute top-1.5 right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:opacity-100 hover:bg-foreground/[0.08] transition-opacity z-10 [@media(hover:none)]:hidden"
              >
                <MoreVertical className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="rounded-panel">
              <DropdownMenuItem onClick={onTogglePin}>
                {isPinned ? <PinOff className="h-3.5 w-3.5 mr-2" /> : <Pin className="h-3.5 w-3.5 mr-2" />}
                {isPinned ? t("messenger.sidebar.desanclar") : t("messenger.sidebar.anclar")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onArchive}>
                <Archive className="h-3.5 w-3.5 mr-2" />
                {isArchivedChat ? t("messenger.sidebar.desarchivar") : t("messenger.sidebar.archivar")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleToggleMute}>
                {isMuted ? <Bell className="h-3.5 w-3.5 mr-2" /> : <BellOff className="h-3.5 w-3.5 mr-2" />}
                {isMuted ? t("messenger.sidebar.reactivarNotificaciones") : t("messenger.sidebar.silenciarNotificaciones")}
              </DropdownMenuItem>
              {/* Volver a dejar el chat como pendiente (Jhon, 18/09). */}
              {conversation.unreadCount > 0 ? (
                <DropdownMenuItem onClick={onMarkRead}>
                  <MailOpen className="h-3.5 w-3.5 mr-2" />
                  {t("messenger.marcarLeido")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={handleMarkUnread}>
                  <Mail className="h-3.5 w-3.5 mr-2" />
                  {t("messenger.marcarNoLeido")}
                </DropdownMenuItem>
              )}
              {(isSystemAdmin || !isGroup || conversation.participants.find(p => p.user_id === user?.id)?.role === "admin") && (
                <DropdownMenuItem
                  onClick={onDelete}
                  className="text-destructive focus:text-destructive focus:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-2" />
                  {isGroup ? t("messenger.sidebar.eliminarGrupo") : t("messenger.sidebar.eliminarChat")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="rounded-panel">
        <ContextMenuItem onClick={onTogglePin}>
          {isPinned ? <PinOff className="h-3.5 w-3.5 mr-2" /> : <Pin className="h-3.5 w-3.5 mr-2" />}
          {isPinned ? t("messenger.sidebar.desanclar") : t("messenger.sidebar.anclar")}
        </ContextMenuItem>
        <ContextMenuItem onClick={onArchive}>
          <Archive className="h-3.5 w-3.5 mr-2" />
          {isArchivedChat ? t("messenger.sidebar.desarchivar") : t("messenger.sidebar.archivar")}
        </ContextMenuItem>
        <ContextMenuItem onClick={handleToggleMute}>
          {isMuted ? <Bell className="h-3.5 w-3.5 mr-2" /> : <BellOff className="h-3.5 w-3.5 mr-2" />}
          {isMuted ? t("messenger.sidebar.reactivarNotificaciones") : t("messenger.sidebar.silenciarNotificaciones")}
        </ContextMenuItem>
        {/* En el teléfono el ⋮ no existe: mantener presionado es el único menú, así
            que también trae marcar leído / no leído (antes solo estaba en el ⋮). */}
        {conversation.unreadCount > 0 ? (
          <ContextMenuItem onClick={onMarkRead}>
            <MailOpen className="h-3.5 w-3.5 mr-2" />
            {t("messenger.marcarLeido")}
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onClick={handleMarkUnread}>
            <Mail className="h-3.5 w-3.5 mr-2" />
            {t("messenger.marcarNoLeido")}
          </ContextMenuItem>
        )}
        {(isSystemAdmin || !isGroup || conversation.participants.find(p => p.user_id === user?.id)?.role === "admin") && (
          <ContextMenuItem
            onClick={onDelete}
            className="text-destructive focus:text-destructive focus:bg-destructive/10"
          >
            <Trash2 className="h-3.5 w-3.5 mr-2" />
            {isGroup ? t("messenger.sidebar.eliminarGrupo") : t("messenger.sidebar.eliminarChat")}
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
    </div>
  );
}
