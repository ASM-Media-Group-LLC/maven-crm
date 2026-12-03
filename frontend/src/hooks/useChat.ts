import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  publicarTecleo,
  publicarTecleoEnConversacion,
  topicTecleoConversacion,
  TTL_TECLEO_MS,
} from "@/hooks/useTypingInbox";
import { useAuth } from "@/hooks/useAuth";
import { CONVERSACION_TIBIA_MS } from "@/lib/muchaGente";
import { useReanudarAlVolver } from "@/hooks/useReanudarAlVolver";
import { registrarEnElCanalDelChat, useEscuchaDelChat, useSaludDelChat, reportarSaludDelChat } from "@/hooks/canalDelChat";
import { cerrarNotificacionesDeChat } from "@/lib/insigniaDeLaApp";
import {
  ChatConversation,
  ChatMessage,
  ChatParticipant,
  ConversationWithDetails,
  UserProfile,
} from "@/pages/messenger/types";
import { profileName } from "@/pages/messenger/utils";
import { markMessagesDelivered } from "@/hooks/useReadReceipts";
import { recibosDeLaLista, vistosDeLaLista, idsPorPedir, type VistoDeLaLista } from "@/hooks/vistosDeLaLista";
import { addPending, removePending, pendingForConversation } from "@/pages/messenger/pendingQueue";
import { perfilesGarantizados } from "@/hooks/perfilesGarantizados";
import { queHacerConLaCarga, esperaDeReintento } from "@/hooks/queHacerConLaCarga";
import { abrirDirecto, pasosDeSupabase, type ClienteParaDirecto } from "@/hooks/abrirDirecto";
import { toast } from "sonner";
// Los avisos van por traducir(): salen de callbacks y promesas, no del JSX.
// Los mensajes de sistema que se INSERTAN en chat_messages no pasan por acá: son
// dato y los lee cada miembro del chat.
import { traducir } from "@/lib/i18n";

// Cada cuánto se recarga la lista entera aunque no haya pasado nada. Es solo la
// red de seguridad: los mensajes nuevos se aplican en memoria por realtime y los
// canales reviven solos si se caen (#1796). Estaba en 20 s desde cuando ninguna
// de esas dos cosas era cierta; cada recarga son 4 peticiones, y en prod una
// persona llegaba a 5 recargas/min (~1.200 peticiones/hora solo en esto).
export const POLL_LISTA_MS = 60_000;

// Un mensaje de una conversación que la lista no conoce recarga la lista, pero a
// lo sumo una vez por conversación en este lapso (ver recargarPorDesconocida).
export const RECARGA_DESCONOCIDA_MS = 60_000;

