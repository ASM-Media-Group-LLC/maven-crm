import { useMemo, useState } from "react";
import { Search, PenSquare, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserAvatar } from "@/components/UserAvatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { useChatShared } from "@/hooks/ChatProvider";
import { useOnlinePresence, type UserStatus } from "@/hooks/useOnlinePresence";
import { useTypingInbox } from "@/hooks/useTypingInbox";
import { getStatusColor } from "@/pages/messenger/components/StatusPicker";
import { formatTime, truncate, getMessagePreview } from "@/pages/messenger/preview";
import VistoEnLaLista from "@/pages/messenger/components/VistoEnLaLista";
import type { ConversationWithDetails } from "@/pages/messenger/types";
import { useLanguage } from "@/hooks/useLanguage";
import type { TranslationKey } from "@/lib/i18n";

type Tab = "all" | "unread" | "groups";

/** ⚠️ DICEBEAR: el muñequito llega envuelto en el anillo degradé de
 *  UserAvatar (+4px por lado), así que mide 40px donde unas iniciales miden
 *  32 y las filas quedaban dentadas. El hueco se reserva SIEMPRE de 40 y el
 *  avatar se centra dentro, tenga muñequito o no.
 *
 *  ⚠️ El punto de presencia NO puede colgarse de este hueco: con iniciales
 *  (32px dentro de 40) quedaba 4px despegado, flotando en la esquina de la
 *  caja. Va dentro de ANCLA_AVATAR, que se ajusta al avatar real. */
const HUECO_AVATAR = "flex h-10 w-10 shrink-0 items-center justify-center";
const ANCLA_AVATAR = "relative inline-flex";

const TABS: { id: Tab; label: TranslationKey }[] = [
  { id: "all", label: "common.all" },
  { id: "unread", label: "messenger.sidebar.noLeidos" },
  { id: "groups", label: "messenger.sidebar.grupos" },
];

/**
 * El panel "Chats": buscador, pestañas y lista de conversaciones.
 *
 * Lo usan DOS sitios con el mismo aspecto: la nube del topbar (dentro de su
 * popover) y el botón de Mensajes del muelle flotante (pegado al muelle). Por
 * eso vive suelto y no dentro de ninguno de los dos.
 */
