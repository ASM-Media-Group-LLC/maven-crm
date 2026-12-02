import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, X, Maximize2, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useChatShared } from "@/hooks/ChatProvider";
import { useMessages } from "@/hooks/useChat";
import { useReactions } from "@/hooks/useReactions";
import { useReadReceipts } from "@/hooks/useReadReceipts";
import { useOnlinePresence } from "@/hooks/useOnlinePresence";
import { getStatusColor, getStatusLabel } from "@/pages/messenger/components/StatusPicker";
import MessageList from "@/pages/messenger/components/MessageList";
import MessageInput, { type MessageInputHandle } from "@/pages/messenger/components/MessageInput";
import { ProgramadosDelChat, useProgramarEnChat } from "@/pages/messenger/components/ProgramadosDelChat";
import type { ChatMessage, ConversationWithDetails } from "@/pages/messenger/types";
import { puedeVerLaListaDeMiembros } from "@/pages/messenger/utils";
import { AbrirInfoContexto } from "@/pages/messenger/extrasDelChat";
import InfoDelMensaje from "@/pages/messenger/components/InfoDelMensaje";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/hooks/useLanguage";

import { VENTANA_ANCHO, VENTANA_ALTO } from "./medidasDeVentana";
export { VENTANA_ANCHO, VENTANA_ALTO };

/**
 * Ventanita de chat del muelle, estilo Facebook: cabecera compacta, mensajes y
 * el composer COMPLETO (adjuntar, GIF, sticker, nota de voz, emoji, formato).
 *
 * No reusa <ChatView> a propósito: esa es la pantalla grande, con su cabecera
 * de página, el panel de hilos y los menús de fijar/archivar/borrar. En 336px
 * no entra ni tiene sentido. Lo que sí se reusa es lo que de verdad importa —
 * MessageList y MessageInput— así que los mensajes, los recibos, las
 * reacciones y todas las funciones del cajón son exactamente los mismos.
 */