export function useChat() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationWithDetails[]>([]);
  const [loading, setLoading] = useState(false);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const profilesRef = useRef(profiles);
  profilesRef.current = profiles;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  // Para quién ya se cargó la lista: distingue la primera carga (que sí muestra
  // "Cargando…") de las recargas de fondo. Guarda el id y no un booleano para
  // que al cambiar de cuenta vuelva a considerarse primera vez.
  const cargadoParaRef = useRef<string | null>(null);

  // DEVUELVE el mapa además de guardarlo, y esto NO es un detalle: `setProfiles`
  // solo actualiza `profilesRef` en el render siguiente, pero el `.then()` que
  // encadena loadConversations corre en un microtask ANTES de ese render. Quien
  // leyera el ref ahí encontraba `{}` y armaba la lista sin un solo perfil: todos
  // los DMs llamados "Usuario" con avatar "U" (reportado por Grace, 09/09).
  // Por eso se pisa el ref acá mismo y además se pasa el mapa por parámetro.
  const loadProfiles = useCallback(async (): Promise<Record<string, UserProfile> | null> => {
    const { data, error } = await supabase
      .from("profiles")
      // deleted_at viene, pero acá NO se filtra: este mapa es el que le pone
      // nombre y foto a los mensajes de quien ya salió del equipo. Filtrar acá
      // devolvería los mensajes huérfanos. Los SELECTORES filtran, no el mapa.
      .select("id, full_name, avatar_url, avatar_seed, whatsapp_push_name, deleted_at");
    // Antes el error se comía en silencio y el mapa quedaba vacío PARA TODA LA
    // SESIÓN: loadProfiles se llamaba una sola vez y ni el poll de 20s ni el
    // realtime lo reintentaban, solo recargaban conversaciones.
    if (error || !data) {
      console.error("[useChat] no pude cargar los perfiles:", error?.message ?? "sin datos");
      return null;
    }
    const map: Record<string, UserProfile> = {};
    data.forEach((p: any) => { map[p.id] = p; });
    profilesRef.current = map;
    setProfiles(map);
    return map;
  }, []);

  const loadConversations = useCallback(async (
    perfilesRecienCargados?: Record<string, UserProfile> | Promise<Record<string, UserProfile> | null>,
  ) => {
    if (!user) return;

    // Con qué mapa se arma la lista: el recién cargado gana sobre el ref, y si
    // está vacío se reintenta. El por qué está en perfilesGarantizados.
    // EN PARALELO (pantallas al instante, 19/11/2026): los perfiles pueden llegar
    // como promesa y se esperan recién al armar la lista. Antes la primera carga
    // iba en fila —perfiles → participaciones → conversaciones → no leídos—,
    // cuatro viajes a Supabase antes de ver un chat; ahora son dos.
    const perfilesP = Promise.resolve(perfilesRecienCargados).then((recien) => perfilesGarantizados(
      recien ?? undefined,
      profilesRef.current,
      loadProfiles,
    ));
    // Si la carga se aborta antes de usarlos, que un fallo no quede suelto.
    perfilesP.catch(() => { /* se ve en el await de abajo */ });

    // `loading` SOLO en la primera carga de esta sesión. Antes se prendía en
    // cada llamada, y como hay un poll de 20s (+ visibilitychange + reconexión
    // del realtime), la lista se reemplazaba por "Cargando…" tres veces por
    // minuto: eso era el parpadeo de la nube que se veía como si se refrescara
    // sola. Las recargas de fondo ahora entran calladas — se cambia el
    // contenido, no el estado visible.
    const primeraVez = cargadoParaRef.current !== user.id;
    if (primeraVez) setLoading(true);
    // Si CUALQUIER petición de esta recarga falla, se aborta y la lista se
    // queda como estaba. Antes un fallo de red se leía como "no tienes chats"
    // y se borraba todo (Grace y Brayan, 10/09). Ver queHacerConLaCarga.
    let abortada = false;
    try {
      // Las vistas previas y los no leídos solo dependen de quién soy: salen
      // junto con las participaciones, no después.
      // ⚠️ `.then((r) => r)`: el builder de supabase no sale hasta que alguien
      // le hace then; sin esto la petición esperaría al await de más abajo.
      const lastMsgsP = supabase.rpc("get_last_messages", { _user_id: user.id }).then((r) => r);
      // Los ✓ de la lista (como WhatsApp): recibos SOLO de mis últimos mensajes
      // aún no leídos, colgados de la misma recarga. Ver vistosDeLaLista.
      const vistosAntes: Record<string, VistoDeLaLista | undefined> = {};
      for (const c of conversationsRef.current) vistosAntes[c.id] = c.ultimoVisto;
      const recibosP = Promise.resolve(lastMsgsP).then((r) => {
        if (r.error || !r.data) return null;
        const ids = idsPorPedir(user.id, r.data as ChatMessage[], vistosAntes);
        return ids.length ? recibosDeLaLista(ids) : [];
      }).catch(() => null);
      const noLeidosP = supabase.rpc("get_unread_counts", { _user_id: user.id }).then((r) => r);
      const participaciones = await supabase
        .from("chat_participants")
        .select("conversation_id, last_read_at")
        .eq("user_id", user.id);

      const veredicto = queHacerConLaCarga(participaciones);
      if (veredicto === "abortar") {
        console.error("[useChat] no pude cargar las participaciones:", participaciones.error?.message ?? "sin datos");
        abortada = true;
        return;
      }
      if (veredicto === "vaciar") {
        setConversations([]);
        return;
      }
      const participations = participaciones.data as { conversation_id: string; last_read_at: string | null }[];

      const convIds = participations.map((p: any) => p.conversation_id);
      const lastReadMap: Record<string, string | null> = {};
      participations.forEach((p: any) => { lastReadMap[p.conversation_id] = p.last_read_at; });

      // Batch: conversations, all participants, and the last message of each chat.
      // get_last_messages devuelve UNA fila por conversación (LATERAL sobre el
      // índice). Antes esto era un lote global de los N*2 mensajes más nuevos +
      // una petición suelta por cada chat que no apareciera: 11,4 peticiones por
      // refresco medidas en prod, y los chats de más se quedaban sin vista previa.
      const [convsResult, allParticipantsResult, lastMsgsResult] = await Promise.all([
        supabase
          .from("chat_conversations")
          .select("*")
          .in("id", convIds)
          .order("updated_at", { ascending: false }),
        supabase
          .from("chat_participants")
          .select("*")
          .in("conversation_id", convIds),
        lastMsgsP,
      ]);

      // Las tres tienen que llegar. Si falla la de vistas previas y se siguiera
      // igual, el filtro de abajo escondería todos los DMs que no creó uno
      // (los toma por "sin mensajes"); si falla la de participantes, todo el
      // mundo sale como "Usuario". Mejor no tocar nada y reintentar después.
      const fallida = [convsResult, allParticipantsResult, lastMsgsResult].find(
        (r) => queHacerConLaCarga(r as { error: unknown; data: unknown[] | null }) === "abortar",
      );
      if (fallida) {
        console.error("[useChat] no pude cargar la lista:", fallida.error?.message ?? "sin datos");
        abortada = true;
        return;
      }

      const convs = convsResult.data!;
      const allParticipants = allParticipantsResult.data;

      // Un chat sin mensajes simplemente no viene en la respuesta y se queda sin
      // vista previa, igual que antes.
      const lastMessageMap: Record<string, ChatMessage> = {};
      for (const msg of (lastMsgsResult.data ?? []) as ChatMessage[]) {
        lastMessageMap[msg.conversation_id] = msg;
      }

      // Server-side unread counts — single RPC call
      const unreadMap: Record<string, number> = {};
      const noLeidos = await noLeidosP;
      // Si falla, se aborta como las otras cuatro peticiones. Antes seguía con
      // el mapa vacío y TODAS las burbujas de no leídos saltaban a 0 hasta el
      // siguiente refresco.
      if (queHacerConLaCarga(noLeidos as { error: unknown; data: unknown[] | null }) === "abortar") {
        console.error("[useChat] no pude cargar los no leídos:", noLeidos.error?.message ?? "sin datos");
        abortada = true;
        return;
      }
      for (const row of (noLeidos.data ?? []) as any[]) {
        unreadMap[row.conversation_id] = row.unread_count || 0;
      }

      const perfiles = await perfilesP;
      const participantesPorConversacion: Record<string, number> = {};
      for (const p of (allParticipants || []) as { conversation_id: string }[]) {
        participantesPorConversacion[p.conversation_id] = (participantesPorConversacion[p.conversation_id] ?? 0) + 1;
      }
      const vistos = vistosDeLaLista({
        yo: user.id,
        ultimos: (lastMsgsResult.data ?? []) as ChatMessage[],
        participantesPorConversacion,
        filas: await recibosP,
        anteriores: vistosAntes,
      });
      const enriched: ConversationWithDetails[] = convs.map((conv: any) => {
        const convParticipants = (allParticipants || []).filter(
          (p: any) => p.conversation_id === conv.id
        );

        const lastMessage = lastMessageMap[conv.id];

        let displayName = conv.name || "";
        if (conv.type === "direct") {
          const otherParticipant = convParticipants.find(
            (p: any) => p.user_id !== user.id
          );
          if (otherParticipant) {
            displayName = profileName(perfiles[otherParticipant.user_id]);
          }
        }

        return {
          ...conv,
          participants: convParticipants.map((p: any) => ({
            ...p,
            profile: perfiles[p.user_id],
          })),
          lastMessage,
          ultimoVisto: vistos[conv.id],
          unreadCount: unreadMap[conv.id] || 0,
          displayName,
        } as ConversationWithDetails;
      });

      // Filter: hide direct chats from the non-creator until a message is sent
      const visible = enriched.filter(conv => {
        if (conv.type === "direct" && conv.created_by !== user.id && !conv.lastMessage) {
          return false;
        }
        return true;
      });

      visible.sort((a, b) => {
        const aTime = a.lastMessage?.created_at || a.updated_at;
        const bTime = b.lastMessage?.created_at || b.updated_at;
        return new Date(bTime).getTime() - new Date(aTime).getTime();
      });

      setConversations(visible);
      cargadoParaRef.current = user.id;
    } finally {
      // Si la PRIMERA carga falló, se deja "Cargando…" en vez de un "Inicia una
      // conversación" falso. El poll de 20 s y volver al primer plano vuelven a
      // intentar, y ahí sí se apaga.
      if (primeraVez && !abortada) setLoading(false);
    }
    // loadProfiles es estable (useCallback sin deps): va acá porque ahora se
    // usa adentro para reintentar cuando el mapa quedó vacío.
  }, [user, loadProfiles]);

  useEffect(() => {
    // Perfiles y lista salen a la vez; la lista espera el mapa recién al armarse.
    void loadConversations(loadProfiles());
  }, [loadProfiles, loadConversations]);

  // Realtime subscription for conversation sync
  useEffect(() => {
    if (!user) return;

    // Throttled reload: avoid debounce starvation under high event volume
    const pendingReloadRef = { timer: null as ReturnType<typeof setTimeout> | null };
    const scheduleConversationsReload = (immediate = false) => {
      if (pendingReloadRef.timer) {
        if (!immediate) return;
        clearTimeout(pendingReloadRef.timer);
        pendingReloadRef.timer = null;
      }

      const delay = immediate ? 50 : 350;
      pendingReloadRef.timer = setTimeout(() => {
        pendingReloadRef.timer = null;
        void loadConversations();
      }, delay);
    };

    const isKnownConversation = (conversationId?: string | null) => {
      if (!conversationId) return false;
      return conversationsRef.current.some((c) => c.id === conversationId);
    };

    // Un mensaje de una conversación que la lista no tiene: un directo que alguien
    // (o una integración, que lo abre con el primer mensaje en la misma
    // transacción) acaba de abrir conmigo, o uno que la lista escondía por no
    // tener mensajes. Realtime solo manda los de conversaciones donde estoy, así
    // que vale recargar. Una vez por conversación cada RECARGA_DESCONOCIDA_MS: si
    // la recarga no la trae (no debería), los mensajes siguientes no disparan una
    // recarga cada uno; el poll de la lista sigue de red.
    const recargasPorDesconocida = new Map<string, number>();
    const recargarPorDesconocida = (conversationId: string) => {
      const ahora = Date.now();
      const ultima = recargasPorDesconocida.get(conversationId);
      if (ultima !== undefined && ahora - ultima < RECARGA_DESCONOCIDA_MS) return;
      recargasPorDesconocida.set(conversationId, ahora);
      scheduleConversationsReload();
    };

    // Inline update: when a new message arrives, update the sidebar without full reload
    const updateConversationWithMessage = (msg: any) => {
      if (!msg?.conversation_id || msg.is_deleted) return;

      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === msg.conversation_id);
        if (idx === -1) return prev;

        const conv = prev[idx];
        const isMine = msg.sender_id === user.id;
        const updated = {
          ...conv,
          lastMessage: msg as ChatMessage,
          // Mío y recién salido: ✓ hasta que la próxima recarga traiga sus recibos.
          ultimoVisto: isMine ? { messageId: msg.id, estado: "enviado" as const } : undefined,
          updated_at: msg.created_at,
          unreadCount: isMine ? conv.unreadCount : conv.unreadCount + 1,
        };

        const next = [...prev];
        next.splice(idx, 1);
        next.unshift(updated);
        return next;
      });
    };

    // Las escuchas van por el CANAL DEL CHAT (canalDelChat.ts), UNO por pestaña
    // para la lista, los avisos, el globito y las menciones. Antes esta lista
    // abría su propio canal con ocho escuchas y los otros tres hooks
    // repetían las del INSERT de chat_messages y el UPDATE de chat_participants:
    // Realtime corre la RLS una vez por escucha por cada fila que cambia, así que
    // cada mensaje costaba el triple. Ese canal revive solo (espera creciente y
    // canal nuevo al volver del segundo plano) y avisa `alSuscribir` cada vez que
    // queda conectado: ahí se recarga la lista, como antes con el canal propio.
    const dejarDeEscuchar = registrarEnElCanalDelChat(user.id, {
      current: {
        "chat_messages:INSERT": (payload) => {
          const msg = payload.new as any;
          if (!isKnownConversation(msg?.conversation_id)) {
            if (msg?.conversation_id && !msg.is_deleted) recargarPorDesconocida(msg.conversation_id);
            return;
          }
          updateConversationWithMessage(msg);
          // El "entregado" (✓✓ gris) ya NO se marca aquí: useMessengerNotifications
          // recibe este mismo evento en esta misma pestaña y lo marca SIEMPRE,
          // también en conversaciones que la lista todavía no cargó. Eran dos
          // upserts idénticos por cada mensaje ajeno y por pestaña.
        },
        "chat_messages:UPDATE": (payload) => {
          const msg = payload.new as any;
          if (!isKnownConversation(msg?.conversation_id)) return;

          setConversations((prev) => {
            const conv = prev.find((c) => c.id === msg.conversation_id);
            if (!conv) return prev;

            // If this was the lastMessage and it got soft-deleted, refresh latest message
            if (conv.lastMessage?.id === msg.id && msg.is_deleted) {
              scheduleConversationsReload();
              return prev;
            }

            if (conv.lastMessage?.id === msg.id) {
              return prev.map((c) =>
                c.id === msg.conversation_id
                  ? { ...c, lastMessage: msg as ChatMessage }
                  : c
              );
            }
            return prev;
          });
        },
        "chat_participants:INSERT": (payload) => {
          const newRow = payload.new as any;
          if (!newRow?.conversation_id) return;

          const isForMe = newRow.user_id === user.id;
          if (isForMe) {
            scheduleConversationsReload(true);
            return;
          }

          if (!isKnownConversation(newRow.conversation_id)) return;

          setConversations((prev) =>
            prev.map((conv) => {
              if (conv.id !== newRow.conversation_id) return conv;
              if (conv.participants.some((p) => p.user_id === newRow.user_id)) return conv;

              return {
                ...conv,
                participants: [
                  ...conv.participants,
                  {
                    ...newRow,
                    profile: profilesRef.current[newRow.user_id],
                  },
                ],
              };
            })
          );
        },
        // Llega SOLO la baja de MI fila (filtro user_id=eq.<yo>): me sacaron de
        // un grupo, salí desde otra pestaña o borraron la conversación entera
        // (delete_conversation_cascade borra las participaciones una por una).
        // De un borrado Realtime manda solo la llave (`old.id`): con la RLS
        // prendida recorta el resto. Por eso se busca por el id de la fila y se
        // recarga igual, que es lo que manda. Esto reemplaza las tres escuchas de
        // DELETE sin filtro que había (mensajes, participantes, conversaciones):
        // le traían a cada pestaña los borrados de toda la base y dos de ellas
        // leían `old.conversation_id`, que en prod nunca llega (canalDelChat.ts).
        "chat_participants:DELETE": (payload) => {
          const idFila = (payload.old as { id?: string } | null)?.id;
          if (idFila) {
            setConversations((prev) =>
              prev.filter(
                (conv) => !conv.participants.some((p) => p.id === idFila && p.user_id === user.id),
              ),
            );
          }
          scheduleConversationsReload(true);
        },
        // Llega SOLO mi fila: el canal la filtra por user_id en el servidor. La
        // de los demás cambia cada vez que alguien lee (~534 veces por hora en
        // prod) y a esta lista solo le servía para el rol que muestra el panel de
        // miembros, que ahora la escucha él mismo, filtrada por su conversación y
        // solo mientras está abierto (GroupMembersPanel.tsx).
        "chat_participants:UPDATE": (payload) => {
          const row = payload.new as any;
          if (!row?.conversation_id || row.user_id !== user.id) return;

          const old = payload.old as any;
          if (
            old &&
            row.last_read_at !== old.last_read_at &&
            row.is_muted === old.is_muted &&
            row.notifications_mode === old.notifications_mode &&
            row.role === old.role
          ) {
            return; // Skip read-receipt-only updates
          }
          scheduleConversationsReload(true);
        },
        // Llegan SOLO las de grupos (filtro type=eq.group): de aquí se copian
        // nombre, foto y descripción, que un directo no tiene. Con cada mensaje
        // se toca `updated_at` de su conversación, y el 75 % son de directos.
        "chat_conversations:UPDATE": (payload) => {
          const updated = payload.new as any;
          if (!isKnownConversation(updated?.id)) return;

          setConversations((prev) => {
            const idx = prev.findIndex((c) => c.id === updated.id);
            if (idx === -1) return prev;
            const patched = {
              ...prev[idx],
              name: updated.name,
              avatar_url: updated.avatar_url,
              description: updated.description,
            };
            if (patched.type === "group" && updated.name) patched.displayName = updated.name;
            const next = [...prev];
            next[idx] = patched;
            return next;
          });
        },
        // Cada SUBSCRIBED recarga, la primera conexión también. Solo ahí: el canal
        // del chat no recarga al caerse, recarga al volver, que es cuando sirve
        // (recargar en los dos daba pares de recargas con <1 s de diferencia en
        // cada reconexión, medido en prod el 10/09).
        alSuscribir: () => { void loadConversations(); },
      },
    });

    // Volver a la pestaña ya NO recarga por sí solo. Si estuvo oculta poco, el
    // canal siguió vivo y la lista está al día; si estuvo oculta ≥30 s (o se cayó
    // la red), el canal del chat se rearma y ESE recarga al quedar SUBSCRIBED.
    // Recargar también aquí duplicaba cada vuelta, y con Cowork y WhatsApp al lado
    // la gente alterna pestañas cada pocos segundos.

    // Fallback sync por si el websocket se cae. El realtime ya trae los cambios en
    // vivo, así que esto es solo red de seguridad → 20s (antes 5s recargaba toda la
    // lista 12×/min de más). visibilitychange + reconexión del canal cubren el resto.
    const pollInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadConversations();
      }
    }, POLL_LISTA_MS);

    return () => {
      if (pendingReloadRef.timer) clearTimeout(pendingReloadRef.timer);
      clearInterval(pollInterval);
      dejarDeEscuchar();
    };
  }, [user, loadConversations]);

  const createDirectChat = useCallback(
    (otherUserId: string, onResolved?: (realId: string) => void): string | null => {
      if (!user) return null;

      // Use ref for up-to-date conversations (avoid stale closures)
      const currentConvs = conversationsRef.current;
      const existing = currentConvs.find(
        (c) =>
          c.type === "direct" &&
          c.participants.some((p) => p.user_id === otherUserId)
      );
      if (existing) return existing.id;

      const newConvId = crypto.randomUUID();
      const now = new Date().toISOString();
      const otherProfile = profilesRef.current[otherUserId];

      const optimisticConv: ConversationWithDetails = {
        id: newConvId,
        type: "direct",
        name: null,
        description: null,
        avatar_url: null,
        created_by: user.id,
        created_at: now,
        updated_at: now,
        participants: [
          {
            id: crypto.randomUUID(),
            conversation_id: newConvId,
            user_id: user.id,
            role: "admin",
            joined_at: now,
            last_read_at: now,
            is_muted: false,
            notifications_mode: "all",
            profile: profilesRef.current[user.id],
          },
          {
            id: crypto.randomUUID(),
            conversation_id: newConvId,
            user_id: otherUserId,
            role: "member",
            joined_at: now,
            last_read_at: null,
            is_muted: false,
            notifications_mode: "all",
            profile: otherProfile,
          },
        ],
        unreadCount: 0,
        displayName: otherProfile?.full_name || "Chat",
      };

      setConversations((prev) => [optimisticConv, ...prev]);

      (async () => {
        // La búsqueda, la creación y la carrera (directo_duplicado) viven en
        // hooks/abrirDirecto.ts. Si no se pudo averiguar si el DM existía, NO se
        // crea nada: un fallo de red leído como "no existe" creaba un segundo DM.
        const r = await abrirDirecto(
          pasosDeSupabase(supabase as unknown as ClienteParaDirecto, user.id),
          user.id,
          otherUserId,
          newConvId,
        );
        if (r.tipo === "creado") return;
        if (r.tipo === "existente") {
          // El DM ya existía en el server (a veces oculto: un directo sin mensajes creado
          // por el otro no aparece en mi lista), o lo acaba de crear el otro. Reapuntamos
          // al id real y reseleccionamos: si ya está en la lista quitamos la optimista;
          // si no, reusamos la optimista con el id real (queda visible: created_by = yo).
          const existingConvId = r.id;
          setConversations((prev) =>
            prev.some((c) => c.id === existingConvId)
              ? prev.filter((c) => c.id !== newConvId)
              : prev.map((c) => (c.id === newConvId ? { ...c, id: existingConvId } : c))
          );
          onResolved?.(existingConvId);
          return;
        }
        setConversations((prev) => prev.filter((c) => c.id !== newConvId));
        if (r.tipo === "sin_saber") {
          console.error("[startDirectChat] no pude comprobar si el DM existía:", r.motivo);
          toast.error(traducir("shared.chat.offlineOpen"));
        } else {
          // La base corta en 100 directos nuevos por persona en 24 horas (20260930230000).
          toast.error(traducir(
            r.motivo.includes("chat_tope_directos")
              ? "shared.chat.directDailyLimit"
              : "shared.chat.errorCreatingConversation",
          ));
        }
      })();

      return newConvId;
    },
    [user]
  );

  const createGroupChat = useCallback(
    (name: string, memberIds: string[], extra: { descripcion?: string | null; soloAdmins?: boolean; fotoUrl?: string | null } = {}): string | null => {
      if (!user) return null;

      const newConvId = crypto.randomUUID();
      const now = new Date().toISOString();

      // Optimistic UI — instant navigation
      const optimisticConv: ConversationWithDetails = {
        id: newConvId,
        type: "group",
        name,
        // Como WhatsApp (30/11/2026): foto, descripción y «solo admins escriben» al crear.
        description: extra.descripcion ?? null,
        avatar_url: extra.fotoUrl ?? null,
        msg_permission: extra.soloAdmins ? "admins" : "all",
        created_by: user.id,
        created_at: now,
        updated_at: now,
        participants: [
          { id: crypto.randomUUID(), conversation_id: newConvId, user_id: user.id, role: "admin", joined_at: now, last_read_at: now, is_muted: false, notifications_mode: "all", profile: profilesRef.current[user.id] },
          ...memberIds.map(id => ({
            id: crypto.randomUUID(), conversation_id: newConvId, user_id: id, role: "member" as const, joined_at: now, last_read_at: null, is_muted: false, notifications_mode: "all" as const, profile: profilesRef.current[id],
          })),
        ],
        unreadCount: 0,
        displayName: name,
      };
      setConversations(prev => [optimisticConv, ...prev]);

      // Background persist — fire and forget
      (async () => {
        const { error: createConvError } = await supabase
          .from("chat_conversations")
          .insert({
            id: newConvId, type: "group", name, created_by: user.id,
            description: extra.descripcion ?? null, avatar_url: extra.fotoUrl ?? null,
            msg_permission: extra.soloAdmins ? "admins" : "all",
          });

        if (createConvError) {
          setConversations(prev => prev.filter(c => c.id !== newConvId));
          // La base corta en 30 grupos nuevos por persona en 24 horas (20260930230000).
          toast.error(traducir(
            createConvError.message?.includes("chat_tope_grupos")
              ? "shared.chat.groupDailyLimit"
              : "shared.chat.errorCreatingGroup",
          ));
          return;
        }

        const { error: addCreatorError } = await supabase.from("chat_participants").insert(
          { conversation_id: newConvId, user_id: user.id, role: "admin" }
        );

        if (addCreatorError) {
          await supabase.from("chat_conversations").delete().eq("id", newConvId);
          setConversations(prev => prev.filter(c => c.id !== newConvId));
          toast.error(traducir("shared.chat.errorCreatingGroup"));
          return;
        }

        if (memberIds.length > 0) {
          const { error: addMembersError } = await supabase.from("chat_participants").insert(
            memberIds.map((id) => ({
              conversation_id: newConvId,
              user_id: id,
              role: "member" as const,
            }))
          );

          if (addMembersError) {
            // Se borra la CONVERSACIÓN mientras quien la creó todavía es participante
            // (la cascada se lleva su participación). Antes se borraba primero la
            // participación: sin ella la política SELECT ya no deja ver la
            // conversación, el DELETE borraba 0 filas sin error y quedaba huérfana.
            // Desde 20260930230000 la base también rechaza aquí a alguien de otra
            // agencia (chat_otra_agencia).
            await supabase.from("chat_conversations").delete().eq("id", newConvId);
            setConversations(prev => prev.filter(c => c.id !== newConvId));
            toast.error(traducir("shared.chat.errorCreatingGroup"));
            return;
          }
        }

        toast.success(traducir("shared.chat.groupCreated", { name }));
      })();

      return newConvId;
    },
    [user]
  );

  const deleteConversation = useCallback(
    async (conversationId: string) => {
      if (!user) return false;

      // Save for rollback
      const prevConversations = conversationsRef.current;

      // Optimistic UI — remove instantly
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));

      try {
        const { error } = await supabase.rpc("delete_conversation_cascade", {
          _conversation_id: conversationId,
        });

        if (error) throw error;

        toast.success(traducir("shared.chat.conversationDeleted"));
        return true;
      } catch (err) {
        console.error("Error deleting conversation:", err);
        toast.error(traducir("shared.chat.errorDeletingConversation"));
        // Rollback: restore previous state
        setConversations(prevConversations);
        return false;
      }
    },
    [user]
  );

  // Clear unread count locally and persist read state immediately
  const markConversationRead = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId && c.unreadCount > 0
          ? { ...c, unreadCount: 0 }
          : c
      )
    );

    if (!user) return;

    // Leído = sus avisos del sistema se van del centro de notificaciones.
    void cerrarNotificacionesDeChat(conversationId);
    supabase
      .from("chat_participants")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .then();
  }, [user]);

  // VOLVER A MARCAR COMO NO LEÍDO (Jhon, 18/09). El no leído lo calcula
  // get_unread_counts como "mensajes de otros posteriores a last_read_at", así
  // que se retrocede last_read_at a justo antes del último mensaje ajeno: queda
  // al menos uno pendiente y el chat vuelve a "No leídos" (y al globo del
  // menú: useUnreadChatCount escucha los UPDATE de chat_participants). Sin
  // mensajes ajenos no hay cómo dejarlo en no leído; quien llama avisa.
  const markConversationUnread = useCallback(
    async (conversationId: string): Promise<"ok" | "sin-mensajes" | "error"> => {
      if (!user) return "error";
      const ultimo = await supabase
        .from("chat_messages")
        .select("created_at")
        .eq("conversation_id", conversationId)
        .neq("sender_id", user.id)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (ultimo.error) return "error";
      if (!ultimo.data) return "sin-mensajes";
      const antes = new Date(new Date(ultimo.data.created_at).getTime() - 1).toISOString();
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId && c.unreadCount === 0 ? { ...c, unreadCount: 1 } : c)),
      );
      const { error } = await supabase
        .from("chat_participants")
        .update({ last_read_at: antes })
        .eq("conversation_id", conversationId)
        .eq("user_id", user.id);
      if (error) {
        setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)));
        return "error";
      }
      return "ok";
    },
    [user],
  );

  // Silenciar / reactivar una conversación (contacto o grupo) para el usuario actual.
  // Actualiza chat_participants.is_muted; el hook global useMessengerNotifications lo respeta
  // para NO sonar/avisar en conversaciones silenciadas (los recibos ✓✓ siguen igual).
  const toggleMute = useCallback(async (conversationId: string, muted: boolean) => {
    if (!user) return;

    const applyMuted = (value: boolean) =>
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                participants: c.participants.map((p) =>
                  p.user_id === user.id ? { ...p, is_muted: value } : p
                ),
              }
            : c
        )
      );

    // Optimista: refleja el cambio en la fila de mi participante al instante.
    applyMuted(muted);

    // Un UPDATE bajo RLS que no matchea ninguna fila NO devuelve error → hay que pedir
    // .select('id') y revisar que efectivamente actualizó algo, o el silencio nos engaña.
    const { data, error } = await supabase
      .from("chat_participants")
      .update({ is_muted: muted })
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .select("id");

    if (error || !data || data.length === 0) {
      applyMuted(!muted); // revertir
      toast.error(traducir(muted ? "shared.chat.couldNotMute" : "shared.chat.couldNotUnmute"));
    }
  }, [user]);

  return {
    conversations,
    loading,
    profiles,
    createDirectChat,
    createGroupChat,
    deleteConversation,
    loadConversations,
    markConversationRead,
    markConversationUnread,
    toggleMute,
  };
}

