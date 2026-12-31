import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { escucharPausa, estaEnPausa } from "@/lib/coworkPausa";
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
  const [titular, setTitular] = useState<string | null>(null);
  const on = habilitado && !!user;

  // Ante un fallo inicial volver a consultar sin abrir la captura por omisión.
  // El resultado anterior no puede habilitar a una cuenta distinta.
  const [identidad, setIdentidad] = useState<string | null>(null);
  const [reintento, setReintento] = useState(0);
  const uid = user?.id;
  useEffect(() => {
    setEsAdmin(null);
    setIdentidad(null);
    if (!on || !user) return;
    let vivo = true;
    void (async () => {
      try {
        const r = await (supabase as unknown as {
          rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;
        }).rpc("argos_vigila_a", { _uid: user.id });
        if (vivo && !r.error && typeof r.data === "boolean") {
          setIdentidad(user.id);
          setEsAdmin(!r.data);
        }
      } catch { /* No capturar. El temporizador vuelve a pedir la autorización. */ }
    })();
    return () => { vivo = false; };
  }, [on, uid, reintento]);

  useEffect(() => {
    if (!on || esAdmin !== null) return;
    const timer = window.setTimeout(() => setReintento(n => n + 1), 30_000);
    return () => window.clearTimeout(timer);
  }, [on, esAdmin, uid, reintento]);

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
      if (error || !data) throw error ?? new Error("monitor_config");
      const limitado = !!data?.empresa_por_turno;
      const habilitado = limitado && data.activo_por_turno === true && data.avisar_captura === true;
      const ok = habilitado && await permitidoAhora();
      if (lectura !== ultima.current) return;
      setTitular(uid ?? null);
      setPorTurno(limitado);
      setActivo(limitado ? ok && !estaEnPausa() : data?.activo === true);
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
    if (!on || (!porTurno && activo !== null)) return;
    const timer = window.setInterval(() => void leerCfg.current(), 60_000);
    return () => window.clearInterval(timer);
  }, [on, porTurno, activo === null]);

  // El regreso de una pausa y la reconexión necesitan una autorización nueva.
  useEffect(() => {
    if (!on || !porTurno) return;
    const refrescar = () => {
      if (estaEnPausa()) { ultima.current++; setActivo(false); return; }
      void leerCfg.current();
    };
    const quitar = escucharPausa(refrescar);
    window.addEventListener("online", refrescar);
    return () => { quitar(); window.removeEventListener("online", refrescar); };
  }, [on, porTurno, uid]);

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

  const confirmado = on && identidad === uid && titular === uid;
  return { esAdmin: confirmado ? esAdmin : null, activo: confirmado ? activo : null, porTurno, intervaloSeg, vigilanciaApp: confirmado && vigilanciaApp, avisarCaptura };
}