export default function DockChatWindow({
  conversation, onMinimize, onClose, llenar = false,
}: {
  conversation: ConversationWithDetails;
  onMinimize: () => void;
  onClose: () => void;
  /** Ocupar todo el contenedor (la hoja del teléfono) en vez de la ventanita fija. */
  llenar?: boolean;
}) {
  const navigate = useNavigate();
  const inputRef = useRef<MessageInputHandle>(null);
  // «Programar envío» (como Google Chat), también en la ventanita.
  const programarEnChat = useProgramarEnChat(conversation.id);
  const { user } = useAuth();
  const { t } = useLanguage();
  const { profiles, markConversationRead } = useChatShared();
  const { isOnline, getStatus, getStatusText, getStatusColorPersonal } = useOnlinePresence();
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);

  const alLlegarMensaje = useCallback(() => {
    markConversationRead(conversation.id);
  }, [markConversationRead, conversation.id]);

  // A quién avisarle del tecleo para que se vea en la LISTA. Solo DMs: en un
  // grupo serían N POST por persona que teclea, y no vale el fan-out.
  const destinatariosDelTecleo = useMemo(
    () =>
      conversation.type === "direct"
        ? conversation.participants.map((p) => p.user_id).filter((id) => id !== user?.id)
        : [],
    [conversation.type, conversation.participants, user?.id],
  );

  const {
    messages, loading, hasMore, loadingMore, loadOlderMessages, typingUsers,
    sendMessage, sendTyping, editMessage, deleteMessage, retryMessage,
  } = useMessages(conversation.id, alLlegarMensaje, destinatariosDelTecleo);

  const { toggleReaction, getReactionsForMessage, addMessageId } = useReactions(conversation.id);
  useEffect(() => { messages.forEach((m) => addMessageId(m.id, m.conversation_id)); }, [messages, addMessageId]);
  const { getReadBy, getDeliveredBy } = useReadReceipts(conversation.id, messages);

  const isGroup = conversation.type === "group";
  // «Info» del mensaje propio también acá: tocando los ✓ o desde el menú.
  const [infoDe, setInfoDe] = useState<string | null>(null);

  // Mismo texto que el header de la pantalla grande (ChatHeader): si hay dos
  // formas de decir "está escribiendo" se terminan desincronizando.
  //
  // El subtítulo se dibuja SIEMPRE —presencia cuando nadie escribe— para que al
  // aparecer el aviso no salte el alto de la cabecera cada vez que alguien
  // teclea. En 460px de ventana ese brinco se nota.
  const nombresEscribiendo = typingUsers
    .map((id) => profiles[id]?.full_name?.split(" ")[0] || t("messenger.header.alguien"))
    .join(", ");
  const escribiendo = nombresEscribiendo
    ? (typingUsers.length > 1
        ? t("messenger.header.estanEscribiendo", { nombres: nombresEscribiendo })
        : t("messenger.header.estaEscribiendo", { nombres: nombresEscribiendo }))
    : null;
  const otro = useMemo(
    () => (isGroup ? undefined : conversation.participants.find((p) => p.user_id !== user?.id)),
    [isGroup, conversation.participants, user?.id],
  );

  // Presencia para cuando nadie escribe: en un grupo, cuántos son; en un DM, el
  // estado de la otra persona (su texto propio si lo puso, si no la etiqueta).
  const idOtro = otro?.user_id;
  const subtituloPresencia = isGroup
    ? t("messenger.header.miembros", { n: conversation.participants.length })
    : idOtro
      ? (getStatusText(idOtro) || getStatusLabel(getStatus(idOtro), isOnline(idOtro), t))
      : "";

  return (
    <div
      className="glass-panel pointer-events-auto flex flex-col overflow-hidden rounded-t-2xl"
      style={llenar ? { width: "100%", height: "100%" } : { width: VENTANA_ANCHO, height: VENTANA_ALTO, maxHeight: "calc(100dvh - 16px)" }}
      role="dialog"
      aria-label={t("messenger.dock.chatCon", { name: conversation.displayName })}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border/40 bg-gradient-to-b from-primary/10 to-transparent px-2.5 py-2">
        <div className="relative shrink-0">
          {isGroup ? (
            <Avatar className="h-6 w-6">
              {conversation.avatar_url && (
                <AvatarImage src={conversation.avatar_url} alt={conversation.displayName} className="object-cover" />
              )}
              <AvatarFallback className="bg-gradient-to-br from-primary to-accent text-white">
                <Users className="h-3.5 w-3.5" />
              </AvatarFallback>
            </Avatar>
          ) : (
            <>
              {/* ⚠️ El tamaño va por `size`, NO por className: con muñequito
                  DiceBear el className se aplica al ENVOLTORIO y el avatar
                  interno se queda en su tamaño por defecto (40px) + anillo, se
                  salía del hueco y pisaba el nombre. */}
              <UserAvatar
                name={conversation.displayName}
                src={conversation.avatar_url || otro?.profile?.avatar_url}
                seed={otro?.profile?.avatar_seed}
                size="xs"
              />
              <span
                className={cn(
                  "presence-ring absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-card",
                  getStatusColor(
                    otro ? getStatus(otro.user_id) : null,
                    otro ? isOnline(otro.user_id) : false,
                    otro ? getStatusColorPersonal(otro.user_id) : null,
                  ),
                )}
              />
            </>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{conversation.displayName}</p>
          <p className={cn(
            "truncate text-[10px] leading-tight",
            escribiendo ? "text-primary animate-pulse" : "text-muted-foreground",
          )}>
            {escribiendo ?? subtituloPresencia}
          </p>
        </div>
        <Button
          variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground"
          title={t("messenger.dock.abrirEnMessenger")} aria-label={t("messenger.dock.abrirEnMessenger")}
          onClick={() => { onClose(); navigate(`/messenger?c=${conversation.id}`); }}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title={t("messenger.dock.minimizar")} aria-label={t("messenger.dock.minimizar")} onClick={onMinimize}>
          <Minus className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" title={t("common.close")} aria-label={t("common.close")} onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* MessageList va como hijo DIRECTO de la columna flex: su raíz ya es
          `flex-1 relative overflow-hidden` y su scroller es `absolute inset-0`.
          Envolverlo en un div que no fuera flex le dejaba altura 0 y la ventana
          salía vacía aunque los mensajes estuvieran cargados. Igual que ChatView. */}
      <AbrirInfoContexto.Provider value={setInfoDe}>
        <MessageList
          className="bg-card/85"
          messages={messages}
          profiles={profiles}
          chatType={conversation.type}
          currentUserId={user?.id}
          searchQuery=""
          loading={loading}
          onReply={setReplyTo}
          onCopy={(c) => navigator.clipboard?.writeText(c)}
          onEdit={editMessage}
          onDelete={deleteMessage}
          onRetry={retryMessage}
          getReactionsForMessage={getReactionsForMessage}
          onToggleReaction={toggleReaction}
          getReadByUsers={getReadBy}
          getDeliveredByUsers={getDeliveredBy}
          totalParticipants={conversation.participants.length}
          // Los hilos son de la pantalla grande: en 336px no entra el panel.
          onOpenThread={() => navigate(`/messenger?c=${conversation.id}`)}
          getThreadCount={() => 0}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadMore={loadOlderMessages}
        />
      </AbrirInfoContexto.Provider>
      <InfoDelMensaje
        messageId={infoDe}
        yo={user?.id}
        participantes={conversation.participants.map((p) => p.user_id)}
        profiles={profiles}
        aCiegas={!puedeVerLaListaDeMiembros(conversation, user?.id)}
        onClose={() => setInfoDe(null)}
      />

      <ProgramadosDelChat
        conversationId={conversation.id}
        onEnviar={sendMessage}
        onEditar={(doc) => inputRef.current?.ponerParaEditar(doc)}
        compacto
      />
      <div className="shrink-0 border-t border-border/60">
        <MessageInput
          ref={inputRef}
          conversationId={conversation.id}
          onProgramar={programarEnChat}
          onSendMessage={sendMessage}
          onSendTyping={sendTyping}
          replyTo={replyTo}
          profiles={profiles}
          onCancelReply={() => setReplyTo(null)}
          participants={conversation.participants}
          chatType={conversation.type}
          aCiegas={!puedeVerLaListaDeMiembros(conversation, user?.id)}
          // La ventanita mide 336 px: la barra de emojis de escritorio no entra
          // y tapa el chat. Va el composer del teléfono, con las expresiones en
          // un botón (Jhon, 10/09).
          compacto
        />
      </div>
    </div>
  );
}