export default function ChatsPanel({
  alto = 380, onAbrirChat, onAbrirDirecto, onNuevo, onVerTodo, onCerrar,
}: {
  /** Alto de la lista; el resto del panel es fijo. */
  alto?: number;
  onAbrirChat: (conversationId: string) => void;
  onAbrirDirecto: (userId: string) => void;
  onNuevo: () => void;
  onVerTodo: () => void;
  /** Cierra el panel. Si no se pasa, no se dibuja la X (el contenedor se
   *  encarga). Existe porque cerrar clickeando afuera es un gesto invisible:
   *  no se ve cómo salir. */
  onCerrar?: () => void;
}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { conversations, loading, profiles } = useChatShared();
  const { isOnline, getStatus, getStatusColorPersonal } = useOnlinePresence();
  const { quienEscribe } = useTypingInbox();
  const [tab, setTab] = useState<Tab>("all");
  const [search, setSearch] = useState("");

  const visibles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtradas = conversations.filter((c) => {
      if (q) {
        // Buscando se ignora la pestaña: escribir un nombre estando en "Grupos"
        // y que diga "sin resultados" cuando la persona existe es desconcertante.
        return c.displayName.toLowerCase().includes(q);
      }
      if (tab === "unread") return c.unreadCount > 0;
      if (tab === "groups") return c.type === "group";
      return true;
    });
    // SIN LEER PRIMERO. El panel es corto (7-8 filas visibles), así que lo
    // pendiente tiene que estar arriba: `conversations` viene ordenado por
    // recencia y eso dejaba una conversación vacía recién creada por encima de
    // un grupo con mensajes nuevos. El sort de JS es estable, así que dentro de
    // cada grupo se conserva el orden por recencia que ya traía.
    return [...filtradas].sort(
      (a, b) => Number(b.unreadCount > 0) - Number(a.unreadCount > 0),
    );
  }, [conversations, tab, search]);

  // Buscar a CUALQUIERA del equipo, tenga chat o no. Antes el buscador solo
  // filtraba conversaciones existentes: alguien con quien nunca hablaste
  // simplemente no aparecía y había que ir a Messenger a crear el chat.
  // Se excluye a uno mismo y a quien ya salió arriba como chat directo, para no
  // mostrar a la misma persona dos veces.
  const personas = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const yaConChat = new Set<string>();
    for (const c of conversations) {
      if (c.type !== "direct") continue;
      for (const p of c.participants) if (p.user_id !== user?.id) yaConChat.add(p.user_id);
    }
    return Object.values(profiles)
      .filter((p) => p.id !== user?.id && !yaConChat.has(p.id) &&
        (p.full_name ?? "").toLowerCase().includes(q))
      .sort((a, b) => (a.full_name ?? "").localeCompare(b.full_name ?? ""))
      .slice(0, 8);
  }, [search, profiles, conversations, user]);

  return (
    <>
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <p className="font-display text-[17px] font-semibold tracking-tight">Chats</p>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground"
            title={t("messenger.dock.mensajeNuevo")} aria-label={t("messenger.dock.mensajeNuevo")} onClick={onNuevo}
          >
            <PenSquare className="h-4 w-4" />
          </Button>
          {onCerrar && (
            <Button
              variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground"
              title={t("common.close")} aria-label={t("common.close")} onClick={onCerrar}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("messenger.dock.buscarEnMessenger")}
            className="h-9 rounded-full border-border/50 bg-background/40 pl-8 text-sm dark:bg-black/20"
          />
        </div>
      </div>

      {/* 30/11/2026 (Alvaro: «el diseño es una porquería»): las pestañas en la
          píldora de Shift, como el resto de la plataforma. */}
      <div className="px-3 pb-2.5">
        <div role="tablist" className="inline-flex h-8 items-center gap-0.5 rounded-full bg-foreground/[0.07] p-0.5 dark:bg-black/30">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              aria-selected={tab === tb.id}
              onClick={() => setTab(tb.id)}
              className={cn(
                "h-7 rounded-full px-3 text-xs font-medium transition",
                tab === tb.id ? "bg-foreground/90 text-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(tb.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Altura FIJA, no max-h: radix necesita altura definida para que su
          viewport interno active el scrollbar (mismo detalle que la campana).

          [&_[data-radix-scroll-area-viewport]>div]:!block — Radix envuelve el
          contenido en un div con `display: table`, que se ensancha hasta el
          texto más largo de cualquier fila (una vista previa sin espacios, por
          ejemplo). La fila entera quedaba más ancha que la nube y el contador
          de no leídos, que va al final, salía recortado por el borde derecho
          (05/09). Mismo arreglo que ya lleva la lista grande del Messenger. */}
      <ScrollArea
        className="border-t border-border/40 [&_[data-radix-scroll-area-viewport]>div]:!block"
        style={{ height: alto }}
      >
        {loading ? (
          <p className="p-4 text-center text-xs text-muted-foreground">{t("common.loading")}</p>
        ) : visibles.length === 0 && personas.length === 0 ? (
          <p className="p-4 text-center text-xs text-muted-foreground">
            {search ? t("common.noResultsShort") : tab === "unread" ? t("messenger.dock.sinNoLeidos") : t("messenger.dock.sinConversaciones")}
          </p>
        ) : (
          <div className="p-1.5">
            {visibles.slice(0, 50).map((c) => (
              <FilaChat
                key={c.id}
                conversation={c}
                userId={user?.id}
                online={isOnline}
                status={getStatus}
                escribiendo={!!quienEscribe(c.id)}
                colorPersonal={getStatusColorPersonal}
                onClick={() => onAbrirChat(c.id)}
              />
            ))}

            {personas.length > 0 && (
              <>
                <p className="px-2 pb-1 pt-3 text-xs font-semibold text-muted-foreground">
                  {t("messenger.dock.otrasPersonas")}
                </p>
                {personas.map((p) => (
                  <FilaPersona
                    key={p.id}
                    perfil={p}
                    online={isOnline(p.id)}
                    estado={getStatus(p.id)}
                    colorPersonal={getStatusColorPersonal(p.id)}
                    onClick={() => onAbrirDirecto(p.id)}
                  />
                ))}
              </>
            )}
          </div>
        )}
      </ScrollArea>

      <div className="border-t border-border/40 p-2">
        <Button variant="ghost" className="h-9 w-full rounded-full text-xs font-medium text-foreground/80 hover:bg-foreground/[0.05] hover:text-foreground" onClick={onVerTodo}>
          {t("messenger.dock.verTodo")}
        </Button>
      </div>
    </>
  );
}

/** Alguien del equipo con quien todavía no hay chat: al tocarlo se crea. */
function FilaPersona({
  perfil, online, estado, colorPersonal, onClick,
}: {
  perfil: { id: string; full_name?: string | null; avatar_url?: string | null; avatar_seed?: string | null };
  online: boolean;
  estado: UserStatus | null;
  colorPersonal: string | null;
  onClick: () => void;
}) {
  const { t } = useLanguage();
  const nombre = perfil.full_name || t("messenger.sidebar.sinNombre");
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-panel py-2 pl-3 pr-2 text-left transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]"
    >
      <div className={HUECO_AVATAR}>
        <span className={ANCLA_AVATAR}>
        <UserAvatar name={nombre} src={perfil.avatar_url} seed={perfil.avatar_seed ?? undefined} size="md" />
        <span
          className={cn(
            "presence-ring absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-popover",
            getStatusColor(estado, online, colorPersonal),
            online && "animate-presence-pulse motion-reduce:animate-none",
          )}
        />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{nombre}</p>
        <p className="truncate text-xs text-muted-foreground">{t("messenger.dock.enviarMensaje")}</p>
      </div>
      {/* La acción se nombra al pasar por encima: deja claro que tocar acá
          ABRE una conversación nueva, no busca dentro de una que ya existe. */}
      <span className="shrink-0 text-[11px] font-semibold text-primary opacity-0 transition-opacity group-hover:opacity-100">
        {t("messenger.dock.escribir")}
      </span>
    </button>
  );
}

