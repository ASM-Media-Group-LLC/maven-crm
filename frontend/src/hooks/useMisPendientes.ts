import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnreadChatCount } from "@/hooks/useUnreadChatCount";
import { useSidebarBadges } from "@/hooks/useSidebarBadges";
import { useEventos } from "@/hooks/useCalendario";
import { useRevisarFlexibles } from "@/hooks/useTiposHorario";
import { useDiasConCasos, useFuncionesCasos } from "@/hooks/useCasosArgos";
import { usePermissions } from "@/hooks/usePermissions";
import { veRevision } from "@/lib/casosArgos";
import { sumarDias } from "@/lib/turnoTabla";
import { hoyBogota } from "@/lib/diaBogota";

// MIS PENDIENTES (Dashboard por persona, 01/12/2026). Solo LEE lo que ya existe:
// chats y correos sin leer (los mismos números del menú), reuniones de hoy del
// calendario y, para quien decide, lo que espera su aprobación (horarios flexibles,
// ausencias, casos de Argos). El empleado ve además sus propias solicitudes de
// ausencia y en qué van. Un dato que no carga dice «–», nunca 0.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

/** Un número que carga: n = null y fallo = false es «cargando». */
export interface Cifra { n: number | null; fallo: boolean }
const cifra = (q: { isError: boolean }, n: number | null | undefined): Cifra => ({ n: q.isError ? null : n ?? null, fallo: q.isError });

export interface MiSolicitud { id: string; tipo: string; desde: string; hasta: string; estado: string }
export interface ReunionHoy { id: string; titulo: string; inicio: string; todoElDia: boolean; url: string | null }

export function useMisPendientes({ decide, esDueno }: { decide: boolean; esDueno: boolean }) {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const { canAccess, canFunction } = usePermissions();
  const hoy = hoyBogota();

  const chats = useUnreadChatCount();
  const { correoUnreadCount } = useSidebarBadges();

  // Reuniones de hoy (día de Bogotá).
  const [desde, hasta] = useMemo(() => [new Date(`${hoy}T00:00:00-05:00`), new Date(`${hoy}T23:59:59-05:00`)], [hoy]);
  const eventos = useEventos(desde, hasta);
  const reuniones: ReunionHoy[] | null = eventos.data
    ? eventos.data.filter((e) => e.estado !== "cancelado").map((e) => ({ id: e.id, titulo: e.title, inicio: e.starts_at, todoElDia: e.all_day, url: e.url }))
    : null;

  // Horarios flexibles por aprobar: la misma bandeja de Argos (últimos 7 días).
  const revisaFlexibles = decide && (esDueno || canFunction("N:horarios.flexibles", false));
  const flex = useRevisarFlexibles(sumarDias(hoy, -6), hoy, false, revisaFlexibles);

  // Ausencias por aprobar (RR. HH. · Vacaciones).
  const veAusencias = decide && canAccess("HR", "Vacaciones");
  const ausencias = useQuery({
    enabled: veAusencias,
    queryKey: ["tablero-ausencias-pendientes"],
    staleTime: 60_000,
    queryFn: async (): Promise<number> => {
      const { count, error } = await sinTipar.from("absences").select("id", { count: "exact", head: true }).eq("status", "pending");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });

  // Casos de Argos sin decidir (la pestaña Revisión).
  const funciones = useFuncionesCasos();
  const veCasos = decide && veRevision(funciones.data);
  const casos = useDiasConCasos(veCasos);

  // Lo que YO pedí (ausencias) y en qué va: últimos 60 días.
  const mias = useQuery({
    enabled: !!uid && !decide,
    queryKey: ["tablero-mis-solicitudes", uid],
    staleTime: 60_000,
    queryFn: async (): Promise<MiSolicitud[]> => {
      const { data, error } = await sinTipar.from("absences")
        .select("id, absence_type, start_date, end_date, status")
        .eq("created_by", uid)
        .gte("start_date", sumarDias(hoy, -60))
        .order("start_date", { ascending: false })
        .limit(5);
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<Record<string, string>>).map((r) => ({
        id: r.id, tipo: r.absence_type, desde: r.start_date, hasta: r.end_date, estado: r.status,
      }));
    },
  });

  return {
    chatsSinLeer: chats,
    /** El mismo número del menú (Correo). undefined = no tiene Correo. */
    correosSinLeer: canAccess("Correo") ? correoUnreadCount : undefined,
    reuniones,
    reunionesFallo: eventos.isError,
    flexibles: revisaFlexibles ? cifra(flex, flex.data?.filter((x) => x.estado === "pendiente").length) : undefined,
    ausencias: veAusencias ? cifra(ausencias, ausencias.data) : undefined,
    casos: veCasos ? cifra(casos, casos.data?.reduce((n, d) => n + (Number((d as { pendientes?: number }).pendientes) || 0), 0)) : undefined,
    misSolicitudes: decide ? undefined : { lista: mias.data ?? null, fallo: mias.isError },
  };
}
