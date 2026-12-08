import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { mensajeDeLlamar } from "@/lib/permisoDeLlamar";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import ChatSidebar from "./ChatSidebar";
import ChatView from "./ChatView";
import { useDestacados } from "@/hooks/useExtrasDelChat";
import NewChatModal, { type DatosDeGrupo } from "./NewChatModal";

import DeleteChatDialog from "./components/DeleteChatDialog";
import { ConversationWithDetails, ChatMessage } from "./types";
import { useChatShared } from "@/hooks/ChatProvider";
import { useMessages } from "@/hooks/useChat";
import { useReactions } from "@/hooks/useReactions";
import { useReadReceipts } from "@/hooks/useReadReceipts";
import { useOnlinePresence } from "@/hooks/useOnlinePresence";
import { useAuth } from "@/hooks/useAuth";
import { useCall } from "@/components/CallProvider";
import { usePinnedChats } from "@/hooks/usePinnedChats";
import { useArchivedChats } from "@/hooks/useArchivedChats";
import { useUserRole } from "@/hooks/useUserRole";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/EmptyState";
import { toast } from "sonner";
import { useLanguage } from "@/hooks/useLanguage";
import { Bell, BellOff, Archive, Users2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LINEA } from "./estetica";
import { useIsMobile } from "@/hooks/use-mobile";
import { UserAvatar } from "@/components/UserAvatar";
import { abrirLlamada } from "@/lib/abrirLlamada";
import { getStatusColor, getStatusLabel } from "./components/StatusPicker";

