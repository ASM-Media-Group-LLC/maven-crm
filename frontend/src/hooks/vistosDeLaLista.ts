// Los ✓ de la LISTA de chats, como WhatsApp (Alvaro, 01/12/2026): al lado de la
// vista previa, cuando el último mensaje es mío.
//
// ⚠️ chat_read_receipts es la tabla que MÁS escribe de toda la base (salió de
// Realtime el 17/09 porque tumbaba Maven). Por eso esto es barato a propósito:
//   · se pide SOLO junto con la recarga de la lista que ya existe (poll de 60 s,
//     volver a la pestaña, reconexión) — no hay un reloj nuevo;
//   · solo los últimos mensajes que son MÍOS, en tandas de 100 por URL;
//   · un "leído" ya no cambia nunca: esos no se vuelven a pedir (memoria);
//   · si la consulta falla, se conserva lo que había (no parpadea a ✓).
import { supabase } from "@/integrations/supabase/client";
import { TANDA_RECIBOS } from "@/hooks/useReadReceipts";
import { estadoDelVisto, type EstadoDelVisto } from "@/pages/messenger/estadoDelVisto";

export interface VistoDeLaLista { messageId: string; estado: EstadoDelVisto }

interface FilaRecibo { message_id: string; user_id: string; delivered_at: string | null; read_at: string | null }

/** Trae los recibos de estos mensajes en tandas. `null` si alguna tanda falla. */
export async function recibosDeLaLista(messageIds: string[]): Promise<FilaRecibo[] | null> {
  const filas: FilaRecibo[] = [];
  for (let i = 0; i < messageIds.length; i += TANDA_RECIBOS) {
    const { data, error } = await supabase
      .from("chat_read_receipts")
      .select("message_id, user_id, delivered_at, read_at")
      .in("message_id", messageIds.slice(i, i + TANDA_RECIBOS));
    if (error) return null;
    filas.push(...((data ?? []) as FilaRecibo[]));
  }
  return filas;
}

/** Arma el ✓ de cada conversación cuyo último mensaje es mío. */
export function vistosDeLaLista({ yo, ultimos, participantesPorConversacion, filas, anteriores }: {
  yo: string;
  ultimos: { id: string; conversation_id: string; sender_id: string }[];
  participantesPorConversacion: Record<string, number>;
  /** Recibos recién traídos; `null` = la consulta falló. */
  filas: FilaRecibo[] | null;
  /** Lo que ya se sabía (para "leído" sin volver a pedir y para no parpadear). */
  anteriores: Record<string, VistoDeLaLista | undefined>;
}): Record<string, VistoDeLaLista> {
  const out: Record<string, VistoDeLaLista> = {};
  for (const m of ultimos) {
    if (m.sender_id !== yo) continue;
    const antes = anteriores[m.conversation_id];
    const mismoMensaje = antes?.messageId === m.id ? antes : undefined;
    if (mismoMensaje?.estado === "leido" || !filas) {
      if (mismoMensaje) out[m.conversation_id] = mismoMensaje;
      continue;
    }
    const deEste = filas.filter((f) => f.message_id === m.id && f.user_id !== yo);
    out[m.conversation_id] = {
      messageId: m.id,
      estado: estadoDelVisto({
        totalParticipants: participantesPorConversacion[m.conversation_id] ?? 2,
        deliveredCount: deEste.filter((f) => f.delivered_at || f.read_at).length,
        readCount: deEste.filter((f) => f.read_at).length,
      }),
    };
  }
  return out;
}

/** Qué ids hay que pedir: mis últimos mensajes que todavía no están leídos. */
export function idsPorPedir(
  yo: string,
  ultimos: { id: string; conversation_id: string; sender_id: string }[],
  anteriores: Record<string, VistoDeLaLista | undefined>,
): string[] {
  return ultimos
    .filter((m) => m.sender_id === yo)
    .filter((m) => !(anteriores[m.conversation_id]?.messageId === m.id && anteriores[m.conversation_id]?.estado === "leido"))
    .map((m) => m.id);
}
