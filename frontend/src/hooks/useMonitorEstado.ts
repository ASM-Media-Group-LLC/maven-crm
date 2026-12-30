import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useCanalQueRevive } from "@/hooks/useCanalQueRevive";

// Lee —SIN react-query— si el usuario es admin y el estado del monitor
// (monitor_config). A propósito NO usa useQuery/useUserRole: esto se consume
// DENTRO de la llamada (LiveKitCallView) y del Cowork, que en los tests se
// montan sin QueryClientProvider; con react-query reventaban todas las pruebas
// de videollamada. Usa supabase directo + el canal que revive (que no necesita
// QueryClient). La página de RRHH sí usa useMonitorConfig (react-query), porque
// allá siempre hay provider.

export interface MonitorEstado {
  /** null = todavía no se sabe (no se monitorea hasta confirmar que NO es admin). */
  esAdmin: boolean | null;
  /** null = aún no cargó; true/false = interruptor del monitor. */
  activo: boolean | null;
  porTurno?: boolean;
  intervaloSeg: number;
  /** Vigilancia a nivel de TODA la app (cámara propia, sin LiveKit). Off por defecto. */
  vigilanciaApp: boolean;
  /** Si el empleado ve el aviso del pantallazo (transparencia). Por defecto true. */
  avisarCaptura: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sinTipar = supabase as unknown as { from: (t: string) => any };

export async function permitidoAhora(): Promise<boolean> {
  try {
    const { data, error } = await (supabase as unknown as {
      rpc: (nombre: string) => Promise<{ data: unknown; error: unknown }>;
    }).rpc("argos_mi_turno");
    return !error && data === true;
  } catch { return false; }
}

export function useMonitorEstado(habilitado: boolean): MonitorEstado {
  const { user } = useAuth();
  const [esAdmin, setEsAdmin] = useState<boolean | null>(null);
  const [activo, setActivo] = useState<boolean | null>(null);
  const [intervaloSeg, setIntervaloSeg] = useState(120);
  const [vigilanciaApp, setVigilanciaApp] = useState(false);
  const [avisarCaptura, setAvisarCaptura] = useState(true);
  const [porTurno, setPorTurno] = useState(false);
  const on = habilitado && !!user;

  useEffect(() => {
    if (!on || !user) { setEsAdmin(null); return; }
    let vivo = true;
    void (async () => {
      try {
        // «Admin» aquí significa «Argos no lo vigila»: todos los admins menos los
        // marcados como vigilados (Grace y Jackeline, Alvaro 18/11/2026). Lo
        // decide la base (argos_vigila_a); si falla, esperar la confirmación.
        const r = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("argos_vigila_a", { _uid: user.id });
        if (r.error || typeof r.data !== "boolean") {
          if (vivo) setEsAdmin(null);
          return;
        }
        if (vivo) setEsAdmin(!r.data);
      } catch { if (vivo) setEsAdmin(null); }
    })();
    return () => { vivo = false; };
  }, [on, user]);

  // Por ref para que el canal que revive siempre llame a la última versión.
  const leerCfg = useRef(async () => {});
  const ultima = useRef(0);
  leerCfg.current = async () => {
    const lectura = ++ultima.current;
    try {
      const { data, error } = await sinTipar
        .from("monitor_config")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      const limitado = !!data?.empresa_por_turno;
      const habilitado = limitado && data.activo_por_turno === true && data.avisar_captura === true;
      const ok = habilitado && await permitidoAhora();
      if (lectura !== ultima.current) return;
      setPorTurno(limitado);
      setActivo(limitado ? ok : data?.activo === true);
      setIntervaloSeg(data ? Math.max(30, Number(data.intervalo_ia_seg) || 120) : 120);
      setVigilanciaApp(data ? data.vigilancia_app === true : false);
      setAvisarCaptura(data ? data.avisar_captura !== false : true);
    } catch {
      if (lectura === ultima.current) setActivo(null);
    }
  };

  useEffect(() => {
    setActivo(null);
    if (on) void leerCfg.current();
    return () => { ultima.current++; };
  }, [on, user?.id]);

  useEffect(() => {
    if (!on || !porTurno) return;
    const timer = window.setInterval(() => void leerCfg.current(), 60_000);
    return () => window.clearInterval(timer);
  }, [on, porTurno]);

  useCanalQueRevive({
    topic: on ? "monitor-config" : null,
    armar: (ch) =>
      ch.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "monitor_config" },
        () => { void leerCfg.current(); },
      ),
    alRevivir: () => { void leerCfg.current(); },
  });

  return { esAdmin, activo, porTurno, intervaloSeg, vigilanciaApp, avisarCaptura };
}