const PAGE_SIZE = 50;

/** Cada cuánto se repasa la conversación ABIERTA cuando el realtime está caído.
 *  Es la red de seguridad del "hay que refrescar": con el socket muerto, los
 *  mensajes llegan igual en ≤4 s. En vivo no corre (el realtime ya los trae). */
export const REPASO_CAIDO_MS = 4000;

/** EL GUARDIÁN de la conversación abierta (simulacro v2, 19/11/2026: 1 de cada
 *  20 mensajes llegaba ~40 s tarde porque su evento en vivo se perdió y nada lo
 *  buscaba). Mientras la conversación está "tibia" (alguien escribió, tecleó o
 *  la abrió hace menos de CONVERSACION_TIBIA_MS) y se ve en pantalla, se pide
 *  "lo nuevo desde el último mensaje" cada REPASO_ABIERTO_MS aunque la salud
 *  diga "en-vivo". Es una lectura chica (casi siempre vuelve vacía) y solo de la
 *  conversación abierta: un evento perdido llega en ≤5 s, no en 40. */
export const REPASO_ABIERTO_MS = 5000;
// 03/12/2026: el valor vive en lib/muchaGente (lo comparten vistos y reacciones).
export { CONVERSACION_TIBIA_MS };

/**
 * Mezcla filas que llegaron (por el canal en vivo, por el canal de la lista o
 * por un repaso) con lo que hay en pantalla. UNA sola regla para todas las
 * rutas, así un mensaje que llega por dos lados no se duplica nunca:
 *  - si el id ya está, se ignora;
 *  - si es una fila real MÍA (no de una integración) que coincide con una
 *    burbuja optimista (mismo texto, ±5 s), la reemplaza;
 *  - si no, se agrega al final.
 * `optimistas` se actualiza en el lugar (se saca el id reemplazado).
 * Devuelve el MISMO arreglo si no cambió nada (React no re-renderiza).
 */
