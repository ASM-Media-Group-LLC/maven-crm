import { corsFor } from "../_shared/cors.ts";
// Meet — puerta PÚBLICA para invitados sin cuenta en Maven.
//
// Es el único endpoint de Meet que atiende a alguien sin sesión, así que acá vive
// toda la desconfianza:
//
//   1. GOLPEAR NO DA ACCESO. `knock` crea una solicitud pendiente y devuelve un
//      secreto para consultar el estado. El token de LiveKit se emite en `claim`,
//      y solo si alguien de adentro ya admitió. Emitirlo antes convertiría la
//      sala de espera en un adorno.
//   2. RATE LIMIT por hash de IP: sin esto, probar códigos de 6 caracteres en
//      masa hasta encontrar una reunión viva es trivial.
//   3. DOS RECHAZOS Y AFUERA, como Workspace for Education: quien fue rechazado
//      dos veces en una reunión no puede volver a pedir.
//   4. La IP se guarda HASHEADA con un salt del servidor. Alcanza para contar
//      abuso y no es un registro de direcciones de gente.
//
// El token que emite da micrófono y cámara, NUNCA roomAdmin: un invitado no
// puede mutear ni echar a nadie.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { agenciaDePersona, agenciaDeReunion, agenciaDeSala } from "../_shared/livekit-agencia.ts";
import {
  idDeDispositivo, linkSirveParaLaLlamada, nombreDeInvitado, tieneFuncionDeInvitar, TTL_TOKEN_INVITADO_S, resolverLink,
  type LlamadaDelLink,
} from "../_shared/meet-link.ts";

