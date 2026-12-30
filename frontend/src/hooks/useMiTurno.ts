import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { actualizarRequisitos, calcularEnTurno, marcarEnTurno } from "@/lib/turnoActivo";
import { CLAVE_MI_ESTADO, useMiEstado } from "@/hooks/useMiEstado";

// MI TURNO (Marcar entrada / Pausa / Salida, 19/11/2026): lo que dice la base
// (mi_turno) y las acciones. Un fallo de red no apaga nada: se queda como estaba.

type ErrorRpc = { message: string; code?: string };
type RpcDb = { rpc: (f: string, a?: unknown) => Promise<{ data: unknown; error: ErrorRpc | null }> };
// El error con su código (42501, P0001…) para que mensajeAmigable lo traduzca.
const errorDe = (e: ErrorRpc) => Object.assign(new Error(e.message), { code: e.code });
const db = supabase as unknown as RpcDb;

export interface MiTurno {
  aplica: boolean;
  obligatorio: boolean;
  obligatorio_desde: string | null;
  abierta: boolean;
  marca_inicio: string | null;
  sigue_hasta: string | null;
  turno_inicio: string | null;
  turno_fin: string | null;
  puede_desde: string | null;
  puede: boolean;
  horario_confirmado: boolean;
  terminos_ok: boolean;
  en_pausa: boolean;
  pausa_desde: string | null;
  pausa_kind: string | null;
  pausa_usada_seg: number;
  cupo_seg: number;
}

export const VERSION_TERMINOS = 1;

export function useMiTurno() {
  const { user } = useAuth();
  const qc = useQueryClient();
  // 03/12/2026 (mucha gente): el repaso de cada 30 s ya no pregunta mi_turno
  // aparte; lo trae mi_estado (una sola llamada con las alertas y Cowork) y se
  // copia aquí. mi_turno solo se pide al entrar o tras Entrar/Pausa/Salir.
  const { data: miEstado, dataUpdatedAt: estadoEn } = useMiEstado();
  useEffect(() => {
    const filas = miEstado?.turno;
    if (!user?.id || !filas) return; // null = falló esa parte: no se toca
    const clave = ["mi-turno", user.id];
    // Una relectura propia más nueva (tras una acción) no se pisa con una vieja.
    if ((qc.getQueryState(clave)?.dataUpdatedAt ?? 0) >= estadoEn) return;
    qc.setQueryData(clave, ((filas[0] as unknown) as MiTurno | undefined) ?? null, { updatedAt: estadoEn });
  }, [miEstado, estadoEn, user?.id, qc]);
  const q = useQuery<MiTurno | null>({
    enabled: !!user?.id,
    queryKey: ["mi-turno", user?.id ?? null],
    staleTime: 15_000,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await db.rpc("mi_turno");
      if (error) throw errorDe(error);
      const fila = (Array.isArray(data) ? data[0] : data) as MiTurno | undefined;
      return fila ?? null;
    },
  });
  // La bandera que leen capturas, llamados y la pantalla de Cowork: la misma
  // regla que el servidor (calcularEnTurno). Se recalcula cada 30 s porque el
  // horario se acaba solo, sin que cambien los datos. Si no hay datos (cargando
  // o falló), no se toca: el candado real lo tiene el servidor.
  useEffect(() => {
    const t = q.data;
    if (!t) { actualizarRequisitos(null, Date.now()); return; }
    const aplicar = () => {
      const ahora = Date.now();
      actualizarRequisitos(t, ahora);
      marcarEnTurno(calcularEnTurno(t, ahora));
    };
    aplicar();
    const id = window.setInterval(aplicar, 30_000);
    return () => window.clearInterval(id);
  }, [q.data]);
  return q;
}

export function useAccionesTurno() {
  const qc = useQueryClient();
  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ["mi-turno"] });
    // El bloqueo de Cowork también cambia al marcar entrada o salida.
    void qc.invalidateQueries({ queryKey: [CLAVE_MI_ESTADO] });
  };
  const entrar = useMutation({
    mutationFn: async ({ aceptarTerminos }: { aceptarTerminos: boolean }) => {
      if (aceptarTerminos) {
        const r = await db.rpc("turno_aceptar_terminos", { _version: VERSION_TERMINOS });
        if (r.error) throw errorDe(r.error);
      }
      const { error } = await db.rpc("turno_entrar");
      // «turno_entrar: …» lo limpia mensajeAmigable (el texto es para la persona).
      if (error) throw errorDe(error);
    },
    onSuccess: () => { marcarEnTurno(true); refrescar(); },
  });
  const salir = useMutation({
    mutationFn: async (cierre: "manual" | "olvido" = "manual") => {
      const { error } = await db.rpc("turno_salir", { _cierre: cierre });
      if (error) throw errorDe(error);
    },
    onSuccess: refrescar,
  });
  const sigo = useMutation({
    mutationFn: async () => {
      const { error } = await db.rpc("turno_sigo");
      if (error) throw errorDe(error);
    },
    onSuccess: refrescar,
  });
  return { entrar, salir, sigo, refrescar };
}