export function mezclarMensajesNuevos(
  prev: ChatMessage[],
  entrantes: ChatMessage[],
  optimistas: Set<string>,
): ChatMessage[] {
  const tengo = new Set(prev.map((m) => m.id));
  const difMs = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime());
  let out = prev;
  for (const entrante of entrantes) {
    if (!entrante?.id || tengo.has(entrante.id)) continue;
    // El optimista solo lo puede reemplazar la fila que escribí desde la app: un
    // mensaje que mandó MI integración en el mismo instante y con el mismo texto
    // también trae mi sender_id, y si lo tomara, el mío quedaría pintado como
    // «BLU» y el de la integración desaparecería.
    const opt = entrante.api_key_id != null ? undefined : out.find(
      (m) => optimistas.has(m.id) &&
        m.sender_id === entrante.sender_id &&
        m.content === entrante.content &&
        difMs(m.created_at, entrante.created_at) < 5000,
    );
    tengo.add(entrante.id);
    if (opt) {
      optimistas.delete(opt.id);
      out = out.map((m) => (m.id === opt.id ? entrante : m));
    } else {
      out = [...out, entrante];
    }
  }
  return out;
}

export function useMessages(
  conversationId: string | null,
  onNewMessage?: (msg: ChatMessage) => void,
  /** A quién avisarle del tecleo para que se vea en la LISTA (sidebar y
   *  nubecita). Solo conversaciones directas: en grupos se pasa [] — ver
   *  useTypingInbox. El chat abierto y la ventanita NO lo usan: van por
   *  `typing-conv-<id>`, que con un solo aviso llega a todos los miembros. */
  destinatariosDelTecleo?: string[],
) {
  const { user } = useAuth();
  // Salud del realtime del chat (compartida por pestaña): dispara el repaso rápido.
  const salud = useSaludDelChat();
  // Este hook puede montarse varias veces a la vez (la página y cada ventanita del
  // muelle). Cada instancia reporta la salud de SU canal de mensajes bajo una clave
  // propia, para que al desmontar una no borre el estado de otra.
  const fuenteSaludRef = useRef<string>();
  if (!fuenteSaludRef.current) fuenteSaludRef.current = `mensajes:${crypto.randomUUID()}`;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const onNewMessageRef = useRef(onNewMessage);
  const loadMessagesRef = useRef<() => Promise<void>>();
  const optimisticIdsRef = useRef<Set<string>>(new Set());
  // Última vez que hubo movimiento en la conversación abierta (abrirla, un
  // mensaje que entra o sale, el otro tecleando). Decide si el guardián repasa.
  const ultimaActividadRef = useRef(0);
  const [messagesRealtimeVersion, setMessagesRealtimeVersion] = useState(0);
  // Al volver del segundo plano: canal nuevo + recarga para traer lo que llegó
  // mientras el socket estaba muerto (el canal de mensajes no recarga solo).
  useReanudarAlVolver(() => {
    setMessagesRealtimeVersion((v) => v + 1);
    void loadMessagesRef.current?.();
  });
  const messagesRealtimeRetryRef = useRef(0);
  const messagesRealtimeReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Ref for loadOlderMessages to avoid stale closure on `messages`
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;
  // Id de la conversación activa AHORA — para descartar respuestas tardías de un load de una
  // conversación anterior que pisarían los mensajes del chat activo (carrera al cambiar de chat).
  const currentConvRef = useRef<string | null>(conversationId);
  currentConvRef.current = conversationId;
  onNewMessageRef.current = onNewMessage;

  // De qué conversación son los mensajes que hay en pantalla. Sirve para decidir,
  // cuando una carga falla, si lo que hay se conserva (es de ESTE chat: recarga)
  // o se limpia (es de OTRO chat: no puede quedar bajo este encabezado).
  const mensajesDeRef = useRef<string | null>(null);
  // Reintento con espera creciente cuando la carga falla (ver esperaDeReintento).
  const intentosCargaRef = useRef(0);
  const reintentoCargaRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cargaFallidaRef = useRef(false);

  // Load initial messages
  const loadMessages = useCallback(async () => {
    if (!conversationId) {
      setMessages([]);
      setHasMore(true);
      return;
    }
    setLoading(true);
    // true mientras haya un reintento programado: el spinner se queda encendido.
    let reintentando = false;
    try {
      const res = await supabase
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(PAGE_SIZE);

      // Si cambiaron de conversación mientras cargaba, descartar (no pisar el chat activo).
      if (conversationId !== currentConvRef.current) return;

      // Un fallo de red NO es "no hay mensajes". Antes `(data || [])` dejaba el
      // chat abierto en blanco y nada lo recargaba hasta cambiar de chat (Grace,
      // 10/09: "no salían los chats ni nada").
      if (queHacerConLaCarga(res) === "abortar") {
        console.error("[useMessages] no pude cargar los mensajes:", res.error?.message ?? "sin datos");
        cargaFallidaRef.current = true;
        // Lo que hay en pantalla: si es de OTRO chat se limpia; si es de este, se conserva.
        if (mensajesDeRef.current !== conversationId) setMessages([]);
        const espera = esperaDeReintento(intentosCargaRef.current++);
        if (espera !== null) {
          reintentando = true;
          reintentoCargaRef.current = setTimeout(() => {
            if (currentConvRef.current === conversationId) void loadMessagesRef.current?.();
          }, espera);
        }
        return;
      }
      intentosCargaRef.current = 0;
      cargaFallidaRef.current = false;
      ultimaActividadRef.current = Date.now();
      const data = res.data;
      const sorted = ((data as ChatMessage[]) || []).reverse();
      setMessages(sorted);
      mensajesDeRef.current = conversationId;
      setHasMore((data?.length || 0) >= PAGE_SIZE);
      optimisticIdsRef.current.clear();

      // Restaurar mensajes propios NO confirmados (persistidos) para que sobrevivan a recargar.
      // Se muestran como 'failed' (reintentables); el evento 'online' los reintenta solo.
      if (user) {
        const restored: ChatMessage[] = pendingForConversation(user.id, conversationId).map((p) => ({
          id: p.optimisticId, conversation_id: p.conversationId, sender_id: user.id,
          content: p.content, type: p.type as ChatMessage["type"], file_url: p.fileUrl || null,
          file_name: p.fileName || null, file_size: null, reply_to_id: p.replyToId || null,
          album_id: p.albumId || null, is_thread_reply: !!p.isThreadReply,
          content_rich: (p.contentRich as ChatMessage["content_rich"]) ?? null,
          // Lo escribí yo desde la app: sin marca de API.
          api_key_id: null, api_display_name: null,
          is_edited: false, is_deleted: false, created_at: p.createdAt, updated_at: p.createdAt,
          _localStatus: "failed",
        }));
        if (restored.length) {
          restored.forEach((m) => optimisticIdsRef.current.add(m.id));
          setMessages((prev) => {
            const have = new Set(prev.map((m) => m.id));
            return [...prev, ...restored.filter((m) => !have.has(m.id))];
          });
        }
      }

      // Backfill "entregado": al abrir la conversación, marcar como entregados los mensajes
      // de otros (los que llegaron mientras no estábamos conectados/mirando).
      if (user) {
        void markMessagesDelivered(user.id, sorted.filter(m => m.sender_id !== user.id).map(m => m.id));
      }

      // Mark as read
      if (user) {
        void cerrarNotificacionesDeChat(conversationId);
        supabase
          .from("chat_participants")
          .update({ last_read_at: new Date().toISOString() })
          .eq("conversation_id", conversationId)
          .eq("user_id", user.id)
          .then();
      }
    } finally {
      // Solo el load de la conversación vigente controla el spinner — y si hay un
      // reintento en camino, se queda encendido en vez de mostrar un vacío falso.
      if (conversationId === currentConvRef.current && !reintentando) setLoading(false);
    }
  }, [conversationId, user]);

  // Keep ref updated for use inside effects without triggering re-subscriptions
  loadMessagesRef.current = loadMessages;

  // RELECTURA LIGERA para el poll de caída: trae SOLO lo que llegó después del
  // último mensaje REAL que ya tenemos y lo mezcla (dedup + reconcilia optimistas,
  // igual que el canal en vivo). A diferencia de loadMessages, NO reemplaza la
  // lista (no colapsa el historial que el usuario subió a leer ni resetea
  // `hasMore`) y NO reescribe last_read_at ni re-marca "entregado" en cada tick:
  // esas escrituras (sobre las tablas más sensibles) quedan para abrir la
  // conversación y para el canal en vivo. Así la red de seguridad SOLO lee.
  const traerNuevosMensajes = useCallback(async () => {
    const convId = currentConvRef.current;
    if (!convId) return;
    const actuales = messagesRef.current;
    // Ancla: el mensaje real (no optimista) más nuevo en pantalla.
    const ancla = [...actuales].reverse().find((m) => !optimisticIdsRef.current.has(m.id));
    if (!ancla) { void loadMessagesRef.current?.(); return; }
    const res = await supabase
      .from("chat_messages")
      .select("*")
      .eq("conversation_id", convId)
      .gte("created_at", ancla.created_at) // gte + dedup: no se pierde un empate de milisegundos
      .order("created_at", { ascending: true })
      .limit(PAGE_SIZE);
    if (convId !== currentConvRef.current) return; // cambió de chat mientras cargaba
    // Un fallo NO es "no llegó nada": no se toca lo que hay, el próximo tick reintenta.
    if (queHacerConLaCarga(res) === "abortar") return;
    const entrantes = (res.data as ChatMessage[]) || [];
    if (entrantes.length === 0) return;
    ultimaActividadRef.current = Date.now();
    setMessages((prev) => mezclarMensajesNuevos(prev, entrantes, optimisticIdsRef.current));
    // "Entregado" SOLO para los que de verdad llegaron de otros (barato y correcto,
    // como el canal en vivo): sin mensajes nuevos no escribe nada.
    if (user) {
      const deOtros = entrantes.filter((m) => m.sender_id !== user.id).map((m) => m.id);
      if (deOtros.length) void markMessagesDelivered(user.id, deOtros);
    }
  }, [user]);
  const traerNuevosRef = useRef(traerNuevosMensajes);
  traerNuevosRef.current = traerNuevosMensajes;

  // Al volver la red, si la última carga falló, se reintenta. Los reintentos con
  // espera cubren cortes cortos (~1 min); este cubre los largos.
  useEffect(() => {
    const alVolverLaRed = () => {
      if (cargaFallidaRef.current) void loadMessagesRef.current?.();
    };
    window.addEventListener("online", alVolverLaRed);
    return () => window.removeEventListener("online", alVolverLaRed);
  }, []);

  // Load older messages (infinite scroll) — uses ref to avoid re-creation
  const loadOlderMessages = useCallback(async () => {
    if (!conversationId || loadingMore) return;
    const currentMessages = messagesRef.current;
    if (currentMessages.length === 0) return;
    
    setLoadingMore(true);
    const oldestMessage = currentMessages[0];
    
    try {
      const res = await supabase
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .lt("created_at", oldestMessage.created_at)
        .order("created_at", { ascending: false })
        .limit(PAGE_SIZE);

      if (conversationId !== currentConvRef.current) return; // cambió de chat mientras cargaba
      // Un fallo no es "ya no hay más": se deja hasMore como está y el próximo
      // scroll lo vuelve a intentar. Antes se apagaba y el historial quedaba
      // cortado hasta reabrir el chat.
      if (queHacerConLaCarga(res) === "abortar") {
        console.error("[useMessages] no pude cargar mensajes anteriores:", res.error?.message ?? "sin datos");
        return;
      }
      const data = res.data;
      if (data && data.length > 0) {
        const older = (data as ChatMessage[]).reverse();
        setMessages(prev => [...older, ...prev]);
        setHasMore(data.length >= PAGE_SIZE);
      } else {
        setHasMore(false);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [conversationId, loadingMore]);

  useEffect(() => {
    loadMessages();
    return () => {
      // Cambió el chat (o se desmontó): el reintento pendiente era del anterior.
      if (reintentoCargaRef.current) clearTimeout(reintentoCargaRef.current);
      reintentoCargaRef.current = null;
      intentosCargaRef.current = 0;
    };
  }, [loadMessages]);

  // Al recuperar conexión, reintentar automáticamente los mensajes fallidos.
  const retryMessageRef = useRef<((id: string) => void) | null>(null);
  useEffect(() => {
    const handleOnline = () => {
      messagesRef.current
        .filter((m) => m._localStatus === "failed")
        .forEach((m) => retryMessageRef.current?.(m.id));
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, []);

  // Realtime messages with resilient reconnection
  useEffect(() => {
    if (!conversationId || !user?.id) return;
    const userId = user.id;

    const scheduleMessagesReconnect = () => {
      if (messagesRealtimeReconnectTimerRef.current) return;

      messagesRealtimeRetryRef.current += 1;
      const delay = Math.min(1000 * Math.pow(2, messagesRealtimeRetryRef.current), 15000);

      messagesRealtimeReconnectTimerRef.current = setTimeout(() => {
        messagesRealtimeReconnectTimerRef.current = null;
        void loadMessagesRef.current?.();
        setMessagesRealtimeVersion((v) => v + 1);
      }, delay);
    };

    let cancelado = false;
    const channel = supabase
      .channel(`messages-${conversationId}-${messagesRealtimeVersion}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const newMsg = payload.new as ChatMessage;
          ultimaActividadRef.current = Date.now();
          setMessages((prev) => mezclarMensajesNuevos(prev, [newMsg], optimisticIdsRef.current));

          if (newMsg.sender_id !== userId) {
            onNewMessageRef.current?.(newMsg);
            if (document.hasFocus()) {
              void cerrarNotificacionesDeChat(conversationId);
              supabase
                .from("chat_participants")
                .update({ last_read_at: new Date().toISOString() })
                .eq("conversation_id", conversationId)
                .eq("user_id", userId)
                .then();
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updated = payload.new as ChatMessage;
          setMessages((prev) =>
            prev.map((m) => (m.id === updated.id ? updated : m))
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "DELETE",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const deletedId = (payload.old as any)?.id;
          if (deletedId) {
            setMessages((prev) => prev.filter((m) => m.id !== deletedId));
          }
        }
      )
      .subscribe((status) => {
        if (cancelado) return;
        if (status === "SUBSCRIBED") {
          messagesRealtimeRetryRef.current = 0;
          if (messagesRealtimeReconnectTimerRef.current) {
            clearTimeout(messagesRealtimeReconnectTimerRef.current);
            messagesRealtimeReconnectTimerRef.current = null;
          }
          // La conversación abierta entrega: así "en-vivo" global no se declara
          // hasta que ESTE canal (no solo el de la lista) esté arriba.
          reportarSaludDelChat(fuenteSaludRef.current!, "en-vivo");
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          reportarSaludDelChat(fuenteSaludRef.current!, "reconectando");
          scheduleMessagesReconnect();
        }
      });

    // Mark as read when window regains focus
    const handleFocus = () => {
      // Volver a la ventana = ponerse al día de una (si un evento se perdió).
      void traerNuevosRef.current?.();
      void cerrarNotificacionesDeChat(conversationId);
      supabase
        .from("chat_participants")
        .update({ last_read_at: new Date().toISOString() })
        .eq("conversation_id", conversationId)
        .eq("user_id", userId)
        .then();
    };
    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
      if (messagesRealtimeReconnectTimerRef.current) {
        clearTimeout(messagesRealtimeReconnectTimerRef.current);
        messagesRealtimeReconnectTimerRef.current = null;
      }
      cancelado = true;
      // Dejar de pesar en la salud global: esta conversación ya no está abierta.
      reportarSaludDelChat(fuenteSaludRef.current!, "conectando");
      supabase.removeChannel(channel);
    };
  }, [conversationId, user?.id, messagesRealtimeVersion]);

  // ── POLL ADAPTATIVO · la red de seguridad del "hay que refrescar" ──────────
  //
  // El canal de esta conversación comparte el websocket del chat; cuando ese se
  // cae, la salud pasa a "reconectando". SOLO entonces —y con la pestaña a la
  // vista— repasamos la conversación abierta cada 4 s, así los mensajes llegan
  // igual aunque el socket esté muerto, sin que nadie recargue. En vivo no corre:
  // el realtime ya los trae (red extra solo cuando cae, como se decidió).
  useEffect(() => {
    if (!conversationId || salud !== "reconectando") return;
    const repasar = () => {
      if (document.visibilityState === "visible") void traerNuevosRef.current?.();
    };
    repasar(); // de una, sin esperar el primer turno
    const id = window.setInterval(repasar, REPASO_CAIDO_MS);
    const alVolverAVer = () => { if (document.visibilityState === "visible") repasar(); };
    document.addEventListener("visibilitychange", alVolverAVer);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alVolverAVer);
    };
  }, [conversationId, salud]);

  // ── EL GUARDIÁN · que ningún mensaje llegue más de ~5 s tarde ──────────────
  //
  // El poll de arriba solo corre cuando se SABE que el realtime cayó. Pero un
  // evento también se pierde con el canal "en vivo" (el socket muerto en
  // silencio antes de que el latido lo note, o un evento que el servidor no
  // entregó): en el simulacro v2 eso era 1 de cada 20 mensajes, ~40 s tarde.
  // Tres redes, de la más barata a la más cara:
  //  1. el canal de la LISTA (ya abierto en el AppShell, sin costo extra) también
  //     recibe cada mensaje: si es de esta conversación, se mezcla por id;
  //  2. al volver la red o la ventana, repaso inmediato;
  //  3. con la conversación tibia y a la vista, repaso cada REPASO_ABIERTO_MS.
  useEscuchaDelChat(user?.id, {
    "chat_messages:INSERT": ({ new: fila }) => {
      const msg = fila as ChatMessage;
      if (!msg?.id || msg.conversation_id !== currentConvRef.current) return;
      ultimaActividadRef.current = Date.now();
      setMessages((prev) => mezclarMensajesNuevos(prev, [msg], optimisticIdsRef.current));
    },
  });

  useEffect(() => {
    if (!conversationId) return;
    const alVolverLaRed = () => void traerNuevosRef.current?.();
    window.addEventListener("online", alVolverLaRed);
    // Si el realtime está caído ya repasa el poll de arriba (cada 4 s): no doblar.
    if (salud === "reconectando") return () => window.removeEventListener("online", alVolverLaRed);
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - ultimaActividadRef.current > CONVERSACION_TIBIA_MS) return;
      // Sin un mensaje real de ancla, traerNuevos recargaría todo (y marcaría
      // leído): en un chat vacío quedan el canal en vivo y el de la lista.
      if (!messagesRef.current.some((m) => !optimisticIdsRef.current.has(m.id))) return;
      void traerNuevosRef.current?.();
    }, REPASO_ABIERTO_MS);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("online", alVolverLaRed);
    };
  }, [conversationId, salud]);

  // UN freno para las dos rutas. A 3s son 0,33 avisos/s por persona: lejísimos
  // del uno-por-tecla que cortó el socket en #1605.
  //
  // A diferencia del freno de presencia que había antes, este casi no puede
  // hacer daño si se desincroniza: al no refrescar, el aviso caduca solo por el
  // TTL del receptor. El efecto de abajo lo reinicia en cada conversación.
  const REFRESCO_TYPING_MS = 3000;
  const ultimoAvisoRef = useRef<{ valor: boolean; en: number }>({ valor: false, en: 0 });

  // ── Indicador "está escribiendo" — BROADCAST, no presencia ───────────────
  //
  // Esto era un canal de PRESENCIA (`typing-<conv>`) y fue el origen de cuatro
  // incidentes seguidos: #1603 (recrear el mismo topic mientras el viejo se
  // iba), #1605 (una publicación por tecla → Supabase corta el SOCKET ENTERO),
  // #1611 (el canal quedaba `closed` sin avisar) y #1613 (el freno se
  // desincronizaba en cada rejoin). Y aun con todo eso arreglado, en prod
  // seguía llegando tarde o directamente no llegando.
  //
  // Lo que lo decidió fue una comparación limpia: cuando la LISTA pasó a
  // broadcast (#1614) empezó a funcionar perfecto, mientras la cabecera
  // —misma pantalla, misma red, misma conversación— seguía fallando. Así que
  // la presencia se va y queda un solo mecanismo.
  //
  // Con broadcast NO hay estado de cliente que mantener sincronizado: ni
  // `track()`, ni `presenceState()`, ni un freno que pueda mentir. Llega el
  // aviso y caduca por TTL.
  //
  // ⚠️ Aun así hace falta rearmar, y por una razón que NO es la de #1611:
  // `closed` es TERMINAL en realtime-js. Su `_onClose` hace `rejoinTimer.reset()`,
  // deja `state='closed'` y saca el canal de `socket.channels`; y `_onError`
  // retorna temprano si `_isClosed()`. O sea que NADIE lo vuelve a unir, ni
  // siquiera cuando el socket reconecta (el rejoin automático cubre `errored`,
  // no `closed`). Y sin pasar callback a `subscribe()` ni nos enteraríamos: los
  // handlers que traducen a CLOSED se registran DENTRO de subscribe y solo si
  // hay callback.
  //
  // Rearmar acá sí es seguro, a diferencia de lo que costó #1603: ya no hay
  // estado de cliente que reconciliar, y como `_onClose` YA sacó el canal del
  // array, el `supabase.channel(mismo topic)` del remonte devuelve un objeto
  // NUEVO — no el zombi en `leaving` que envenenaba el topic.
  const [versionTecleo, setVersionTecleo] = useState(0);

  useEffect(() => {
    const userId = user?.id;
    if (!conversationId || !userId) return;

    // Conversación nueva: el freno arranca limpio. Sin esto, cambiar de chat
    // antes de 3s se traga el primer aviso del chat nuevo — justo el síntoma de
    // #1613, y ahora en las dos rutas a la vez porque el freno es compartido.
    ultimoAvisoRef.current = { valor: false, en: 0 };

    let cancelado = false;
    let reintento: ReturnType<typeof setTimeout> | null = null;
    const vencimientos = new Map<string, ReturnType<typeof setTimeout>>();

    const quitar = (quien: string) => {
      setTypingUsers((prev) => (prev.includes(quien) ? prev.filter((u) => u !== quien) : prev));
    };

    const canal = supabase
      .channel(topicTecleoConversacion(conversationId))
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const quien = (payload as { u?: string } | undefined)?.u;
        const escribiendo = (payload as { t?: boolean } | undefined)?.t;
        if (!quien || quien === userId) return;

        const anterior = vencimientos.get(quien);
        if (anterior) clearTimeout(anterior);
        vencimientos.delete(quien);

        if (!escribiendo) {
          quitar(quien);
          return;
        }

        ultimaActividadRef.current = Date.now();
        setTypingUsers((prev) => (prev.includes(quien) ? prev : [...prev, quien]));
        vencimientos.set(
          quien,
          setTimeout(() => {
            vencimientos.delete(quien);
            quitar(quien);
          }, TTL_TECLEO_MS),
        );
      });

    canal.subscribe((status) => {
      if (cancelado) return;
      if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        setTypingUsers([]);
        if (reintento) clearTimeout(reintento);
        reintento = setTimeout(() => {
          reintento = null;
          setVersionTecleo((v) => v + 1);
        }, 1000);
      }
    });

    return () => {
      cancelado = true;
      if (reintento) clearTimeout(reintento);
      vencimientos.forEach((t) => clearTimeout(t));
      vencimientos.clear();
      // Si me estaba anunciando como "escribiendo", avisar que ya NO antes de
      // soltar el canal. Si no, del otro lado quedo pegado hasta que venza el
      // TTL. (El caso que no cubre nadie es la pestaña que muere de golpe: ahí
      // el TTL es la única red, y son 5s como mucho.)
      if (ultimoAvisoRef.current.valor) {
        publicarTecleoEnConversacion(conversationId, userId, false);
        publicarTecleo(destinatariosRef.current, conversationId, userId, false);
        ultimoAvisoRef.current = { valor: false, en: 0 };
      }
      supabase.removeChannel(canal);
      setTypingUsers([]);
    };
  }, [conversationId, user?.id, versionTecleo]);

  // Envío real, compartido por sendMessage y el reintento. Marca 'sending'; en éxito reemplaza
  // el optimista por la fila real (o lo quita si el realtime ya lo insertó) y limpia la cola
  // persistente; en offline/error deja el mensaje como 'failed' (queda persistido → reintentable).
  const performSend = useCallback(
    async (p: {
      optimisticId: string; conversationId: string; content: string;
      type: ChatMessage["type"]; fileUrl?: string; fileName?: string; replyToId?: string;
      albumId?: string; isThreadReply?: boolean; contentRich?: unknown;
    }) => {
      if (!user) return;
      setMessages((prev) => prev.map((m) => (m.id === p.optimisticId ? { ...m, _localStatus: "sending" } : m)));

      if (!navigator.onLine) {
        setMessages((prev) => prev.map((m) => (m.id === p.optimisticId ? { ...m, _localStatus: "failed" } : m)));
        return;
      }

      const { data, error } = await supabase.from("chat_messages").insert({
        conversation_id: p.conversationId,
        sender_id: user.id,
        content: p.content,
        type: p.type,
        file_url: p.fileUrl || null,
        file_name: p.fileName || null,
        reply_to_id: p.replyToId || null,
        album_id: p.albumId || null,
        is_thread_reply: !!p.isThreadReply,
        content_rich: (p.contentRich ?? null) as never,
      }).select().single();

      if (error || !data) {
        setMessages((prev) => prev.map((m) => (m.id === p.optimisticId ? { ...m, _localStatus: "failed" } : m)));
        return;
      }

      optimisticIdsRef.current.delete(p.optimisticId);
      removePending(user.id, p.optimisticId);
      const real = data as ChatMessage;
      setMessages((prev) =>
        prev.some((m) => m.id === real.id)
          ? prev.filter((m) => m.id !== p.optimisticId)   // el realtime ya lo insertó → sin duplicar
          : prev.map((m) => (m.id === p.optimisticId ? real : m))
      );
      supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", p.conversationId).then();
    },
    [user]
  );

  const sendMessage = useCallback(
    async (
      content: string,
      type: ChatMessage["type"] = "text",
      fileUrl?: string,
      fileName?: string,
      replyToId?: string,
      albumId?: string,
      isThreadReply?: boolean,
      contentRich?: unknown
    ) => {
      if (!conversationId || !user) return;
      const optimisticId = crypto.randomUUID();
      const now = new Date().toISOString();
      optimisticIdsRef.current.add(optimisticId);
      const optimisticMsg: ChatMessage = {
        id: optimisticId, conversation_id: conversationId, sender_id: user.id,
        content, type, file_url: fileUrl || null, file_name: fileName || null, file_size: null,
        reply_to_id: replyToId || null, album_id: albumId || null, is_thread_reply: !!isThreadReply,
        content_rich: (contentRich as ChatMessage["content_rich"]) ?? null,
        // Lo escribo yo desde la app: sin marca de API.
        api_key_id: null, api_display_name: null,
        is_edited: false, is_deleted: false,
        created_at: now, updated_at: now, _localStatus: "sending",
      };
      ultimaActividadRef.current = Date.now();
      setMessages((prev) => [...prev, optimisticMsg]);
      // Persistir ANTES de intentar: si no se confirma (offline/error/recarga), sobrevive.
      addPending(user.id, { optimisticId, conversationId, content, type, fileUrl, fileName, replyToId, albumId, isThreadReply, contentRich, createdAt: now });
      await performSend({ optimisticId, conversationId, content, type, fileUrl, fileName, replyToId, albumId, isThreadReply, contentRich });
    },
    [conversationId, user, performSend]
  );

  // Reintentar un mensaje fallido (botón manual o al recuperar conexión). Reconstruye el
  // payload desde el mensaje en estado (robusto aunque localStorage no esté disponible).
  const retryMessage = useCallback(
    (optimisticId: string) => {
      const m = messagesRef.current.find((x) => x.id === optimisticId);
      if (!m || !user) return;
      const payload = {
        optimisticId, conversationId: m.conversation_id, content: m.content || "",
        type: m.type, fileUrl: m.file_url || undefined, fileName: m.file_name || undefined,
        replyToId: m.reply_to_id || undefined, albumId: m.album_id || undefined,
        isThreadReply: m.is_thread_reply || undefined,
      };
      addPending(user.id, { ...payload, createdAt: m.created_at });
      void performSend(payload);
    },
    [user, performSend]
  );
  retryMessageRef.current = retryMessage;

  // ⚠️⚠️ FRENO OBLIGATORIO. NO publicar presencia por cada cambio.
  //
  // Esto mandaba un `track()` POR CADA TECLA. Supabase corta al cliente que se
  // pasa de mensajes de presencia y le corta EL SOCKET ENTERO —no solo este
  // canal— y el aviso nunca llega al navegador: `ClientPresenceRateLimitReached`
  // en los realtime_logs, ~110 por hora en la hora pico del 04/09. Por eso el
  // "está escribiendo" andaba un momento y después se moría, y por eso el canal
  // aparecía cerrado sin explicación. Mismo incidente que dejó ciego al tablero
  // de Cowork en agosto.
  //
  // La presencia es CON ESTADO: una vez anunciado `typing:true` queda así hasta
  // que se anuncie `false`. O sea que un tecleo entero necesita exactamente DOS
  // mensajes, no uno por letra. Solo se publica cuando el valor CAMBIA.
  //
  // El refresco cada 8s es la única concesión: si un `track` se perdiera, el
  // otro lado se quedaría viendo "escribiendo" para siempre (o nada). Es como
  // mucho un mensaje cada 8 segundos, muy por debajo de cualquier límite.
  // A quién avisarle, en un ref: cambia con cada render de la página, y meterlo
  // en las deps recrearía sendTyping y con él handleComposerUpdate en cada
  // pintada.
  const destinatariosRef = useRef<string[]>([]);
  destinatariosRef.current = destinatariosDelTecleo ?? [];

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      const userId = user?.id;
      if (!conversationId || !userId) return;

      const ahora = Date.now();
      const ultimo = ultimoAvisoRef.current;
      if (ultimo.valor === isTyping && ahora - ultimo.en < REFRESCO_TYPING_MS) return;
      ultimoAvisoRef.current = { valor: isTyping, en: ahora };

      // A quien tenga ABIERTA la conversación (cabecera y ventanita del muelle):
      // un solo aviso, y sirve igual para un grupo de treinta.
      publicarTecleoEnConversacion(conversationId, userId, isTyping);
      // A los BUZONES de cada persona (lista lateral y nubecita): solo DMs.
      publicarTecleo(destinatariosRef.current, conversationId, userId, isTyping);
    },
    [conversationId, user?.id]
  );

  const editMessage = useCallback(
    async (messageId: string, newContent: string) => {
      // Si el mensaje todavía se está enviando (id optimista), el UPDATE no matchearía
      // ninguna fila real y la edición se perdería en silencio → bloquear hasta que persista.
      if (optimisticIdsRef.current.has(messageId)) {
        toast.info(traducir("shared.chat.waitUntilSent"));
        return;
      }
      // La caja de edición es texto plano, así que el texto rico (negritas,
      // enlaces, menciones con pastilla) se VACÍA: la burbuja pinta
      // content_rich cuando existe, y dejarlo hacía que el texto nuevo se
      // guardara pero en pantalla siguiera el viejo (Jhon, 18/09: "al editar y
      // darle guardar, no se guarda"). Los 20 editados así se repararon en la
      // migración ediciones_dejan_el_rico_viejo.
      setMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: newContent, is_edited: true, content_rich: null } : m));
      const { error } = await supabase
        .from("chat_messages")
        .update({ content: newContent, is_edited: true, content_rich: null })
        .eq("id", messageId);
      if (error) {
        toast.error(traducir("shared.chat.errorEditingMessage"));
        void loadMessagesRef.current?.();
      }
    },
    []
  );

  const deleteMessage = useCallback(async (messageId: string) => {
    // Mensaje LOCAL no confirmado (sending/failed): no existe en la BD → descartarlo local
    // y quitarlo de la cola persistente (permite descartar un fallido que no quieres reintentar).
    const local = messagesRef.current.find((m) => m.id === messageId);
    if (local?._localStatus) {
      optimisticIdsRef.current.delete(messageId);
      if (user) removePending(user.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      return;
    }
    // Igual que editMessage: si el id es optimista (aún enviándose), el UPDATE no
    // matchearía nada y el borrado se perdería en silencio → bloquear hasta que persista.
    if (optimisticIdsRef.current.has(messageId)) {
      toast.info(traducir("shared.chat.waitUntilSent"));
      return;
    }
    // Optimistic soft delete (también el adjunto: la RPC vacía content y file_url)
    setMessages(prev => prev.map(m => m.id === messageId
      ? { ...m, is_deleted: true, content: null, file_url: null, file_name: null }
      : m));
    // El borrado va por RPC: archiva el original en chat_message_deletions
    // (solo-admin por RLS) y RECIÉN ahí vacía el mensaje visible, así el
    // contenido eliminado no queda legible para los no-admin.
    const { data, error } = await supabase.rpc("delete_chat_message" as never, { p_message_id: messageId } as never);
    const res = data as unknown as { ok?: boolean } | null;
    if (error || (res && res.ok === false)) {
      toast.error(traducir("shared.chat.errorDeletingMessage"));
      void loadMessagesRef.current?.();
    }
  }, [user]);

  /** Un mensaje suelto por id: para saltar a él desde una notificación (?m=)
   *  cuando no está en la ventana paginada. null si no existe o no se puede
   *  leer (RLS). */
  const traerMensaje = useCallback(async (id: string): Promise<ChatMessage | null> => {
    const res = await supabase.from("chat_messages").select("*").eq("id", id).maybeSingle();
    return (res.data as ChatMessage | null) ?? null;
  }, []);

  return {
    messages,
    loading,
    hasMore,
    loadingMore,
    loadOlderMessages,
    traerMensaje,
    typingUsers,
    sendMessage,
    sendTyping,
    editMessage,
    deleteMessage,
    retryMessage,
  };
}

// Re-export from useReadReceipts.ts for backward compatibility
export { useReadReceipts } from "@/hooks/useReadReceipts";
