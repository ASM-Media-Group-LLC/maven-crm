// messenger-transcribir — «Ver texto» de una nota de voz del Messenger (Alvaro,
// 01/12/2026: bajo pedido, no automático, para no pagar audios que nadie lee).
//
// 1. Quien pide tiene que poder VER el mensaje (se consulta con SU sesión: si la
//    regla de la tabla no se lo deja ver, no hay texto).
// 2. Si ya se transcribió, devuelve lo guardado (un audio se paga una sola vez).
// 3. Si no: baja el audio, Whisper (el propio si está configurado, si no Groq
//    turbo, ~US$ 0,04 la hora), corrige términos conocidos y guarda el texto.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsFor } from "../_shared/cors.ts";
import { logGroqAudioUsage } from "../_shared/usage.ts";
import { corregirTerminos } from "../_shared/whisper-postfix.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SELF_HOSTED_URL = Deno.env.get("WHISPER_API_URL") ?? "";
const SELF_HOSTED_KEY = Deno.env.get("WHISPER_API_KEY") ?? "";
const SELF_HOSTED_MODEL = Deno.env.get("WHISPER_API_MODEL") ?? "deepdml/faster-whisper-large-v3-turbo-ct2";
const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY") ?? "";
const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_MODEL = "whisper-large-v3-turbo";
const MAX_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 60_000;

const cors = (req: Request) => corsFor(req, {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
});
const json = (req: Request, data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

interface Whisper { text: string; duration?: number; segments?: Array<{ avg_logprob?: number; compression_ratio?: number; start: number; end: number }> }

function dudosa(w: Whisper): boolean {
  const segs = (w.segments ?? []).filter((s) => Number.isFinite(s?.avg_logprob));
  if (!segs.length) return false;
  let dur = 0, acc = 0, cr = 0;
  for (const s of segs) {
    const d = Math.max(0.1, (s.end ?? 0) - (s.start ?? 0));
    dur += d; acc += (s.avg_logprob ?? 0) * d; cr = Math.max(cr, s.compression_ratio ?? 0);
  }
  return acc / (dur || 1) < -0.85 || cr > 2.4;
}

async function whisper(url: string, auth: string | null, blob: Blob, model: string): Promise<Whisper | null> {
  const mime = blob.type || "audio/webm";
  const ext = mime.includes("mp4") || mime.includes("m4a") ? "m4a" : mime.includes("mpeg") ? "mp3"
    : mime.includes("wav") ? "wav" : mime.includes("ogg") ? "ogg" : "webm";
  const form = new FormData();
  form.append("file", new File([blob], `nota.${ext}`, { type: mime }));
  form.append("model", model);
  form.append("response_format", "verbose_json");
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: "POST", headers: auth ? { Authorization: auth } : {}, body: form, signal: ac.signal });
    if (!r.ok) { console.warn("whisper", url, r.status, (await r.text().catch(() => "")).slice(0, 200)); return null; }
    return await r.json() as Whisper;
  } catch (e) {
    console.warn("whisper", url, String(e));
    return null;
  } finally { clearTimeout(t); }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "method" }, 405);
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json(req, { error: "auth" }, 401);

  let messageId = "";
  try { messageId = String((await req.json())?.message_id ?? ""); } catch { /* cuerpo vacío */ }
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return json(req, { error: "message_id" }, 400);

  // Con la sesión de quien pide: si no lo puede ver, no existe para él.
  const comoUsuario = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const { data: msg } = await comoUsuario.from("chat_messages")
    .select("id, type, file_url, file_name, is_deleted").eq("id", messageId).maybeSingle();
  if (!msg || msg.is_deleted || !msg.file_url) return json(req, { error: "no_encontrado" }, 404);

  const admin = createClient(SUPABASE_URL, SERVICE);
  const { data: hecha } = await admin.from("chat_transcripciones").select("texto, dudosa").eq("message_id", messageId).maybeSingle();
  if (hecha) return json(req, { texto: hecha.texto, dudosa: hecha.dudosa, guardada: true });

  // El audio solo se baja de nuestro propio Storage (nunca de una URL cualquiera).
  if (!String(msg.file_url).startsWith(`${SUPABASE_URL}/storage/`)) return json(req, { error: "origen" }, 400);
  const resp = await fetch(msg.file_url);
  if (!resp.ok) return json(req, { error: "audio" }, 502);
  const blob = await resp.blob();
  if (blob.size === 0 || blob.size > MAX_BYTES) return json(req, { error: "tamano" }, 413);

  let w: Whisper | null = null;
  let viaGroq = false;
  if (SELF_HOSTED_URL) w = await whisper(SELF_HOSTED_URL, SELF_HOSTED_KEY ? `Bearer ${SELF_HOSTED_KEY}` : null, blob, SELF_HOSTED_MODEL);
  if (!w && GROQ_API_KEY) { w = await whisper(GROQ_URL, `Bearer ${GROQ_API_KEY}`, blob, GROQ_MODEL); viaGroq = !!w; }
  if (!w) return json(req, { error: "sin_servicio" }, 503);

  const texto = corregirTerminos((w.text ?? "").trim()).texto || "…";
  const esDudosa = dudosa(w);
  await admin.from("chat_transcripciones").upsert({ message_id: messageId, texto, dudosa: esDudosa });
  if (viaGroq) {
    await logGroqAudioUsage({ operation: "messenger_nota_de_voz", model: GROQ_MODEL, audioSeconds: Math.round(w.duration ?? 0), characters: texto.length });
  }
  return json(req, { texto, dudosa: esDudosa, guardada: false });
});