const corsHeaders = (req: Request) => corsFor(req, { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version" });

function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}

// 02/12/2026: cada error va con un CÓDIGO (`code`) y el navegador lo traduce
// (meet.errores.<código>): el texto en castellano queda solo de respaldo para
// clientes viejos. Así un invitado en inglés no ve «Este link venció».
function err(req: Request, msg: string, status = 400, code = "fallo") {
  return json(req, { error: msg, code }, status);
}

// ── LiveKit token (mismo esquema que livekit-token / cowork-session) ──────
function base64UrlEncode(data: Uint8Array): string {
  let b64 = "";
  for (let i = 0; i < data.length; i += 8192) {
    b64 += String.fromCharCode(...data.subarray(i, i + 8192));
  }
  return btoa(b64).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function strToBytes(s: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(s);
}

async function signHS256(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", strToBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, strToBytes(payload)));
  return base64UrlEncode(sig);
}

async function createGuestToken(
  apiKey: string, apiSecret: string, identity: string, name: string, room: string, ttl = TTL_TOKEN_INVITADO_S,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    iss: apiKey, sub: identity, iat: now, nbf: now, exp: now + ttl, name,
    video: {
      roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: true,
      roomAdmin: false, // un invitado nunca modera
      // Ni cambia su propia metadata (ahí dice isGuest: true).
      canUpdateOwnMetadata: false,
      // Micrófono, cámara y compartir pantalla (con su audio), como en Google
      // Meet. Nada más: un invitado no publica otras fuentes.
      canPublishSources: ["microphone", "camera", "screen_share", "screen_share_audio"],
    },
    metadata: JSON.stringify({ name, isGuest: true }),
  };
  const hB64 = base64UrlEncode(strToBytes(JSON.stringify(header)));
  const pB64 = base64UrlEncode(strToBytes(JSON.stringify(payload)));
  return `${hB64}.${pB64}.${await signHS256(`${hB64}.${pB64}`, apiSecret)}`;
}

async function hashIp(ip: string, salt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", strToBytes(`${salt}:${ip}`));
  return base64UrlEncode(new Uint8Array(digest)).slice(0, 32);
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("cf-connecting-ip") || "unknown";
}

function normalizeCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

// Límites del endpoint público.
const MAX_ATTEMPTS_PER_10MIN = 8;   // intentos (acertados o no) por IP
const MAX_DENIALS_PER_ROOM = 2;     // rechazos antes de cerrarle la puerta

// VOLVER SOLO TRAS UNA CAÍDA. Alvaro, 17/11/2026: 15 min.
// Un invitado al que se le cae la llamada (cerró la pestaña sin querer, recargó,
// se le fue el internet) vuelve a entrar SOLO, desde el mismo navegador, sin que
// nadie de adentro lo admita otra vez, durante este tiempo desde que salió.
// Pasado eso, o si colgó a propósito, golpea de nuevo (la regla de Jhon del
// 09/09: colgar termina la admisión). Antes cada caída lo mandaba a pedir
// entrada otra vez: 13 invitados tuvieron que pedirla de 2 a 4 veces en la misma
// reunión.
const REENTRADA_DEL_INVITADO_MS = 15 * 60 * 1000;

// Telemetría de la llamada del invitado (cortes y salud, como la del equipo en
// llamada_cortes / llamada_salud, que exigen sesión). Topes por invitado y por
// 10 minutos para que el endpoint público no sea un balde sin fondo.
const FASES_DE_CORTE = new Set([
  "recarga", "parpadeo", "parpadeo_ok", "caida", "salida", "reentrada_ok", "reentrada_agotada",
  "equipo_dormido", "parpadeo_tras_dormir", "parpadeo_ok_tras_dormir", "reentrada_ok_tras_dormir", "reentrada_agotada_tras_dormir",
]);
const MAX_CORTES_POR_10MIN = 60;
const MAX_SALUD_POR_10MIN = 15;
const MAX_JSON_TELEMETRIA = 6000; // caracteres del contexto o de la muestra

/** Un objeto JSON plano y chico, o null. Lo que manda el navegador no se cree. */
function objetoChico(v: unknown): Record<string, unknown> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  try {
    return JSON.stringify(v).length <= MAX_JSON_TELEMETRIA ? v as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Texto corto o null. */
function textoCorto(v: unknown, max: number): string | null {
  return typeof v === "string" && v.length > 0 ? v.slice(0, max) : null;
}

interface PedidoDeInvitado {
  id: string;
  meet_room_id: string;
  guest_name: string;
  status: string;
  left_at: string | null;
  decided_by: string | null;
  /** Ausente mientras la base no tenga la migración 20261117150000: cuenta como
   *  salida a propósito (la regla de antes). */
  salio_a_proposito?: boolean | null;
}

/** ¿Salió por una CAÍDA hace menos de REENTRADA_DEL_INVITADO_MS? */
function puedeVolverSolo(p: PedidoDeInvitado, ahora: number): boolean {
  if (!p.left_at) return false;
  const fuera = ahora - Date.parse(p.left_at);
  return p.salio_a_proposito === false && Number.isFinite(fuera) && fuera <= REENTRADA_DEL_INVITADO_MS;
}

// ── SACADO POR EL ANFITRIÓN NO VUELVE (02/12/2026) ─────────────────────────
// Se bloquea el DISPOSITIVO (un id que genera y guarda el navegador del
// invitado, hasheado con el salt del servidor), nunca la IP: con la IP se
// quedaban afuera otros invitados de la misma oficina (Alvaro, 02/12/2026).
//
// Dónde queda anotado:
//  · Meet: en la fila de su pedido (meet_guest_requests). Una entrada por link
//    directo guarda en `ip_hash` la huella del dispositivo con el prefijo «d:»
//    (en esas filas la IP no se usa para nada; la sala de espera sí guarda la
//    IP, que cuenta los rechazos). Al sacarlo, livekit-moderate deja su pedido
//    `denied` con hora de salida. No necesita tablas nuevas.
//  · Llamada del Messenger: no tiene pedido. Queda para la tabla
//    meet_invitados_entradas (migración PENDIENTE, el dueño dijo «todavía
//    no»). Mientras no exista, esas funciones no anotan ni bloquean nada.

/** La huella del dispositivo como se guarda en meet_guest_requests.ip_hash. */
const huellaDeDispositivo = (deviceHash: string) => `d:${deviceHash}`;

// deno-lint-ignore no-explicit-any
async function estaSacado(admin: any, sala: string, deviceHash: string | null, desde?: string | null): Promise<boolean> {
  if (!deviceHash) return false;
  let q = admin.from("meet_invitados_entradas").select("id")
    .eq("livekit_room_name", sala).not("sacado_at", "is", null).eq("device_hash", deviceHash);
  if (desde) q = q.gte("created_at", desde);
  const { data, error } = await q.limit(1);
  if (error) return false; // sin la tabla (migración pendiente): no se bloquea por aquí
  return (data ?? []).length > 0;
}

// deno-lint-ignore no-explicit-any
async function anotarEntrada(admin: any, fila: {
  guest_identity: string; livekit_room_name: string; invite_link_id?: string | null;
  device_hash: string | null; guest_name: string;
}): Promise<void> {
  // Sin la tabla (migración pendiente) falla en silencio: no es un error.
  await admin.from("meet_invitados_entradas").insert(fila).then(() => {}, () => {});
}

/** En un Meet, ¿este dispositivo ya fue sacado de esta reunión? */
// deno-lint-ignore no-explicit-any
async function sacadoDelMeet(admin: any, meetRoomId: string, deviceHash: string | null): Promise<boolean> {
  if (!deviceHash) return false;
  const { data, error } = await admin.from("meet_guest_requests").select("id")
    .eq("meet_room_id", meetRoomId).eq("ip_hash", huellaDeDispositivo(deviceHash)).eq("status", "denied")
    .not("left_at", "is", null).limit(1);
  if (error) return false;
  return (data ?? []).length > 0;
}

/** La última llamada (fila de `calls`) de una sala del Messenger, viva o no. */
// deno-lint-ignore no-explicit-any
async function ultimaLlamada(admin: any, sala: string): Promise<LlamadaDelLink | null> {
  const { data } = await admin.from("calls").select("created_at, call_status")
    .eq("room_id", sala).gte("created_at", new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString())
    .order("created_at", { ascending: false }).limit(1);
  return (data ?? [])[0] ?? null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const body = await req.json().catch(() => ({}));
    const { action } = body;

    const lkUrl = Deno.env.get("LIVEKIT_URL")!;
    const lkKey = Deno.env.get("LIVEKIT_API_KEY")!;
    const lkSecret = Deno.env.get("LIVEKIT_API_SECRET")!;
    // Si no hay salt configurado usamos el secreto de service_role como salt:
    // nunca sale de acá y el hash solo tiene que ser estable e imposible de
    // revertir a la IP.
    const ipSalt = Deno.env.get("MEET_GUEST_IP_SALT") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // El mismo secreto con el que meet-room firma los links de invitado.
    const secretoDeLinks = Deno.env.get("MEET_LINK_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    // El dispositivo del invitado (02/12/2026), hasheado como la IP.
    const dispositivo = idDeDispositivo(body.device);
    const deviceHash = dispositivo ? await hashIp(`dispositivo:${dispositivo}`, ipSalt) : null;

    // ═══════════════════════════════════════════════════════════════
    // KNOCK — "quiero entrar". NO devuelve token de LiveKit.
    // ═══════════════════════════════════════════════════════════════
    if (action === "knock") {
      const code = normalizeCode(body.code);
      if (code.length !== 6) return err(req, "Código inválido", 400, "codigo_invalido");
      // La misma limpieza que el link directo (02/12/2026).
      const guestName = nombreDeInvitado(body.name);
      if (!guestName) return err(req, "Escribe tu nombre para pedir entrar", 400, "falta_nombre");

      const ipHash = await hashIp(clientIp(req), ipSalt);

      // Rate limit ANTES de tocar la reunión, así un barrido de códigos se corta
      // aunque acierte.
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count: recentAttempts } = await admin.from("meet_guest_attempts")
        .select("*", { count: "exact", head: true })
        .eq("ip_hash", ipHash).gte("created_at", since);
      if (recentAttempts !== null && recentAttempts >= MAX_ATTEMPTS_PER_10MIN) {
        return err(req, "Demasiados intentos. Espera unos minutos.", 429, "demasiados_intentos");
      }

      const { data: room } = await admin.from("meet_rooms")
        .select("id, name, livekit_room_name, status")
        .eq("code", code).maybeSingle();

      await admin.from("meet_guest_attempts").insert({ ip_hash: ipHash, ok: !!room });
      // Purga barata: la tabla es solo telemetría de abuso.
      await admin.from("meet_guest_attempts")
        .delete().lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

      if (!room) return err(req, "Código inválido", 404, "codigo_invalido");
      if (room.status !== "active") return err(req, "Esa reunión ya terminó", 410, "reunion_terminada");

      // Sacado por el anfitrión: no vuelve a pedir (02/12/2026).
      if (await estaSacado(admin, room.livekit_room_name, deviceHash)
          || await sacadoDelMeet(admin, room.id, deviceHash)) {
        return err(req, "Te sacaron de esta reunión.", 403, "sacado");
      }

      // Dos rechazos en ESTA reunión y no se puede volver a pedir.
      const { count: denials } = await admin.from("meet_guest_requests")
        .select("*", { count: "exact", head: true })
        .eq("meet_room_id", room.id).eq("ip_hash", ipHash).eq("status", "denied");
      if (denials !== null && denials >= MAX_DENIALS_PER_ROOM) {
        return err(req, "Tu solicitud fue rechazada. Contacta a quien te invitó.", 403, "rechazado");
      }

      const guestToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");

      const { error: insErr } = await admin.from("meet_guest_requests").insert({
        meet_room_id: room.id, guest_name: guestName, guest_token: guestToken, ip_hash: ipHash,
      });
      if (insErr) { console.error("[meet-guest] knock:", insErr.message); return err(req, "No se pudo pedir entrada.", 500, "fallo"); }

      return json(req, { guestToken, roomName: room.name, status: "pending" });
    }

    // ═══════════════════════════════════════════════════════════════
    // CLAIM — "¿ya me admitieron?". Devuelve el token SOLO si sí.
    // ═══════════════════════════════════════════════════════════════
    // ═══════════════════════════════════════════════════════════════
    // LINK DIRECTO (Alvaro, 17/11/2026): «el invitado abre un link, escribe
    // su nombre y entra», sin sala de espera. La sala de espera de arriba
    // (knock/claim) sigue para quien llega solo con el código de 6 letras.
    //
    //   · linkInfo: ¿este link sirve? Devuelve SOLO el nombre visible de la
    //     reunión (para el «Vas a entrar a…»; en una llamada de uno a uno,
    //     «Llamada con <quien invitó>»), nunca el nombre de la sala.
    //   · joinLink: con nombre, entra. El token de LiveKit es de la sala que
    //     dice la fila del link (nunca una que mande el navegador), sin
    //     roomAdmin y solo con micrófono, cámara y pantalla.
    // ═══════════════════════════════════════════════════════════════
    if (action === "linkInfo" || action === "joinLink" || action === "memberLink") {
      const ipHash = await hashIp(clientIp(req), ipSalt);
      const since = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { count: recentAttempts } = await admin.from("meet_guest_attempts")
        .select("*", { count: "exact", head: true })
        .eq("ip_hash", ipHash).gte("created_at", since);
      if (recentAttempts !== null && recentAttempts >= MAX_ATTEMPTS_PER_10MIN * 2) {
        return err(req, "Demasiados intentos. Espera unos minutos.", 429, "demasiados_intentos");
      }

      // Link largo (id.firma, los ya enviados) o corto (abc-defg-hjk). El corto
      // se busca entre los links de los últimos 30 días: incluye los vencidos y
      // anulados para poder decir «venció» en vez de «no es válido».
      const linkId = await resolverLink(body.link, secretoDeLinks, async () => {
        const desde = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const { data, error } = await admin.from("meet_invite_links")
          .select("id").gte("created_at", desde)
          .order("created_at", { ascending: false }).limit(2000);
        if (error) throw new Error(error.message);
        return (data ?? []).map((f: { id: string }) => f.id);
      });
      const { data: link } = linkId
        ? await admin.from("meet_invite_links").select("*").eq("id", linkId).maybeSingle()
        : { data: null };
      // Solo los intentos FALLIDOS cuentan para el tope: un invitado de verdad
      // que recarga la página no se queda afuera por eso.
      if (!link) {
        await admin.from("meet_guest_attempts").insert({ ip_hash: ipHash, ok: false });
        return err(req, "Este link no es válido", 404, "link_invalido");
      }
      if (link.revoked_at) return err(req, "Este link fue anulado. Pide uno nuevo a quien te invitó.", 410, "link_anulado");
      if (new Date(link.expires_at).getTime() <= Date.now()) {
        return err(req, "Este link venció. Pide uno nuevo a quien te invitó.", 410, "link_vencido");
      }

      // La sala tiene que seguir siendo de la agencia del link, y quien lo
      // repartió seguir siendo de esa agencia y supervisor o más: si lo bajaron
      // de rol o se fue, sus links se apagan solos.
      const agenciaSala = await agenciaDeSala(admin, link.livekit_room_name);
      if (!agenciaSala || agenciaSala !== link.tenant_id
          || await agenciaDePersona(admin, link.created_by) !== link.tenant_id) {
        return err(req, "Este link ya no sirve. Pide uno nuevo a quien te invitó.", 410, "link_no_sirve");
      }
      const { data: sigueSupervisor, error: rolErr } = await admin.rpc("is_in_role_group", {
        _user_id: link.created_by, _group: "supervisor_or_above",
      });
      if (rolErr) return err(req, "No se pudo revisar el link. Intenta de nuevo.", 503, "fallo");
      // O con la función de Posición para invitar gente de afuera (02/12/2026).
      if (sigueSupervisor !== true && !(await tieneFuncionDeInvitar(admin, link.created_by))) return err(req, "Este link ya no sirve. Pide uno nuevo a quien te invitó.", 410, "link_no_sirve");

      // El nombre visible: el de la reunión de Meet, o el de la conversación
      // del Messenger (si es un grupo con nombre). Nada más.
      let nombreVisible = "Reunión";
      let reunion: { id: string; status: string; scheduled_for?: string | null } | null = null;
      let llamada: LlamadaDelLink | null = null;
      if (link.livekit_room_name.startsWith("meet_")) {
        const { data: room } = await admin.from("meet_rooms")
          .select("id, name, status, scheduled_for").eq("livekit_room_name", link.livekit_room_name).maybeSingle();
        if (!room || room.status !== "active") return err(req, "Esa reunión ya terminó", 410, "reunion_terminada");
        reunion = room;
        nombreVisible = room.name || nombreVisible;
      } else {
        // EL LINK MUERE CON SU LLAMADA (02/12/2026). La sala de una
        // conversación es siempre la misma: sin esto el link abría las llamadas
        // internas de los días siguientes. Sirve solo mientras siga viva la
        // llamada en la que se creó.
        llamada = await ultimaLlamada(admin, link.livekit_room_name);
        if (!linkSirveParaLaLlamada(link.created_at, llamada)) {
          return err(req, "Esa llamada ya terminó. Pide un link nuevo a quien te invitó.", 410, "llamada_terminada");
        }
        const { data: conv } = await admin.from("chat_conversations")
          .select("name").eq("id", link.livekit_room_name.slice("call-".length)).maybeSingle();
        if (conv?.name) {
          nombreVisible = String(conv.name);
        } else {
          // Llamada de uno a uno: se muestra quién te invitó, como en Skype.
          const { data: quien } = await admin.from("profiles").select("full_name").eq("id", link.created_by).maybeSingle();
          nombreVisible = quien?.full_name ? `Llamada con ${quien.full_name}` : "Llamada";
        }
      }

      // Sacado por el anfitrión: ni el «Vas a entrar a…» (02/12/2026).
      const sacado = action !== "memberLink" && (
        await estaSacado(admin, link.livekit_room_name, deviceHash, llamada?.created_at ?? null)
        || (reunion ? await sacadoDelMeet(admin, reunion.id, deviceHash) : false));
      if (sacado) return err(req, "Te sacaron de esta reunión.", 403, "sacado");

      if (action === "linkInfo") {
        return json(req, { ok: true, roomName: nombreVisible, scheduledFor: reunion?.scheduled_for ?? null });
      }

      // COMO ZOOM (30/11/2026): quien abre el link CON su cuenta de Maven (en la
      // app o el navegador) y es de la agencia del link entra con su cuenta, sin
      // escribir su nombre. Devuelve con qué entrar; el token lo da la ruta de
      // siempre (meet-room joinByCode o /call), que revisa sus permisos.
      if (action === "memberLink") {
        const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
        const { data: quien } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
        const uid = quien?.user?.id ?? null;
        if (!uid || await agenciaDePersona(admin, uid) !== link.tenant_id) return json(req, { ok: false });
        if (reunion) {
          const { data: sala } = await admin.from("meet_rooms").select("code").eq("id", reunion.id).maybeSingle();
          return json(req, { ok: !!sala?.code, tipo: "meet", code: sala?.code ?? null, roomName: nombreVisible });
        }
        return json(req, { ok: true, tipo: "llamada", room: link.livekit_room_name, roomName: nombreVisible });
      }

      const guestName = nombreDeInvitado(body.name);
      if (!guestName) return err(req, "Escribe tu nombre para entrar", 400, "falta_nombre");

      // Para un Meet queda anotado como admitido por quien repartió el link:
      // el historial dice quién dejó entrar a quién, y «Salir» (leave) funciona
      // igual que con la sala de espera.
      const guestToken = `${crypto.randomUUID()}${crypto.randomUUID()}`.replace(/-/g, "");
      let identidad = `guest_${crypto.randomUUID()}`;
      if (reunion) {
        const { data: fila, error: insErr } = await admin.from("meet_guest_requests").insert({
          // La huella del dispositivo (o la IP si no mandó id): para no dejarlo
          // volver si lo sacan, sin bloquear a nadie más de su oficina.
          meet_room_id: reunion.id, guest_name: guestName, guest_token: guestToken,
          ip_hash: deviceHash ? huellaDeDispositivo(deviceHash) : ipHash,
          status: "admitted", decided_at: new Date().toISOString(), decided_by: link.created_by,
          invite_link_id: link.id,
        }).select("id").single();
        if (insErr) return err(req, "No se pudo entrar. Intenta de nuevo.", 500, "fallo");
        identidad = `guest_${fila.id}`;
      }
      await admin.from("meet_invite_links").update({ uses: (link.uses ?? 0) + 1 }).eq("id", link.id);
      await anotarEntrada(admin, {
        guest_identity: identidad, livekit_room_name: link.livekit_room_name, invite_link_id: link.id,
        device_hash: deviceHash, guest_name: guestName,
      });

      const token = await createGuestToken(lkKey, lkSecret, identidad, guestName, link.livekit_room_name);
      return json(req, {
        status: "admitted", token, url: lkUrl, room: link.livekit_room_name,
        roomName: nombreVisible, guestName, guestToken: reunion ? guestToken : null,
        expiresAt: new Date(Date.now() + TTL_TOKEN_INVITADO_S * 1000).toISOString(),
      });
    }

    // El invitado salió. Nadie más puede marcarlo porque hace falta su token,
    // que solo tiene su navegador.
    //  · Colgó (sin `caida`): la admisión se termina; volver es pedir de nuevo.
    //  · `caida: true`: se le cerró o recargó la página en medio de la llamada.
    //    Cuenta la ÚLTIMA salida: desde ahí corren los 15 minutos para volver
    //    solo (REENTRADA_DEL_INVITADO_MS).
    // Una salida a propósito no se vuelve caída después. Un cliente viejo no
    // manda `caida`: queda como antes, a propósito.
    if (action === "leave") {
      const guestToken = String(body.guestToken ?? "");
      if (guestToken.length < 32) return err(req, "Solicitud inválida", 400, "solicitud_invalida");
      const porCaida = body.caida === true;
      const { error: errSalida } = await admin.from("meet_guest_requests")
        .update({ left_at: new Date().toISOString(), salio_a_proposito: !porCaida })
        .eq("guest_token", guestToken).or("left_at.is.null,salio_a_proposito.eq.false");
      if (errSalida) {
        // La base todavía sin la columna (migración 20261117150000): la regla de
        // antes, la hora que importa es la de la primera salida.
        await admin.from("meet_guest_requests")
          .update({ left_at: new Date().toISOString() })
          .eq("guest_token", guestToken).is("left_at", null);
      }
      return json(req, { ok: true });
    }

    // ═══════════════════════════════════════════════════════════════
    // TELEMETRIA — los cortes y la salud de la llamada del invitado.
    // ═══════════════════════════════════════════════════════════════
    // Solo con un pedido ADMITIDO que siga en la llamada o se haya caído hace
    // poco. La fila sale del pedido, no de lo que diga el navegador: el invitado
    // no puede escribir a nombre de otro ni de otra reunión.
    if (action === "telemetria") {
      const guestToken = String(body.guestToken ?? "");
      if (guestToken.length < 32) return err(req, "Solicitud inválida", 400, "solicitud_invalida");
      const tipo = body.tipo === "corte" || body.tipo === "salud" ? body.tipo : null;
      if (!tipo) return err(req, "Tipo inválido", 400);

      const { data: pedido } = await admin.from("meet_guest_requests")
        .select("*").eq("guest_token", guestToken).maybeSingle();
      const p = pedido as PedidoDeInvitado | null;
      if (!p || p.status !== "admitted") return err(req, "Solicitud no encontrada", 404);
      // Colgó a propósito, o se cayó hace más de 15 minutos: ya no está.
      if (p.left_at && !puedeVolverSolo(p, Date.now())) return json(req, { ok: false, motivo: "salio" });

      const tabla = tipo === "corte" ? "llamada_cortes_invitados" : "llamada_salud_invitados";
      const tope = tipo === "corte" ? MAX_CORTES_POR_10MIN : MAX_SALUD_POR_10MIN;
      const { count, error: errCuenta } = await admin.from(tabla)
        .select("*", { count: "exact", head: true })
        .eq("guest_request_id", p.id).gte("creado", new Date(Date.now() - 10 * 60 * 1000).toISOString());
      // Un fallo no es «cero»: sin saber cuántas van, no se anota.
      if (errCuenta || count === null) return err(req, "No se pudo anotar", 503);
      if (count >= tope) return json(req, { ok: false, motivo: "tope" }, 429);

      const sala = textoCorto(body.sala, 120);
      if (tipo === "corte") {
        const fase = textoCorto(body.fase, 40);
        if (!fase || !FASES_DE_CORTE.has(fase)) return err(req, "Fase inválida", 400);
        const { error: insErr } = await admin.from("llamada_cortes_invitados").insert({
          guest_request_id: p.id, meet_room_id: p.meet_room_id, sala, fase,
          motivo: textoCorto(body.motivo, 60), contexto: objetoChico(body.contexto),
        });
        if (insErr) return err(req, insErr.message, 500);
      } else {
        const datos = objetoChico(body.datos);
        if (!datos) return err(req, "Muestra inválida", 400);
        const { error: insErr } = await admin.from("llamada_salud_invitados").insert({
          guest_request_id: p.id, meet_room_id: p.meet_room_id, sala, datos,
        });
        if (insErr) return err(req, insErr.message, 500);
      }
      return json(req, { ok: true });
    }

    if (action === "claim") {
      const guestToken = String(body.guestToken ?? "");
      if (guestToken.length < 32) return err(req, "Solicitud inválida", 400, "solicitud_invalida");

      // `*` y no la lista de columnas: mientras la base no tenga
      // `salio_a_proposito`, nombrarla rompería TODOS los claim.
      const { data: pedido } = await admin.from("meet_guest_requests")
        .select("*")
        .eq("guest_token", guestToken).maybeSingle();
      const request = pedido as PedidoDeInvitado | null;
      if (!request) return err(req, "Solicitud no encontrada", 404, "solicitud_no_encontrada");

      // Lo sacó el anfitrión (02/12/2026): livekit-moderate deja el pedido
      // `denied` CON hora de salida (un rechazo en la puerta no la tiene). No
      // vuelve, ni dentro de los 15 minutos de una caída.
      if (request.status === "denied" && request.left_at) return json(req, { status: "removed" });

      // Ya colgó una vez: esa entrada se consumió. Volver exige pedir de nuevo
      // y que alguien de adentro apruebe otra vez (Jhon, 09/09/2026). Antes la
      // admisión era para siempre y el token guardado lo devolvía derecho a la
      // llamada, así que con el enlace un externo entraba y salía todo el día.
      // Salvo una CAÍDA de hace menos de 15 minutos (Alvaro, 17/11/2026): ahí
      // vuelve solo, con la misma admisión.
      if (request.left_at && !puedeVolverSolo(request, Date.now())) return json(req, { status: "left" });

      if (request.status === "denied") return json(req, { status: "denied" });
      if (request.status === "pending") return json(req, { status: "pending" });

      const { data: room } = await admin.from("meet_rooms")
        .select("*").eq("id", request.meet_room_id).maybeSingle();
      if (!room) return err(req, "Reunión no encontrada", 404, "reunion_terminada");
      if (room.status !== "active") return json(req, { status: "ended" });
      if (await estaSacado(admin, room.livekit_room_name, deviceHash)) {
        return json(req, { status: "removed" });
      }

      // La admisión vale solo si la dio alguien de la agencia de la reunión
      // (entrega 3c; meet-room y la base ya lo exigen al admitir). Si no, es como
      // un rechazo: el invitado puede volver a pedir y que lo admita alguien de
      // adentro. El token es de ESTA sala y de ninguna otra: la del pedido, nunca
      // una que mande el cliente.
      const agenciaDeLaReunion = await agenciaDeReunion(admin, room);
      if (!agenciaDeLaReunion || await agenciaDePersona(admin, request.decided_by) !== agenciaDeLaReunion) {
        return json(req, { status: "denied" });
      }

      // Vuelve solo tras una caída: la admisión sigue abierta (si se vuelve a
      // caer, esa salida cuenta otros 15 minutos; si cuelga, se termina).
      if (request.left_at) {
        await admin.from("meet_guest_requests").update({ left_at: null }).eq("id", request.id);
      }

      // Identidad propia y marcada, para que en la sala se vea que es un invitado
      // y no se confunda con una cuenta de Maven.
      const identidad = `guest_${request.id}`;
      const nombre = nombreDeInvitado(request.guest_name) ?? "Invitado";
      // Una fila por identidad: el claim se repite (recargas, token por vencer).
      const { data: yaAnotada } = await admin.from("meet_invitados_entradas").select("id")
        .eq("guest_identity", identidad).limit(1);
      if (!yaAnotada?.length) {
        await anotarEntrada(admin, {
          guest_identity: identidad, livekit_room_name: room.livekit_room_name,
          device_hash: deviceHash, guest_name: nombre,
        });
      }
      const token = await createGuestToken(lkKey, lkSecret, identidad, nombre, room.livekit_room_name);

      return json(req, {
        status: "admitted", token, url: lkUrl,
        room: room.livekit_room_name, roomName: room.name, guestName: nombre,
        expiresAt: new Date(Date.now() + TTL_TOKEN_INVITADO_S * 1000).toISOString(),
      });
    }

    return err(req, "Acción desconocida", 400, "solicitud_invalida");
  } catch (e) {
    console.error("meet-guest error:", e);
    return err(req, "Algo salió mal. Intenta de nuevo.", 500, "fallo");
  }
});