function openCallInNewTab(roomName: string, isAdmin: boolean, displayName?: string) {
  const params = new URLSearchParams();
  if (isAdmin) params.set("admin", "1");
  if (displayName) params.set("name", displayName);
  const qs = params.toString();
  const url = `/call/${encodeURIComponent(roomName)}${qs ? `?${qs}` : ""}`;
  const target = `call-${roomName}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  abrirLlamada(url, target);
}

/** Solo rutas internas: "/algo". Corta "//host", "http…" y cualquier absoluta. */
const rutaInterna = (r: string | null): boolean => !!r && /^\/[A-Za-z0-9\-_/]*(\?[^#]*)?$/.test(r) && !r.startsWith("//");

const inicialesDe = (nombre: string | null | undefined) =>
  (nombre ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "?";

// PANEL DE CONTEXTO (Propuesta 3, Alvaro 31/10): una 3ª columna a la derecha de
// la conversación con la ficha del contacto/grupo, acciones rápidas y, en grupos,
// los miembros. Solo en escritorio ancho (lg+); en pantallas chicas no cabe y se
// esconde. Datos reales de la conversación activa; acciones que ya existen.
//
// Alvaro, 18/11/2026 («¿tiene sentido?»): la cámara de aquí repetía la
// videollamada de arriba del chat y se quitó; y el estado y la foto son los
// MISMOS que arriba (antes decía «online» con ella «Ocupada», y salían sus
// iniciales teniendo foto).
function PanelContexto({ conv, userId, isOnline, onMute, onArchive, onClose }: {
  onClose: () => void;
  conv: ConversationWithDetails;
  userId: string | undefined;
  isOnline: (id: string) => boolean;
  /** Recibe el estado NUEVO. Antes se llamaba sin él y la base recibía
   *  «silenciado = nada»: el botón no silenciaba (29/11/2026). */
  onMute: (silenciar: boolean) => void;
  onArchive: () => void;
}) {
  const { t } = useLanguage();
  const { getStatus, getStatusText, getStatusColorPersonal } = useOnlinePresence();
  const esGrupo = conv.type === "group";
  const otro = !esGrupo ? conv.participants.find((p) => p.user_id !== userId) : null;
  const enLinea = otro ? isOnline(otro.user_id) : false;
  const estado = otro ? getStatus(otro.user_id) : null;
  const textoPropio = otro ? getStatusText(otro.user_id) : "";
  const etiquetaEstado = textoPropio || (enLinea ? getStatusLabel(estado, enLinea, t) : t("messenger.status.desconectado"));
  const foto = esGrupo ? conv.avatar_url : (otro?.profile?.avatar_url ?? conv.avatar_url);
  const miembros = conv.participants.length;
  const silenciado = conv.participants.find((p) => p.user_id === userId)?.is_muted ?? false;
  const textoSilenciar = silenciado ? t("messenger.sidebar.reactivarNotificaciones") : t("messenger.ctx.mute");
  return (
    // Tercer panel de la tarjeta: separado con la línea fina, sin vidrio propio.
    <aside className={cn("relative hidden w-[260px] shrink-0 flex-col overflow-y-auto border-l xl:w-[280px] lg:flex", LINEA)}>
      <button type="button" onClick={onClose} aria-label={t("messenger.ficha.cerrar")} title={t("messenger.ficha.cerrar")}
        className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground">
        <X className="h-4 w-4" />
      </button>
      <div className="flex flex-col items-center gap-3 px-5 py-6 text-center">
        <div className="relative">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-primary/25 blur-2xl" />
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.06] text-lg font-bold text-primary">
            {foto ? (
              <img src={foto} alt="" className="h-full w-full object-cover" />
            ) : esGrupo ? (
              <Users2 className="h-8 w-8" />
            ) : (
              inicialesDe(conv.displayName)
            )}
          </div>
        </div>
        <div>
          <div className="font-display text-lg font-bold leading-tight tracking-tight [overflow-wrap:anywhere]">{conv.displayName}</div>
          <div className="mt-1 text-sm text-muted-foreground">
            {esGrupo
              ? t("messenger.ctx.members", { n: miembros })
              : (
                <span className="inline-flex items-center gap-1.5">
                  <span className={cn("h-2 w-2 rounded-full", getStatusColor(estado, enLinea, otro ? getStatusColorPersonal(otro.user_id) : null))} />
                  {etiquetaEstado}
                </span>
              )}
          </div>
        </div>
        {/* Las dos acciones en píldoras finas con su nombre (antes eran dos círculos
            sin texto que solo se explicaban al pasar el mouse). */}
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onMute(!silenciado)}
            title={textoSilenciar}
            aria-pressed={silenciado}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors hover:bg-foreground/[0.06]",
              silenciado ? "border-primary/40 bg-primary/10 text-foreground" : "border-border/60 text-muted-foreground hover:text-foreground",
            )}
          >
            {silenciado ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            <span>{silenciado ? t("messenger.ctx.unmute") : t("messenger.ctx.mute")}</span>
          </button>
          <button
            type="button"
            onClick={onArchive}
            title={t("messenger.ctx.archive")}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border/60 px-3.5 text-sm text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground"
          >
            <Archive className="h-4 w-4" />
            <span>{t("messenger.ctx.archive")}</span>
          </button>
        </div>
      </div>

      {esGrupo && conv.participants.length > 0 && (
        <div className={cn("border-t px-4 py-4", LINEA)}>
          <div className="mb-2.5 text-xs font-medium text-muted-foreground">{t("messenger.ctx.membersTitle")} · {miembros}</div>
          <div className="flex flex-col gap-1.5">
            {conv.participants.slice(0, 10).map((p) => (
              <div key={p.user_id} className="flex items-center gap-2.5">
                {/* La misma cara que en la lista y en los mensajes (con su muñequito). */}
                <UserAvatar name={p.profile?.full_name || "?"} src={p.profile?.avatar_url} seed={p.profile?.avatar_seed} size="sm" className="h-7 w-7 shrink-0" />
                <span className="min-w-0 flex-1 truncate text-sm" title={p.profile?.full_name || undefined}>{p.profile?.full_name || "—"}</span>
                {isOnline(p.user_id) && <span className="h-2 w-2 shrink-0 rounded-full bg-success" />}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={cn("border-t px-4 py-4", LINEA)}>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t("messenger.ctx.filesTitle")}</div>
        <p className="text-xs text-muted-foreground">{t("messenger.ctx.filesHint")}</p>
      </div>
    </aside>
  );
}

export default function MessengerPage() {
  const { conversations, loading, profiles, createDirectChat, createGroupChat, deleteConversation, loadConversations, markConversationRead, markConversationUnread, toggleMute } = useChatShared();
  const { isOnline, onlineUsers, getStatus } = useOnlinePresence();
  const { user } = useAuth();
  const { t } = useLanguage();
  const { initiateCall, initiateGroupCall } = useCall();
  const { isPinned, togglePin, pinnedOrder, reorderPinned } = usePinnedChats();
  const { isArchived, toggleArchive } = useArchivedChats();
  const { isAdmin: isSystemAdmin } = useUserRole();
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  // La ficha de la derecha (silenciar, archivar, archivos): cerrada de entrada, como
  // WhatsApp. Se abre tocando el nombre del chat y se recuerda la elección.
  const [fichaAbierta, setFichaAbierta] = useState(() => {
    try { return localStorage.getItem("messenger.fichaAbierta") === "1"; } catch { return false; }
  });
  const alternarFicha = () => setFichaAbierta((v) => {
    try { localStorage.setItem("messenger.fichaAbierta", v ? "0" : "1"); } catch { /* sin almacenamiento */ }
    return !v;
  });
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ConversationWithDetails | null>(null);
  const [deleting, setDeleting] = useState(false);

  const joinedFromLinkRef = useRef(false);

  const selectChat = useCallback((chatId: string | null) => {
    setActiveChatId(chatId);
    activeChatIdRef.current = chatId;
    if (chatId) markConversationRead(chatId);
  }, [markConversationRead]);

  // Abrir una conversación al llegar desde una notificación (/messenger?c=<id>): en cuanto
  // la conversación esté cargada, la seleccionamos y limpiamos el parámetro.
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  // `?c=` es el parámetro; `?chat=` es un alias que hay que aceptar: el trigger
  // notify_chat_message escribió '/messenger?chat=<id>' en el deep_link_url de
  // 86.254 notificaciones (30 días) y nadie lo leía, así que el clic en una
  // notificación de Messenger aterrizaba acá sin abrir el chat (Jhon, 15/09).
  // El trigger ya escribe ?c=, pero las filas viejas siguen en la campana.
  // `?m=` es el mensaje concreto: una mención dentro de un hilo abre el hilo
  // (María, 16/09: "me abrió el grupo pero no me llevó al hilo").
  const [mensajeDestino, setMensajeDestino] = useState<string | null>(null);
  const saltoHecho = useCallback(() => setMensajeDestino(null), []);
  // Destacados ⭐ (como WhatsApp, 01/12/2026): la lista y la estrella de cada burbuja.
  const { destacados, esDestacado, alternarDestacado } = useDestacados();
  const abrirMensaje = useCallback((convId: string, msgId: string) => {
    selectChat(convId);
    setMensajeDestino(msgId);
  }, [selectChat]);
  useEffect(() => {
    const c = searchParams.get("c") ?? searchParams.get("chat");
    const m = searchParams.get("m");
    if (!c) return;
    if (conversations.some((x) => x.id === c)) {
      selectChat(c);
      setMensajeDestino(m);
      searchParams.delete("c");
      searchParams.delete("chat");
      searchParams.delete("m");
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, conversations, selectChat, setSearchParams]);

  // VOLVER A LA MISMA CONVERSACIÓN. Ir al Correo y regresar desmonta esta
  // página y el chat abierto se perdía: había que buscarlo de nuevo (Keila,
  // 02/10). Se guarda por PESTAÑA (sessionStorage): dos pestañas no se pisan.
  // Un enlace con ?c= / ?dm= manda sobre lo guardado.
  const claveChatAbierto = user?.id ? `messenger.chatAbierto.${user.id}` : null;
  const restauradoRef = useRef(false);
  useEffect(() => {
    if (restauradoRef.current || !claveChatAbierto) return;
    if (searchParams.get("c") || searchParams.get("chat") || searchParams.get("dm")) {
      restauradoRef.current = true;
      return;
    }
    if (loading) return;
    restauradoRef.current = true;
    let guardado: string | null = null;
    try { guardado = sessionStorage.getItem(claveChatAbierto); } catch { /* sin almacenamiento */ }
    if (guardado && conversations.some((x) => x.id === guardado)) selectChat(guardado);
  }, [claveChatAbierto, searchParams, loading, conversations, selectChat]);
  useEffect(() => {
    if (!restauradoRef.current || !claveChatAbierto) return;
    try {
      if (activeChatId) sessionStorage.setItem(claveChatAbierto, activeChatId);
      else sessionStorage.removeItem(claveChatAbierto);
    } catch { /* sin almacenamiento */ }
  }, [activeChatId, claveChatAbierto]);

  // Abrir el modal de "Mensaje nuevo" al llegar desde el desplegable de mensajes
  // del topbar (/messenger?nuevo=1).
  useEffect(() => {
    if (!searchParams.get("nuevo")) return;
    setNewChatOpen(true);
    searchParams.delete("nuevo");
    setSearchParams(searchParams, { replace: true });
  }, [searchParams, setSearchParams]);

  const activeConv = conversations.find(c => c.id === activeChatId) || null;

  const handleNewMessage = useCallback((msg: ChatMessage) => {
    // El sonido + notificación del navegador los maneja el hook global
    // useMessengerNotifications (montado en AppShell), para que funcionen en toda Maven y
    // respeten el silenciado por conversación. Acá sólo marcamos leída la conversación
    // activa cuando llega un mensaje mientras la estamos mirando.
    // Solo marcar leído si además la ventana está ENFOCADA: si llega un mensaje al chat
    // abierto mientras estás en otra pestaña/app, no lo des por visto (el badge/menciones
    // seguirían encendidos hasta que vuelvas — el listener de focus de useMessages hace el
    // catch-up al volver).
    if (document.hasFocus() && activeChatIdRef.current === msg.conversation_id) {
      markConversationRead(msg.conversation_id);
    }
  }, [markConversationRead]);

  // A quién avisarle del tecleo para que se vea en la LISTA. Solo DMs: en un
  // grupo serían N POST por persona que teclea, y no vale el fan-out.
  const destinatariosDelTecleo = useMemo(
    () =>
      activeConv?.type === "direct"
        ? activeConv.participants.map((p) => p.user_id).filter((id) => id !== user?.id)
        : [],
    [activeConv, user?.id],
  );

  const {
    messages, loading: msgsLoading, typingUsers,
    sendMessage, sendTyping, editMessage, deleteMessage, retryMessage,
    hasMore, loadingMore, loadOlderMessages, traerMensaje,
  } = useMessages(activeChatId, handleNewMessage, destinatariosDelTecleo);

  const { toggleReaction, getReactionsForMessage, addMessageId } = useReactions(activeChatId);

  useEffect(() => { messages.forEach((m) => addMessageId(m.id, m.conversation_id)); }, [messages, addMessageId]);
  const { getReadBy, getDeliveredBy } = useReadReceipts(activeChatId, messages);

  const handleSelectUser = useCallback((userId: string) => {
    // onResolved: si el DM ya existía en el server, reapuntamos la selección al id real
    // (evita quedar en una conv optimista que se elimina bajo el usuario).
    const convId: string | null = createDirectChat(userId, (realId) => {
      if (activeChatIdRef.current === convId) selectChat(realId);
    });
    if (convId) selectChat(convId);
  }, [createDirectChat, selectChat]);

  // Abrir (o crear) un DM al llegar desde el ⌘K (/messenger?dm=<userId>).
  // Espera a que las conversaciones carguen para reutilizar el DM existente,
  // y limpia el parámetro para que un back/refresh no lo re-dispare.
  // Si el DM se abrió desde una MENCIÓN (`&from=<convId>`), se recuerda el
  // grupo de origen para ofrecer "volver" en el header del DM. Se limpia al
  // elegir cualquier chat desde la lista: el salto-y-vuelta es solo para el
  // viaje que empezó en la mención.
  const [volverA, setVolverA] = useState<string | null>(null);
  // Cuando el DM se abre desde OTRA pantalla de Maven (?back=/personalizados
  // &backName=Personalizados), el back del header devuelve a esa pantalla.
  // Solo se aceptan rutas internas: nada de "//host" ni URLs absolutas.
  const [volverAPagina, setVolverAPagina] = useState<{ ruta: string; nombre: string } | null>(null);
  useEffect(() => {
    const dm = searchParams.get("dm");
    if (!dm || loading) return;
    const from = searchParams.get("from");
    const back = searchParams.get("back");
    const backName = searchParams.get("backName");
    searchParams.delete("dm");
    searchParams.delete("from");
    searchParams.delete("back");
    searchParams.delete("backName");
    setSearchParams(searchParams, { replace: true });
    setVolverA(from && conversations.some((c) => c.id === from) ? from : null);
    setVolverAPagina(rutaInterna(back) ? { ruta: back!, nombre: (backName || "").slice(0, 40) } : null);
    handleSelectUser(dm);
  }, [searchParams, loading, handleSelectUser, setSearchParams, conversations]);

  const grupoDeOrigen = volverA ? conversations.find((c) => c.id === volverA) ?? null : null;
  const returnTo = grupoDeOrigen
    ? { name: grupoDeOrigen.displayName, onBack: () => { const id = grupoDeOrigen.id; setVolverA(null); selectChat(id); } }
    : volverAPagina
      ? { name: volverAPagina.nombre || t("messenger.page.atras"), onBack: () => { const r = volverAPagina.ruta; setVolverAPagina(null); navigate(r); } }
      : null;

  const handleCreateGroup = (name: string, memberIds: string[], datos?: DatosDeGrupo) => {
    const convId = createGroupChat(name, memberIds, datos ?? {});
    if (convId) selectChat(convId);
    setNewGroupOpen(false);
  };

  const handleStartVideoCall = async (conv: ConversationWithDetails, tipo: "audio" | "video" = "video") => {
    // 1-a-1: llamada estilo WhatsApp — al otro le SUENA y aparece el modal para
    // aceptar o rechazar, esté en la sección de Maven que esté. Se detecta por
    // `type === "direct"` (confiable), NO por participants.length: esa lista
    // viene con un límite global que los grupos grandes agotan, así que a
    // algunos DMs les llega incompleta (por eso antes caía al link).
    if (conv.type === "direct") {
      let otroId = conv.participants.find((p) => p.user_id !== user?.id)?.user_id;
      // Si no vino en la lista (incompleta), se resuelve contra la DB.
      if (!otroId && user?.id) {
        const { data } = await supabase
          .from("chat_participants")
          .select("user_id")
          .eq("conversation_id", conv.id)
          .neq("user_id", user.id)
          .limit(1)
          .maybeSingle();
        otroId = (data?.user_id as string) ?? undefined;
      }
      if (otroId) {
        // `initiateCall` crea el "ringing" (dispara el modal por realtime + el
        // push) y abre la sala.
        try {
          await initiateCall(conv.id, otroId, conv.displayName, tipo);
        } catch (e) {
          toast.error(mensajeDeLlamar(e, t("messenger.llamada.noSePudo")));
        }
        return;
      }
    }
    // Grupo: le suena a todos los miembros (Alvaro, 18/11/2026). Antes se pegaba
    // un link en el chat y nadie recibía timbre. La lista se pide a la base: la
    // de la conversación viene recortada en grupos grandes.
    if (!user?.id) return;
    const { data: miembros, error } = await supabase
      .from("chat_participants")
      .select("user_id")
      .eq("conversation_id", conv.id);
    if (error) {
      toast.error(t("messenger.llamada.noSePudo"));
      return;
    }
    try {
      await initiateGroupCall(conv.id, (miembros ?? []).map((m) => m.user_id as string), conv.displayName, tipo);
    } catch (e) {
      toast.error(mensajeDeLlamar(e, t("messenger.llamada.noSePudo")));
    }
  };

  const handleDeleteChat = async (chatId: string) => {
    const success = await deleteConversation(chatId);
    if (success && activeChatId === chatId) selectChat(null);
    return success;
  };

  // Borrar desde el header del chat SIEMPRE pasa por confirmación (antes borraba directo,
  // sin diálogo — irreversible con un solo click).
  const handleConfirmDeleteActive = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    await handleDeleteChat(deleteTarget.id);
    setDeleting(false);
    setDeleteTarget(null);
  };

  useEffect(() => {
    const chatParam = new URLSearchParams(window.location.search).get("chat");
    if (chatParam && !activeChatId) {
      selectChat(chatParam);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [activeChatId]);

  useEffect(() => {
    if (joinedFromLinkRef.current) return;
    const roomParam = new URLSearchParams(window.location.search).get("room");
    if (!roomParam) return;
    const roomName = decodeURIComponent(roomParam).trim();
    if (!roomName) return;
    openCallInNewTab(roomName, false);
    joinedFromLinkRef.current = true;
    window.history.replaceState({}, "", window.location.pathname);
    toast.success(t("messenger.page.abriendoSala"));
  }, []);

  // El gris debajo del título: cuántos chats esperan (los mismos que cuenta el
  // chip «No leídos»), sin archivados. Mientras carga no se inventa un «todo leído».
  const esTelefono = useIsMobile();
  // Con un chat abierto en el teléfono, la barra de arriba de Maven se esconde
  // (como WhatsApp): la marca vive en <html> y la lee DashboardTopbar.
  useEffect(() => {
    const raiz = document.documentElement;
    if (activeChatId && esTelefono) raiz.dataset.chatAbierto = "1";
    else delete raiz.dataset.chatAbierto;
    return () => { delete raiz.dataset.chatAbierto; };
  }, [activeChatId, esTelefono]);
  return (
    // EL MARCO DE LA PLATAFORMA (Alvaro, 29/11/2026: la página de salas de Cowork «es lo
    // que manda para la plataforma en general»), como el Correo: los mismos bordes que
    // las otras áreas, arriba la cabecera de Cowork compacta y abajo los paneles (lista,
    // chat y ficha) dentro de UNA tarjeta de vidrio, separados con líneas finas. En el
    // teléfono, con un chat abierto, la cabecera se va: manda la flecha del chat.
    // Solo presentación: ningún chat, acción ni dato cambia.
    // COMO WHATSAPP (Alvaro, 30/11/2026): sin la cabecera grande de «Messenger»
    // («¿para qué quiero ese mensajote?»): todo el alto es para chatear. «Nuevo chat»
    // vive arriba de la lista, y la ficha de la derecha solo sale al tocar el nombre.
    <div className={cn(
      // Pegado al menú (01/12/2026): sin margen ni tarjeta propia en la computadora.
      // Teléfono también sin margen ni tarjeta (01/12/2026): la lista de lado a lado.
      "flex h-full min-h-0 flex-col p-0",
      activeChatId && esTelefono && "pt-safe",
    )}>

      <div className={cn(
        "flex min-h-0 flex-1 overflow-hidden",
        // En el teléfono con un chat abierto el chat ocupa la pantalla entera (sin
        // tarjeta ni bordes); en la lista y desde md, la tarjeta de vidrio.
        // Sin tarjeta en ningún tamaño: es una sola pieza con el menú.
      )}>
      {/* Sidebar. El corte lista→chat es `md` (768), el MISMO umbral de useIsMobile
          y del Sheet del sidebar: con `sm` (640), entre 640 y 767 px se veían dos
          columnas de 280 px con el menú ya en modo teléfono. */}
      <div className={cn(
        "w-full md:w-[320px] lg:w-[340px] shrink-0 transition-all md:border-r",
        LINEA,
        activeChatId ? "hidden md:flex md:flex-col" : "flex flex-col"
      )}>
        <ChatSidebar
          conversations={conversations}
          activeChatId={activeChatId}
          onSelectChat={(id) => { setVolverA(null); selectChat(id); }}
          onNewChat={() => setNewChatOpen(true)}
          onSelectContact={handleSelectUser}
          onDeleteChat={handleDeleteChat}
          loading={loading}
          profiles={profiles}
          isPinned={isPinned}
          onTogglePin={togglePin}
          pinnedOrder={pinnedOrder}
          onReorderPinned={reorderPinned}
          isArchived={isArchived}
          onToggleArchive={toggleArchive}
          onToggleMute={toggleMute}
          onMarkRead={markConversationRead}
          // Si es el chat abierto, se cierra antes: abierto se marcaría leído solo.
          onMarkUnread={(id) => { if (id === activeChatId) selectChat(null); return markConversationUnread(id); }}
          destacados={destacados}
          onAbrirMensaje={(c, m) => { setVolverA(null); abrirMensaje(c, m); }}
        />
      </div>

      {/* Chat view */}
      <div className={cn(
        // En el teléfono el chat entra deslizándose desde la derecha, como en WhatsApp.
        "flex-1 min-w-0",
        !activeChatId ? "hidden md:flex" : "flex",
        activeChatId && "max-md:animate-in max-md:slide-in-from-right-8 max-md:fade-in max-md:duration-200"
      )}>
        {activeConv ? (
          // ⚠️ `min-w-0` NO es decorativo. Sin él, este hijo flex se niega a
          // encogerse por debajo del ancho de su contenido: un texto largo sin
          // espacios en el cajón hacía crecer el div, salirse de la columna y
          // —al ir después en el DOM— dibujarse ENCIMA de la barra lateral en
          // vez de bajar a un segundo renglón. La ventanita flotante del muelle
          // no lo sufría porque ella sí recorta con overflow-hidden.
          <div className="flex-1 min-w-0">
            {/* key por conversación: remonta ChatView al cambiar de chat para que el borrador,
                la cita (replyTo) y el hilo abierto NO se fuguen a la conversación equivocada. */}
            <ChatView
              key={activeConv.id}
              conversation={activeConv}
              messages={messages}
              profiles={profiles}
              typingUsers={typingUsers}
              onSendMessage={sendMessage}
              onSendTyping={sendTyping}
              onEditMessage={editMessage}
              onDeleteMessage={deleteMessage}
              onRetryMessage={retryMessage}
              onBack={() => selectChat(null)}
              onStartVideoCall={handleStartVideoCall}
              loading={msgsLoading}
              getReactionsForMessage={getReactionsForMessage}
              onToggleReaction={toggleReaction}
              getReadByUsers={getReadBy}
              getDeliveredByUsers={getDeliveredBy}
              hasMore={hasMore}
              loadingMore={loadingMore}
              onLoadMore={loadOlderMessages}
              saltarA={mensajeDestino}
              onSaltoHecho={saltoHecho}
              traerMensaje={traerMensaje}
              onMembersChanged={loadConversations}
              isPinned={isPinned(activeConv.id)}
              onTogglePin={() => togglePin(activeConv.id)}
              onArchive={() => { toggleArchive(activeConv.id); selectChat(null); }}
              onDelete={() => setDeleteTarget(activeConv)}
              canDelete={isSystemAdmin || activeConv.type !== "group" || activeConv.participants.some(p => p.user_id === user?.id && p.role === "admin")}
              returnTo={returnTo}
              onToggleInfo={alternarFicha}
              esDestacado={esDestacado}
              onAlternarDestacado={(id) => void alternarDestacado(id)}
              infoAbierta={fichaAbierta}
            />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <EmptyState
              seed="empty-messenger"
              title={t("messenger.page.ningunaAbierta")}
              description={t("messenger.page.seleccionaChat")}
            />
          </div>
        )}
      </div>

      {/* Panel de contexto (Propuesta 3): 3ª columna con la ficha del contacto/
          grupo, acciones y miembros. Solo con un chat abierto y en escritorio ancho. */}
      {activeConv && fichaAbierta && (
        <PanelContexto
          onClose={alternarFicha}
          conv={activeConv}
          userId={user?.id}
          isOnline={isOnline}
          onMute={(silenciar) => toggleMute(activeConv.id, silenciar)}
          onArchive={() => { toggleArchive(activeConv.id); selectChat(null); }}
        />
      )}

      </div>

      {/* El modal de llamada entrante ahora es GLOBAL (CallProvider), para que
          suene estés en la sección de Maven que estés, no solo aquí. */}

      <NewChatModal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        profiles={profiles}
        onSelectUser={(userId) => { handleSelectUser(userId); setNewChatOpen(false); }}
        onCreateGroup={handleCreateGroup}
        isOnlineFn={isOnline}
        getStatusFn={getStatus}
      />

      <NewChatModal
        open={newGroupOpen}
        onClose={() => setNewGroupOpen(false)}
        profiles={profiles}
        onSelectUser={() => {}}
        isGroup
        onCreateGroup={handleCreateGroup}
        isOnlineFn={isOnline}
        getStatusFn={getStatus}
      />

      <DeleteChatDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        chatName={deleteTarget?.displayName || ""}
        isGroup={deleteTarget?.type === "group"}
        onConfirm={handleConfirmDeleteActive}
        isLoading={deleting}
      />
    </div>
  );
}
