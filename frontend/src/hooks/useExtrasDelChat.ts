// Lo que le faltaba al Messenger frente a WhatsApp (Alvaro, 01/12/2026):
//   · mensajes FIJADOS arriba del chat (hasta 3; en grupos solo los admins),
//   · mensajes DESTACADOS ⭐ (cada uno los suyos),
//   · «Ver texto» de una nota de voz (bajo pedido),
//   · INFO del mensaje (quién lo recibió y lo leyó, con hora; solo quien lo mandó),
//   · DIFUSIÓN: el mismo mensaje a varias personas, a cada una en su chat privado.
// Las tablas son nuevas (migración messenger_como_whatsapp) y todavía no están en
// los tipos generados: por eso se habla con ellas a través de `tabla()`.
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { abrirDirecto, pasosDeSupabase, type ClienteParaDirecto } from "@/hooks/abrirDirecto";

type Fila = Record<string, unknown>;
type Res<T = Fila[]> = Promise<{ data: T | null; error: { message?: string } | null }>;
interface Consulta extends PromiseLike<Awaited<Res>> {
  select: (c?: string) => Consulta;
  eq: (c: string, v: unknown) => Consulta;
  in: (c: string, v: unknown[]) => Consulta;
  order: (c: string, o?: { ascending?: boolean }) => Consulta;
  limit: (n: number) => Consulta;
  insert: (v: Fila | Fila[]) => Consulta;
  upsert: (v: Fila | Fila[], o?: Fila) => Consulta;
  update: (v: Fila) => Consulta;
  delete: () => Consulta;
  single: () => Res<Fila>;
}
const tabla = (nombre: string): Consulta =>
  (supabase as unknown as { from: (t: string) => Consulta }).from(nombre);

export const MAX_FIJADOS = 3;

export interface MensajeFijado {
  message_id: string;
  fijado_at: string;
  fijado_por: string;
  content: string | null;
  type: string;
  file_name: string | null;
  sender_id: string;
}

/** Fijados del chat abierto, más reciente primero. */
export function useFijados(conversationId: string | null) {
  const [fijados, setFijados] = useState<MensajeFijado[]>([]);
  const cargar = useCallback(async () => {
    if (!conversationId) { setFijados([]); return; }
    const { data } = await tabla("chat_mensajes_fijados")
      .select("message_id, fijado_at, fijado_por, chat_messages(content, type, file_name, sender_id, is_deleted)")
      .eq("conversation_id", conversationId)
      .order("fijado_at", { ascending: false });
    const filas = (data ?? []) as Array<Fila & { chat_messages: Fila | null }>;
    setFijados(filas
      .filter((f) => f.chat_messages && !f.chat_messages.is_deleted)
      .map((f) => ({
        message_id: String(f.message_id),
        fijado_at: String(f.fijado_at),
        fijado_por: String(f.fijado_por),
        content: (f.chat_messages!.content as string | null) ?? null,
        type: String(f.chat_messages!.type ?? "text"),
        file_name: (f.chat_messages!.file_name as string | null) ?? null,
        sender_id: String(f.chat_messages!.sender_id ?? ""),
      })));
  }, [conversationId]);

  useEffect(() => {
    void cargar();
    // Sin canal en vivo (el Messenger ya cuida la carga de la base): se repasa al
    // volver a la pestaña y cada minuto con el chat abierto.
    const alVolver = () => { if (document.visibilityState === "visible") void cargar(); };
    document.addEventListener("visibilitychange", alVolver);
    const t = window.setInterval(alVolver, 60_000);
    return () => { document.removeEventListener("visibilitychange", alVolver); window.clearInterval(t); };
  }, [cargar]);

  const fijar = useCallback(async (messageId: string) => {
    if (!conversationId) return false;
    const { error } = await tabla("chat_mensajes_fijados").insert({ conversation_id: conversationId, message_id: messageId });
    await cargar();
    return !error;
  }, [conversationId, cargar]);

  const desfijar = useCallback(async (messageId: string) => {
    if (!conversationId) return false;
    setFijados((prev) => prev.filter((f) => f.message_id !== messageId));
    const { error } = await tabla("chat_mensajes_fijados").delete().eq("conversation_id", conversationId).eq("message_id", messageId);
    if (error) await cargar();
    return !error;
  }, [conversationId, cargar]);

  return { fijados, fijar, desfijar, recargar: cargar };
}

/** ¿Puedo fijar en este chat? En grupos solo los admins del grupo; en chats de dos, los dos. */
export function puedoFijar(conv: { type: string; participants: { user_id: string; role: string }[] } | null | undefined, yo?: string) {
  if (!conv || !yo) return false;
  const mio = conv.participants.find((p) => p.user_id === yo);
  if (!mio) return false;
  return conv.type !== "group" || mio.role === "admin";
}

export interface MensajeDestacado {
  message_id: string;
  created_at: string;
  conversation_id: string;
  content: string | null;
  type: string;
  file_name: string | null;
  sender_id: string;
  enviado_at: string;
}

