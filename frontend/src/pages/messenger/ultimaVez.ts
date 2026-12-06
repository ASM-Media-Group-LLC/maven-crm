// «ÚLT. VEZ HOY 10:42» COMO WHATSAPP (Alvaro, 04/12/2026). Es una opción de
// Posición (N:msg.ultima_vez, apagada por defecto): la base solo devuelve la hora
// si la Posición de esa persona la muestra y es de la misma empresa
// (chat_ultima_vez_de). Aquí: marcar la mía y leer la de otro.
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Traductor } from "./preview";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = supabase as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => any };

/** Mientras la app está a la vista se marca cada 3 minutos; al esconderse, al toque. */
export const MARCAR_CADA_MS = 3 * 60 * 1000;

export function useMarcarUltimaVez(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    let ultima = 0;
    const marcar = () => {
      ultima = Date.now();
      void Promise.resolve(rpc.rpc("chat_marcar_ultima_vez")).catch(() => {});
    };
    const alCambiar = () => {
      if (document.visibilityState === "hidden") marcar();
    };
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - ultima >= MARCAR_CADA_MS - 1000) marcar();
    }, MARCAR_CADA_MS);
    marcar();
    document.addEventListener("visibilitychange", alCambiar);
    window.addEventListener("pagehide", marcar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("pagehide", marcar);
    };
  }, [activo]);
}

/** La última vez de otra persona, o null si su Posición no la muestra. */
export function useUltimaVezDe(uid: string | null | undefined, activo = true) {
  return useQuery({
    queryKey: ["chat-ultima-vez", uid],
    enabled: !!uid && activo,
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await rpc.rpc("chat_ultima_vez_de", { _uid: uid });
      if (error) return null;
      return typeof data === "string" ? data : null;
    },
  });
}

/** «últ. vez hoy a las 10:42» · «últ. vez ayer a las 18:05» · «últ. vez el 2 dic.». */
export function textoUltimaVez(iso: string, t: Traductor, locale: string, ahora = new Date()): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const mismoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  if (mismoDia(d, ahora)) return t("messenger.ultimaVez.hoy", { hora });
  if (mismoDia(d, ayer)) return t("messenger.ultimaVez.ayer", { hora });
  return t("messenger.ultimaVez.fecha", { fecha: d.toLocaleDateString(locale, { day: "numeric", month: "short" }) });
}