function FilaChat({
  conversation, userId, online, status, escribiendo, colorPersonal, onClick,
}: {
  conversation: ConversationWithDetails;
  userId: string | undefined;
  online: (id: string) => boolean;
  status: (id: string) => UserStatus | null;
  escribiendo: boolean;
  colorPersonal: (id: string) => string | null;
  onClick: () => void;
}) {
  const { t, language } = useLanguage();
  const isGroup = conversation.type === "group";
  const otro = isGroup ? undefined : conversation.participants.find((p) => p.user_id !== userId);
  const hasUnread = conversation.unreadCount > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        // 30/11/2026: filas PLANAS como la lista grande del Messenger (#330): lo
        // no leído se dice con la rayita, el nombre fuerte y el número; un fondo
        // en cada fila no leída volvía la lista una pared de bloques grises.
        "group relative flex w-full items-center gap-3 rounded-panel py-2 pl-3 pr-2 text-left transition-colors [@media(hover:hover)]:hover:bg-foreground/[0.04]",
      )}
    >
      {/* Lo no leído en el canto IZQUIERDO, donde entra la vista, y no en un
          punto de 10px al final de la fila. Va junto al nombre en negrita y la
          hora en color: tres señales que apuntan a lo mismo. */}
      {hasUnread && (
        <span aria-hidden className="pointer-events-none absolute left-1 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-primary" />
      )}
      <div className={HUECO_AVATAR}>
        {isGroup ? (
          <Avatar className="h-10 w-10">
            {conversation.avatar_url && (
              <AvatarImage src={conversation.avatar_url} alt={conversation.displayName} className="object-cover" />
            )}
            <AvatarFallback className="bg-foreground/[0.06] text-muted-foreground">
              <Users className="h-4 w-4" />
            </AvatarFallback>
          </Avatar>
        ) : (
          <span className={ANCLA_AVATAR}>
            {/* El tamaño por `size` (ver la nota en DockChatWindow). */}
            <UserAvatar
              name={conversation.displayName}
              src={conversation.avatar_url || otro?.profile?.avatar_url}
              seed={otro?.profile?.avatar_seed}
              size="md"
            />
            <span
              className={cn(
                "presence-ring absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-popover",
                getStatusColor(
                  otro ? status(otro.user_id) : null,
                  otro ? online(otro.user_id) : false,
                  otro ? colorPersonal(otro.user_id) : null,
                ),
                otro && online(otro.user_id) && "animate-presence-pulse motion-reduce:animate-none",
              )}
            />
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className={cn("truncate text-[13px]", hasUnread ? "font-semibold text-foreground" : "font-medium text-foreground/85")}>
            {conversation.displayName}
          </span>
          <span className={cn("shrink-0 text-[11px] tabular-nums", hasUnread ? "text-foreground/80" : "text-muted-foreground")}>
            {formatTime(conversation.lastMessage?.created_at, t, language)}
          </span>
        </div>
        <div className="flex min-w-0 items-center gap-1">
          {!escribiendo && <VistoEnLaLista conversation={conversation} userId={userId} className="h-3 w-3" />}
          <p className={cn(
            "truncate text-xs",
            escribiendo
              ? "font-medium text-primary"
              : hasUnread ? "text-foreground/80" : "text-muted-foreground",
          )}>
            {escribiendo ? t("messenger.sidebar.escribiendo") : truncate(getMessagePreview(conversation, userId, t), 40)}
          </p>
        </div>
      </div>

      {/* El NÚMERO, no un punto: el contador del icono suma MENSAJES (igual que
          el badge del menú y el chip "No leídos"), así que con un punto no había
          forma de cuadrar un "4" en la nube contra una sola fila marcada —
          parecía que el contador estaba roto cuando eran 4 mensajes de un mismo
          grupo, tres de ellos llegados en la misma tanda. */}
      {hasUnread && (
        <span className="ml-1 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold tabular-nums text-primary-foreground">
          {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
        </span>
      )}
    </button>
  );
}