/** Mis destacados (todos los chats). */
export function useDestacados() {
  const { user } = useAuth();
  const [lista, setLista] = useState<MensajeDestacado[]>([]);
  const [ids, setIds] = useState<Set<string>>(new Set());

  const cargar = useCallback(async () => {
    if (!user) return;
    const { data } = await tabla("chat_destacados")
      .select("message_id, created_at, chat_messages(conversation_id, content, type, file_name, sender_id, created_at, is_deleted)")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(500);
    const filas = ((data ?? []) as Array<Fila & { chat_messages: Fila | null }>)
      .filter((f) => f.chat_messages && !f.chat_messages.is_deleted)
      .map((f) => ({
        message_id: String(f.message_id),
        created_at: String(f.created_at),
        conversation_id: String(f.chat_messages!.conversation_id),
        content: (f.chat_messages!.content as string | null) ?? null,
        type: String(f.chat_messages!.type ?? "text"),
        file_name: (f.chat_messages!.file_name as string | null) ?? null,
        sender_id: String(f.chat_messages!.sender_id ?? ""),
        enviado_at: String(f.chat_messages!.created_at ?? f.created_at),
      }));
    setLista(filas);
    setIds(new Set(filas.map((f) => f.message_id)));
  }, [user]);

  useEffect(() => { void cargar(); }, [cargar]);

  const alternar = useCallback(async (messageId: string) => {
    if (!user) return;
    const estaba = ids.has(messageId);
    setIds((prev) => { const n = new Set(prev); if (estaba) n.delete(messageId); else n.add(messageId); return n; });
    const { error } = estaba
      ? await tabla("chat_destacados").delete().eq("user_id", user.id).eq("message_id", messageId)
      : await tabla("chat_destacados").insert({ user_id: user.id, message_id: messageId });
    await cargar();
    return !error;
  }, [user, ids, cargar]);

  return { destacados: lista, esDestacado: (id: string) => ids.has(id), alternarDestacado: alternar, recargar: cargar };
}

/** «Ver texto» de una nota de voz. */
export async function transcribirNotaDeVoz(messageId: string): Promise<{ texto: string; dudosa: boolean } | null> {
  const { data: guardada } = await tabla("chat_transcripciones").select("texto, dudosa").eq("message_id", messageId).limit(1);
  const fila = (guardada ?? [])[0];
  if (fila) return { texto: String(fila.texto), dudosa: !!fila.dudosa };
  const { data, error } = await supabase.functions.invoke("messenger-transcribir", { body: { message_id: messageId } });
  if (error || !data?.texto) return null;
  return { texto: String(data.texto), dudosa: !!data.dudosa };
}

export interface ReciboConHora { user_id: string; delivered_at: string | null; read_at: string | null }

/** Info del mensaje: a quién le llegó y quién lo leyó, con hora. */
export async function infoDelMensaje(messageId: string): Promise<ReciboConHora[]> {
  const { data } = await tabla("chat_read_receipts").select("user_id, delivered_at, read_at").eq("message_id", messageId);
  return ((data ?? []) as Fila[]).map((r) => ({
    user_id: String(r.user_id),
    delivered_at: (r.delivered_at as string | null) ?? null,
    read_at: (r.read_at as string | null) ?? null,
  }));
}

export interface ListaDifusion { id: string; nombre: string; miembros: string[] }

export function useListasDifusion(activo: boolean) {
  const { user } = useAuth();
  const [listas, setListas] = useState<ListaDifusion[]>([]);
  const cargar = useCallback(async () => {
    if (!user || !activo) return;
    const { data } = await tabla("chat_listas_difusion").select("id, nombre, miembros").eq("dueno", user.id).order("updated_at", { ascending: false });
    setListas(((data ?? []) as Fila[]).map((l) => ({ id: String(l.id), nombre: String(l.nombre), miembros: (l.miembros as string[]) ?? [] })));
  }, [user, activo]);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = useCallback(async (nombre: string, miembros: string[], id?: string) => {
    if (!user) return false;
    const { error } = id
      ? await tabla("chat_listas_difusion").update({ nombre, miembros, updated_at: new Date().toISOString() }).eq("id", id)
      : await tabla("chat_listas_difusion").insert({ dueno: user.id, nombre, miembros });
    await cargar();
    return !error;
  }, [user, cargar]);

  const borrar = useCallback(async (id: string) => {
    setListas((prev) => prev.filter((l) => l.id !== id));
    await tabla("chat_listas_difusion").delete().eq("id", id);
  }, []);

  return { listas, guardar, borrar };
}

/** Manda el mismo texto a cada persona en SU chat privado (lo abre si no existe).
 *  Devuelve cuántos salieron y a quiénes no se pudo. */
export async function enviarDifusion(yo: string, personas: string[], texto: string): Promise<{ enviados: number; fallidos: string[] }> {
  const fallidos: string[] = [];
  let enviados = 0;
  const pasos = pasosDeSupabase(supabase as unknown as ClienteParaDirecto, yo);
  for (const otro of personas) {
    try {
      const r = await abrirDirecto(pasos, yo, otro, crypto.randomUUID());
      if (r.tipo !== "existente" && r.tipo !== "creado") { fallidos.push(otro); continue; }
      const { error } = await supabase.from("chat_messages").insert({ conversation_id: r.id, sender_id: yo, content: texto, type: "text" });
      if (error) { fallidos.push(otro); continue; }
      await supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", r.id);
      enviados++;
    } catch {
      fallidos.push(otro);
    }
  }
  return { enviados, fallidos };
}
