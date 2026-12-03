import { hoyBogota } from "@/lib/diaBogota"; // «hoy» en Bogotá: después de las 7 p. m. el UTC ya es mañana
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { manosDesde } from "@/lib/manoVigente";
import { useMisSesionesHost } from "@/hooks/useMisSesionesHost";

export function useSidebarBadges() {
  const { user } = useAuth();
  const { canAccess, dataScope, isLoading: permsLoading } = usePermissions();
  const queryClient = useQueryClient();
  // Sesiones donde soy anfitrión, compartidas con el aviso de manos (03/12/2026).
  const { data: sesionesHost, isLoading: hostCargando } = useMisSesionesHost(!permsLoading && canAccess("Cowork"));
  const huellaHost = (sesionesHost ?? []).join(",");

  // Las manos levantadas de Cowork van por realtime: si esperáramos el refetch
  // de 60s, el badge quedaría encendido un minuto después de que alguien ya
  // atendió, y apagado un minuto después de que alguien pidió ayuda.
  // 03/12/2026: ese realtime ya no está aquí: lo escucha useCoworkRequestAlerts,
  // SOLO para anfitriones y filtrado a sus sesiones, e invalida este globito.
  // Antes cada pestaña de cada persona escuchaba la tabla entera.
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`sidebar-cowork-requests-${user.id}`)
      // Correo: el sincronizador actualiza mail_folders (no leídos por carpeta)
      // al traer correo nuevo; sin esto el badge tardaría hasta un minuto.
      .on("postgres_changes", { event: "*", schema: "public", table: "mail_folders", filter: `user_id=eq.${user.id}` }, () => {
        queryClient.invalidateQueries({ queryKey: ["sidebar-badges"] });
        // ⚠️ Y la lista de carpetas DEL CORREO, que lee la misma tabla.
        //
        // Sin esto, al leer un correo el globito de la columna se quedaba con
        // el número viejo hasta recargar la página: la consulta tiene
        // `staleTime` de un minuto y nadie la invalidaba. Se aprovecha ESTA
        // suscripción en vez de abrir otra sobre la misma tabla — Realtime ya
        // fue un tercio del tiempo de la base una vez.
        queryClient.invalidateQueries({ queryKey: ["mail-folders"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, queryClient]);

  // Todos los counts de acá van con count:"estimated": son BADGES del menú.
  // Nadie decide nada con el dígito exacto y se repiten cada 60s por persona
  // conectada, así que son los que más veces pegan a la base. "estimated"
  // (no "planned") sigue devolviendo el conteo exacto mientras el conjunto
  // esté por debajo del max-rows de PostgREST — que es el caso normal de un
  // badge — y recién ahí arriba corta y estima, que es justo lo que se
  // quiere: el badge no tiene por qué recorrer la tabla entera.
  const { data } = useQuery({
    queryKey: ["sidebar-badges", user?.id, permsLoading, huellaHost],
    queryFn: async () => {
      const today = hoyBogota();
      const userId = user!.id;

      // --- Promolog ---
      let promologCount = 0;
      if (canAccess("Promolog")) {
        const scope = dataScope("Promolog");
        let promoQuery = supabase
          .from("promolog_entries")
          .select("id, creator_id, date, network, platform, promoted")
          .is("reviewed_by", null)
          .gte("date", today);

        if (scope === "self") {
          promoQuery = promoQuery.or(`reviewed_by.eq.${userId},created_by.eq.${userId}`);
        }

        const { data: promoData } = await promoQuery;
        const promoDeduped = new Set(
          (promoData ?? []).map(e => {
            const dayKey = e.date?.split("T")[0] ?? e.date;
            return `${e.creator_id}|${dayKey}|${e.network}|${e.platform}|${e.promoted}`;
          })
        );
        promologCount = promoDeduped.size;
      }

      // --- LeadGen ---
      let leadgenCount = 0;
      if (canAccess("LeadGen")) {
        const scope = dataScope("LeadGen");
        let leadQuery = supabase
          .from("leadgen_entries")
          .select("id", { count: "estimated", head: true })
          .eq("quality", "pending")
          .gte("created_at", today);

        if (scope === "self") {
          leadQuery = leadQuery.eq("lg_user_id", userId);
        }

        const { count } = await leadQuery;
        leadgenCount = count ?? 0;
      }

      // --- Closers ---
      let closersCount = 0;
      if (canAccess("CRM")) {
        const scope = dataScope("CRM");
        let closerQuery = supabase
          .from("closer_creators")
          .select("id", { count: "estimated", head: true })
          .eq("stage", "Nuevo")
          .gte("created_at", today);

        if (scope === "self") {
          closerQuery = closerQuery.eq("assigned_to", userId);
        }

        const { count } = await closerQuery;
        closersCount = count ?? 0;
      }

      // --- WhatsApp (inbox): total de mensajes NO leídos en las conversaciones
      //     que el usuario ve (la RLS filtra a sus canales / las asignadas).
      let waInboxCount = 0;
      if (canAccess("WhatsApp", "Bandeja")) {
        const { data: waData } = await (supabase as unknown as { from: (t: string) => any })
          .from("wa_conversations")
          .select("unread_count")
          .gt("unread_count", 0);
        waInboxCount = (waData ?? []).reduce(
          (sum: number, c: { unread_count: number | null }) => sum + (c.unread_count || 0), 0);
      }

      // --- Telegram (bandeja): mismo criterio que WhatsApp (RLS filtra lo visible).
      let tgInboxCount = 0;
      if (canAccess("Telegram", "Bandeja")) {
        const { data: tgData } = await (supabase as unknown as { from: (t: string) => any })
          .from("tg_conversations")
          .select("unread_count")
          .gt("unread_count", 0);
        tgInboxCount = (tgData ?? []).reduce(
          (sum: number, c: { unread_count: number | null }) => sum + (c.unread_count || 0), 0);
      }

      // --- Cowork: manos levantadas sin atender ---
      // Solo le aparece a quien PUEDE atenderlas (host de una sesión activa). Un
      // participante ve sus propias solicitudes por RLS, pero no tiene nada que
      // hacer con ellas, así que no le ponemos badge.
      let coworkRequestsCount = 0;
      if (canAccess("Cowork")) {
        const ids = sesionesHost ?? [];
        if (ids.length) {
          const { count } = await supabase
            .from("cowork_host_requests")
            .select("id", { count: "estimated", head: true })
            .in("session_id", ids)
            .neq("status", "resolved")
            .gte("created_at", manosDesde());
          coworkRequestsCount = count ?? 0;
        }
      }

      // --- Correo: no leídos de Recibidos (el mismo número de la carpeta).
      //     Jhon (09/09/2026): "en el tab Correo debería salir badge cuando
      //     llega correo nuevo". La RLS limita a las carpetas propias.
      let correoUnreadCount = 0;
      if (canAccess("Correo")) {
        const { data: carpeta } = await supabase
          .from("mail_folders")
          .select("unread")
          .eq("user_id", userId)
          .eq("folder", "INBOX")
          .maybeSingle();
        correoUnreadCount = (carpeta as { unread: number | null } | null)?.unread ?? 0;
      }

      return { promologCount, leadgenCount, closersCount, waInboxCount, tgInboxCount, coworkRequestsCount, correoUnreadCount };
    },
    // Espera a saber mis sesiones de anfitrión (si falla, sigue sin ellas).
    enabled: !!user && !permsLoading && !hostCargando,
    // 2 min (era 1): Cowork y Correo —los badges que casi todos ven— ya llegan
    // al instante por el realtime de arriba; el resto (Promolog, LeadGen,
    // Closers, bandejas) puede esperar un minuto más. Simulacro 19/11: con mil
    // personas, cada poll de esto eran 2–8 peticiones por persona por minuto.
    staleTime: 120_000,
    refetchInterval: 120_000,
  });

  return {
    promologCount: data?.promologCount || 0,
    leadgenCount: data?.leadgenCount || 0,
    closersCount: data?.closersCount || 0,
    waInboxCount: data?.waInboxCount || 0,
    tgInboxCount: data?.tgInboxCount || 0,
    coworkRequestsCount: data?.coworkRequestsCount || 0,
    correoUnreadCount: data?.correoUnreadCount || 0,
  };
}
