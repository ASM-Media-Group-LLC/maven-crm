import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import { playCoordinatorRequestSound } from "@/lib/coordinatorRequestSound";
import { sonarUnaVezEntrePestanas } from "@/lib/sonarUnaVezEntrePestanas";
import { useBrowserNotifications } from "@/hooks/useBrowserNotifications";
import { useNotificationPreferences } from "@/hooks/useNotificationPreferences";
import { manosDesde } from "@/lib/manoVigente";
import { useQueryClient } from "@tanstack/react-query";
import { useCanalQueRevive } from "@/hooks/useCanalQueRevive";
import { useMisSesionesHost, filtroDeSesiones, huellaDeSesiones } from "@/hooks/useMisSesionesHost";

// Aviso de manos levantadas para el coordinador, EN CUALQUIER PARTE DE MAVEN.
//
// El sonido y la notificación ya existían, pero vivían dentro del dashboard de
// Cowork: al navegar a otra sección el componente se desmontaba y el coordinador
// dejaba de enterarse. Una persona pidiendo ayuda desde su sala no puede
// depender de qué pestaña esté mirando quien tiene que atenderla.
//
// Va montado por encima del router, así que corre mientras la sesión esté
// abierta. Solo actúa para quien PUEDE atender (host de una sesión activa): a un
// participante no le sirve de nada que le suene.

export function useCoworkRequestAlerts() {
  const { user } = useAuth();
  const { canAccess } = usePermissions();
  const { notify } = useBrowserNotifications();
  // Ajustes → Notificaciones → Eventos. En ref porque el revisar() de abajo
  // vive dentro de un efecto con deps fijas.
  const { isCanalActivo } = useNotificationPreferences();
  const prefRef = useRef(isCanalActivo);
  prefRef.current = isCanalActivo;
  // null = todavía no sabemos qué había; la primera lectura solo toma la foto.
  // Sin esto, entrar a Maven con solicitudes viejas abiertas dispararía el
  // sonido de golpe por cosas que ya se conocían.
  const vistas = useRef<Set<string> | null>(null);
  const qc = useQueryClient();
  // 03/12/2026 (mucha gente): mis sesiones de anfitrión se leen una vez,
  // compartidas con el globito del menú; aquí se escucha el cambio de mis
  // membresías (escuchar = true) para enterarse al instante si me hacen anfitrión.
  const puede = !!user?.id && canAccess("Cowork");
  const { data: sesionesHost } = useMisSesionesHost(puede, true);
  const ids = sesionesHost ?? [];
  const huella = huellaDeSesiones(ids);
  const revisarRef = useRef<() => void>(() => {});

  // Realtime SOLO para anfitriones y SOLO de sus sesiones. Antes cada pestaña
  // de cada persona (también quien no atiende nada) escuchaba toda la tabla.
  const filtro = filtroDeSesiones(ids);
  useCanalQueRevive({
    topic: puede && filtro ? `cowork-alertas-${user!.id}-${huella}` : null,
    armar: (canal) => canal.on(
      "postgres_changes",
      { event: "*", schema: "public", table: "cowork_host_requests", filter: filtro ?? undefined },
      () => {
        revisarRef.current();
        // El globito del menú (useSidebarBadges) ya no escucha por su cuenta.
        void qc.invalidateQueries({ queryKey: ["sidebar-badges"] });
      },
    ),
    alRevivir: () => revisarRef.current(),
  });

  useEffect(() => {
    if (!puede || !ids.length) return;
    let cancelado = false;

    const revisar = async () => {
      if (cancelado) return;

      const { data: abiertas } = await supabase
        .from("cowork_host_requests")
        .select("id, user_id, room_id, session_id")
        .in("session_id", ids)
        .eq("status", "open")
        .gte("created_at", manosDesde());
      if (cancelado) return;

      const actuales = new Set((abiertas ?? []).map((r) => r.id));
      if (vistas.current === null) { vistas.current = actuales; return; }

      const nuevas = (abiertas ?? []).filter((r) => !vistas.current!.has(r.id));
      vistas.current = actuales;
      if (!nuevas.length) return;
      if (!prefRef.current("cowork_pedido_host", "in_app")) return;

      // Mismo motivo que el ding de mensajes: este hook está montado por
      // encima del router, así que cada pestaña abierta lo tocaba.
      sonarUnaVezEntrePestanas("cowork-pedido", 1500, () => playCoordinatorRequestSound());

      const [{ user_id, room_id }] = nuevas;
      const { data: perfil } = await supabase
        .from("profiles").select("full_name").eq("id", user_id).maybeSingle();
      const { data: sala } = room_id
        ? await supabase.from("cowork_rooms").select("name").eq("id", room_id).maybeSingle()
        : { data: null };
      const quien = perfil?.full_name || "Alguien";
      notify(
        nuevas.length > 1 ? `${nuevas.length} personas piden supervisor` : `${quien} pide supervisor`,
        sala?.name ? `Sala ${sala.name}` : "Cowork",
        () => window.focus(),
        false, // el sonido ya sonó arriba; el de mensajes sería otro y confunde
      );
    };

    revisarRef.current = () => { void revisar(); };
    void revisar();
    // Realtime (arriba) para que llegue al instante, y un repaso periódico por
    // si la suscripción se cae sin avisar (pasa al dormir el equipo).
    // El repaso periódico es solo una red por si la suscripción se cae; con la
    // pestaña oculta no hace falta gastarlo (realtime igual lo despierta al
    // volver). Este hook va montado para TODO host en toda la app, así que el
    // ahorro se multiplica.
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void revisar(); }, 30_000);

    return () => {
      cancelado = true;
      revisarRef.current = () => {};
      window.clearInterval(id);
    };
    // `huella` cambia cuando cambian mis sesiones de anfitrión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puede, huella, notify]);
}
