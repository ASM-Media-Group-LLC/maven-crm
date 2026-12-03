import { corsFor } from "../_shared/cors.ts";
// Moderación REAL de llamadas: mutear, expulsar, quitar la palabra y terminar.
//
// POR QUÉ EXISTE: antes esto se hacía publicando un mensaje por el canal de datos
// de LiveKit y esperando que el cliente de la víctima se muteara o se
// desconectara solo. Era honor system — con la consola abierta, ignorabas el
// mensaje y te quedabas — y encima el chequeo de "eres admin" que corría en el
// receptor daba verdadero para cualquiera (comparaba `canPublish && canSubscribe`,
// que todo participante tiene).
//
// Ahora la acción la ejecuta el SERVIDOR de LiveKit por su API twirp, y la
// autorización la responde la base (`can_moderate_livekit_room`), que sabe quién
// es host de cada tipo de sala: creador/co-anfitrión de un Meet, host de una
// sesión de Cowork, o quien inició una llamada 1:1.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { enviarAvisoASala, nombreDeUsuario } from "../_shared/livekit-aviso.ts";
import { agenciaDePersona, revisarSala } from "../_shared/livekit-agencia.ts";

const corsHeaders = (req: Request) => corsFor(req, { "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version" });

function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders(req), "Content-Type": "application/json" } });
}

// 02/12/2026: con un CÓDIGO (`code`) que el navegador traduce
// (meet.errores.<código>). Nada de «Unauthorized» ni «LiveKit RemoveParticipant
// 502» en pantalla; el texto queda de respaldo para clientes viejos.
function err(req: Request, msg: string, status = 400, code = "fallo") {
  return json(req, { error: msg, code }, status);
}

function base64UrlEncode(data: Uint8Array): string {
  let b64 = "";
  for (let i = 0; i < data.length; i += 8192) b64 += String.fromCharCode(...data.subarray(i, i + 8192));
  return btoa(b64).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function strToBytes(s: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(s);
}

async function signHS256(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", strToBytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64UrlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", key, strToBytes(payload))));
}

// Token de ADMINISTRACIÓN de sala: no es para unirse, es para que la API twirp
// acepte las órdenes. Vive 60 segundos — solo tiene que durar esta petición.
//
// OJO con los grants: `roomAdmin` habilita ListParticipants, MutePublishedTrack,
// UpdateParticipant y RemoveParticipant, pero DeleteRoom exige `roomCreate` y
// devuelve 401 sin él. Se pide solo cuando hace falta (menor privilegio).
async function createAdminToken(
  apiKey: string, apiSecret: string, room: string, canDeleteRoom = false,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const payload = {
    iss: apiKey, sub: "maven-moderation", iat: now, nbf: now, exp: now + 60,
    video: canDeleteRoom ? { roomAdmin: true, roomCreate: true, room } : { roomAdmin: true, room },
  };
  const hB64 = base64UrlEncode(strToBytes(JSON.stringify(header)));
  const pB64 = base64UrlEncode(strToBytes(JSON.stringify(payload)));
  return `${hB64}.${pB64}.${await signHS256(`${hB64}.${pB64}`, apiSecret)}`;
}

// LIVEKIT_URL es el wss:// que usan los clientes; la API de administración vive
// en el mismo host por https.
function httpBase(livekitUrl: string): string {
  return livekitUrl.replace(/^wss:\/\//, "https://").replace(/^ws:\/\//, "http://").replace(/\/+$/, "");
}

async function twirp(
  livekitUrl: string, apiKey: string, apiSecret: string, room: string, method: string, body: unknown,
): Promise<{ ok: boolean; status: number; data: any }> {
  const token = await createAdminToken(apiKey, apiSecret, room, method === "DeleteRoom");
  const res = await fetch(`${httpBase(livekitUrl)}/twirp/livekit.RoomService/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  return { ok: res.ok, status: res.status, data };
}

interface LkTrack { sid: string; type?: string; source?: string; muted?: boolean; }
interface LkParticipant { identity: string; name?: string; tracks?: LkTrack[]; permission?: Record<string, unknown>; }

// El identity de un usuario de Maven es `<uuid>` o `<uuid>_<sufijo>` (y
// `<uuid>__preview` / `__monitor` en Cowork). Los invitados de Meet son
// `guest_<uuid>` y no tienen cuenta.
interface LkParticipantEnSala extends LkParticipant {
  kind?: string | number;
  metadata?: string;
  permission?: { hidden?: boolean } & Record<string, unknown>;
}

// El nombre visible: LiveKit lo lleva en `name`; el token de Maven además lo
// repite dentro de `metadata` (JSON con {name}). Cualquiera de los dos sirve.
function nombreDeLiveKit(p: LkParticipantEnSala): string | null {
  if (p.name?.trim()) return p.name.trim();
  try {
    const meta = p.metadata ? JSON.parse(p.metadata) : null;
    if (typeof meta?.name === "string" && meta.name.trim()) return meta.name.trim();
  } catch { /* metadata que no es JSON */ }
  return null;
}

function userIdFromIdentity(identity: string): string | null {
  if (identity.startsWith("guest_")) return null;
  const head = identity.split("_")[0];
  return /^[0-9a-f-]{36}$/i.test(head) ? head : null;
}

/** Deja anotado que el anfitrión sacó a este invitado (02/12/2026).
 *  · Meet: su pedido queda `denied` con hora de salida. Ni el «volver tras una
 *    caída» ni el claim lo dejan, y meet-guest no deja entrar de nuevo a ese
 *    DISPOSITIVO (la huella va en el pedido; nunca se bloquea por IP).
 *  · Llamada del Messenger: meet_invitados_entradas (migración PENDIENTE, el
 *    dueño dijo «todavía no»). Sin la tabla, esto no hace nada.
 *  Nada de esto corta la expulsión si falla. */
// deno-lint-ignore no-explicit-any
async function cerrarLaPuertaAlInvitado(admin: any, room: string, identity: string, userId: string): Promise<void> {
  const ahora = new Date().toISOString();
  // Sin la tabla (migración pendiente) devuelve error: no es un problema.
  await admin.from("meet_invitados_entradas")
    .update({ sacado_at: ahora, sacado_por: userId })
    .eq("guest_identity", identity).eq("livekit_room_name", room);
  const pedido = identity.slice("guest_".length);
  if (room.startsWith("meet_") && /^[0-9a-f-]{36}$/i.test(pedido)) {
    const { data: reunion } = await admin.from("meet_rooms").select("id").eq("livekit_room_name", room).maybeSingle();
    if (!reunion) return;
    const { error: e2 } = await admin.from("meet_guest_requests")
      .update({ status: "denied", left_at: ahora, salio_a_proposito: true })
      .eq("id", pedido).eq("meet_room_id", reunion.id);
    if (e2) {
      // Sin la columna salio_a_proposito (migración vieja): sin ella.
      await admin.from("meet_guest_requests").update({ status: "denied", left_at: ahora })
        .eq("id", pedido).eq("meet_room_id", reunion.id);
    }
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders(req) });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return err(req, "Unauthorized", 401, "sin_sesion");

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: userData, error: authErr } = await supabase.auth.getUser();
    if (authErr || !userData?.user) return err(req, "Unauthorized", 401, "sin_sesion");
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "");
    const room = String(body.room ?? "").trim();
    if (!room) return err(req, "room required", 400, "solicitud_invalida");

    // ── La sala tiene que ser de la agencia de quien llama (entrega 3c) ──
    // ANTES de cualquier acción, también de «quién está»: con el nombre de una
    // sala de otra agencia se veía quién estaba adentro (nombre y foto) y un
    // admin de cualquier agencia terminaba la llamada (endRoom solo miraba el
    // rol). Una sala de otra agencia contesta igual que una que no existe.
    const miAgencia = await agenciaDePersona(admin, userId);
    const sala = await revisarSala(admin, miAgencia, room);
    if (!sala.ok) return err(req, sala.error, sala.status, "sala_no_encontrada");

    const lkUrl = Deno.env.get("LIVEKIT_URL")!;
    const lkKey = Deno.env.get("LIVEKIT_API_KEY")!;
    const lkSecret = Deno.env.get("LIVEKIT_API_SECRET")!;

    // ═══ ¿QUIÉN ESTÁ ADENTRO? (sala de espera, antes de entrar) ═══
    // Como en Google Meet: antes de unirte ves quién ya llegó. Solo LECTURA y
    // solo de lo que cualquiera vería al entrar (nombre y foto), así que alcanza
    // con tener cuenta en Maven y el nombre de la sala — no exige ser anfitrión,
    // por eso va ANTES del chequeo de moderación. Al que pregunta no se le
    // devuelve a sí mismo (puede estar ya adentro desde otra pestaña).
    if (action === "quienesEstan") {
      const res = await twirp(lkUrl, lkKey, lkSecret, room, "ListParticipants", { room });
      // Sala que todavía no existe en LiveKit = nadie adentro, no es un error.
      if (!res.ok && res.status === 404) return json(req, { personas: [] });
      if (!res.ok) return err(req, `LiveKit ListParticipants ${res.status}`, 502, "livekit");

      const participantes = ((res.data?.participants ?? []) as LkParticipantEnSala[]).filter((p) => {
        if (p.permission?.hidden) return false;               // grabadora (egress) y similares
        if (p.kind && p.kind !== "STANDARD" && p.kind !== 0) return false;
        if (/__(monitor|preview)$/.test(p.identity)) return false; // Cowork: el supervisor mirando
        return true;
      });

      // Una persona con dos pestañas abiertas es UNA persona.
      const porUsuario = new Map<string, LkParticipantEnSala>();
      const invitados: LkParticipantEnSala[] = [];
      for (const p of participantes) {
        const uid = userIdFromIdentity(p.identity);
        if (!uid) { invitados.push(p); continue; }
        if (uid === userId) continue;
        if (!porUsuario.has(uid)) porUsuario.set(uid, p);
      }

      const ids = [...porUsuario.keys()];
      const perfiles = new Map<string, { full_name: string | null; avatar_url: string | null; avatar_seed: string | null }>();
      if (ids.length) {
        const { data } = await admin.from("profiles").select("id, full_name, avatar_url, avatar_seed").in("id", ids);
        for (const f of data ?? []) perfiles.set(f.id, f);
      }

      const personas = [
        ...ids.map((uid) => {
          const perfil = perfiles.get(uid);
          const p = porUsuario.get(uid)!;
          return {
            id: uid,
            nombre: perfil?.full_name || nombreDeLiveKit(p) || "Alguien de Maven",
            foto: perfil?.avatar_url ?? null,
            seed: perfil?.avatar_seed ?? null,
            invitado: false,
          };
        }),
        ...invitados.map((p) => ({
          id: p.identity,
          nombre: nombreDeLiveKit(p) || "Invitado",
          foto: null,
          seed: null,
          invitado: true,
        })),
      ];
      return json(req, { personas });
    }

    // ── Autorización ────────────────────────────────────────────────────
    // Silenciar a alguien lo puede hacer CUALQUIERA que esté en la llamada, como
    // en Google Meet: si a un compañero se le quedó el micrófono abierto, no hay
    // que buscar al anfitrión. Lo que nadie puede es DES-silenciar a otro — esa
    // acción no existe acá, solo la persona reactiva su propio micrófono.
    //
    // Todo lo demás (expulsar, dejar como oyente, terminar, co-anfitriones)
    // sigue siendo del anfitrión.
    const ACCIONES_DE_CUALQUIER_PARTICIPANTE = new Set(["muteParticipant"]);

    const { data: canModerate, error: permErr } = await admin.rpc("can_moderate_livekit_room", {
      _user_id: userId, _room: room,
    });
    if (permErr) return err(req, permErr.message, 500, "fallo");

    if (!canModerate) {
      if (!ACCIONES_DE_CUALQUIER_PARTICIPANTE.has(action)) {
        return err(req, "No eres anfitrión de esta llamada", 403, "no_anfitrion");
      }
      // "Estar en la llamada" se comprueba contra LiveKit, no contra lo que diga
      // el cliente: solo silencia quien realmente está adentro en este momento.
      const enSala = await twirp(lkUrl, lkKey, lkSecret, room, "ListParticipants", { room });
      if (!enSala.ok) return err(req, `LiveKit ListParticipants ${enSala.status}`, 502, "livekit");
      const estoyAdentro = ((enSala.data?.participants ?? []) as LkParticipant[])
        .some((p) => userIdFromIdentity(p.identity) === userId);
      if (!estoyAdentro) return err(req, "Tienes que estar en la llamada para silenciar a alguien", 403, "fuera_de_la_llamada");
    }

    // Un co-anfitrión no puede tocar al anfitrión ORIGINAL (regla de Google).
    const protectTarget = async (targetIdentity: string): Promise<string | null> => {
      const targetUserId = userIdFromIdentity(targetIdentity);
      if (!targetUserId || targetUserId === userId) return null;
      const { data: targetIsOwner } = await admin.rpc("is_livekit_room_owner", {
        _user_id: targetUserId, _room: room,
      });
      if (!targetIsOwner) return null;
      const { data: callerIsOwner } = await admin.rpc("is_livekit_room_owner", {
        _user_id: userId, _room: room,
      });
      return callerIsOwner ? null : "No puedes moderar al anfitrión de la reunión";
    };

    const listParticipants = async (): Promise<LkParticipant[]> => {
      const res = await twirp(lkUrl, lkKey, lkSecret, room, "ListParticipants", { room });
      if (!res.ok) throw new Error(`LiveKit ListParticipants ${res.status}`);
      return (res.data?.participants ?? []) as LkParticipant[];
    };

    // Los track sids los resuelve el SERVIDOR: si los aceptáramos del cliente,
    // podría mandar el de cualquier otro.
    const muteAudioOf = async (participant: LkParticipant): Promise<number> => {
      const audio = (participant.tracks ?? []).filter(
        (t) => t.type === "AUDIO" || t.source === "MICROPHONE",
      );
      let muted = 0;
      for (const track of audio) {
        if (track.muted) continue;
        const res = await twirp(lkUrl, lkKey, lkSecret, room, "MutePublishedTrack", {
          room, identity: participant.identity, track_sid: track.sid, muted: true,
        });
        if (res.ok) muted++;
      }
      return muted;
    };

    // ═══ MUTE a una persona ═══
    if (action === "muteParticipant") {
      const identity = String(body.identity ?? "");
      if (!identity) return err(req, "identity required", 400, "solicitud_invalida");
      // A diferencia de expulsar, silenciar SÍ alcanza al anfitrión: en Google
      // cualquiera puede silenciar a cualquiera, y el afectado reactiva su
      // micrófono cuando quiera. Por eso acá no corre protectTarget.

      const participants = await listParticipants();
      const target = participants.find((p) => p.identity === identity);
      if (!target) return err(req, "Esa persona ya no está en la llamada", 404, "ya_no_esta");

      const muted = await muteAudioOf(target);

      // Y que la sala se entere de quién silenció a quién (pedido de Jhon,
      // 05/09): el silenciado ve "X te silenció" y los demás "X silenció a Y".
      if (muted > 0) {
        const targetUserId = userIdFromIdentity(target.identity);
        await enviarAvisoASala(room, {
          clase: "silenciado",
          objetivo: {
            identity: target.identity,
            uuid: targetUserId,
            nombre: targetUserId
              ? await nombreDeUsuario(admin, targetUserId, target.name || "Alguien")
              : (target.name || "Un invitado"),
          },
          por: { uuid: userId, nombre: await nombreDeUsuario(admin, userId) },
        });
      }
      return json(req, { ok: true, muted });
    }

    // ═══ MUTE a todos (menos quien lo pide y menos otros anfitriones) ═══
    if (action === "muteAll") {
      const participants = await listParticipants();
      let muted = 0;
      for (const p of participants) {
        const pUserId = userIdFromIdentity(p.identity);
        if (pUserId === userId) continue;
        if (pUserId) {
          const { data: isHost } = await admin.rpc("can_moderate_livekit_room", {
            _user_id: pUserId, _room: room,
          });
          if (isHost) continue; // no silenciamos a otro anfitrión
        }
        muted += await muteAudioOf(p);
      }
      if (muted > 0) {
        await enviarAvisoASala(room, {
          clase: "silenciados-todos",
          por: { uuid: userId, nombre: await nombreDeUsuario(admin, userId) },
        });
      }
      return json(req, { ok: true, muted });
    }

    // ═══ QUITAR / DEVOLVER LA PALABRA (el "solo ver" de Google) ═══
    if (action === "setCanPublish") {
      const identity = String(body.identity ?? "");
      const canPublish = body.canPublish === true;
      if (!identity) return err(req, "identity required", 400, "solicitud_invalida");
      const blocked = await protectTarget(identity);
      if (blocked) return err(req, blocked, 403, "anfitrion_protegido");

      const res = await twirp(lkUrl, lkKey, lkSecret, room, "UpdateParticipant", {
        room, identity,
        permission: { can_subscribe: true, can_publish: canPublish, can_publish_data: true },
      });
      if (!res.ok) return err(req, `LiveKit UpdateParticipant ${res.status}`, 502, "livekit");

      // Quitar la palabra no apaga lo que ya está publicando: hay que mutearlo.
      if (!canPublish) {
        const participants = await listParticipants();
        const target = participants.find((p) => p.identity === identity);
        if (target) await muteAudioOf(target);
      }
      return json(req, { ok: true, canPublish });
    }

    // ═══ EXPULSAR ═══
    if (action === "removeParticipant") {
      const identity = String(body.identity ?? "");
      if (!identity) return err(req, "identity required", 400, "solicitud_invalida");
      const blocked = await protectTarget(identity);
      if (blocked) return err(req, blocked, 403, "anfitrion_protegido");

      // SACADO NO VUELVE (02/12/2026, decisión de Alvaro): un invitado de
      // afuera que el anfitrión saca no puede volver a ESTA reunión. Se anota
      // ANTES de sacarlo (si ya se había ido, igual queda la puerta cerrada) y
      // meet-guest lo mira en cada entrada: mismo dispositivo o misma IP.
      if (identity.startsWith("guest_")) await cerrarLaPuertaAlInvitado(admin, room, identity, userId);

      const res = await twirp(lkUrl, lkKey, lkSecret, room, "RemoveParticipant", { room, identity });
      // Ya no estaba (404): para quien lo sacó, el resultado es el mismo.
      if (!res.ok && !(res.status === 404 && identity.startsWith("guest_"))) {
        return err(req, `LiveKit RemoveParticipant ${res.status}`, 502, "livekit");
      }
      return json(req, { ok: true });
    }

    // ═══ TERMINAR PARA TODOS ═══
    if (action === "endRoom") {
      // Solo el dueño original cierra la llamada de todos; un co-anfitrión no.
      const { data: callerIsOwner } = await admin.rpc("is_livekit_room_owner", {
        _user_id: userId, _room: room,
      });
      const { data: isMavenAdmin } = await admin.rpc("is_in_role_group", {
        _user_id: userId, _group: "admin",
      });
      // En Cowork el dueño de la sala no es una persona sino "los hosts": ahí
      // alcanza con poder moderar (ya validado arriba).
      const coworkHost = room.startsWith("cowork_");
      if (!callerIsOwner && !isMavenAdmin && !coworkHost) {
        return err(req, "Solo el anfitrión puede terminar la llamada para todos", 403, "solo_anfitrion");
      }

      const res = await twirp(lkUrl, lkKey, lkSecret, room, "DeleteRoom", { room });
      // Una sala de LiveKit no existe hasta que alguien entra: si la reunión está
      // vacía, DeleteRoom devuelve 404 y "terminar" tiene que funcionar igual.
      // Cualquier otro error sí es un problema.
      if (!res.ok && res.status !== 404) {
        return err(req, `LiveKit DeleteRoom ${res.status}`, 502, "livekit");
      }

      // Una reunión de Meet además se marca terminada: su código deja de servir.
      if (room.startsWith("meet_")) {
        await admin.from("meet_rooms")
          .update({ status: "ended", ended_at: new Date().toISOString() })
          .eq("livekit_room_name", room).eq("status", "active");
      }
      return json(req, { ok: true, livekitRoomExisted: res.ok });
    }

    // ═══ CO-ANFITRIONES (solo Meet, solo el creador) ═══
    if (action === "setCohost") {
      if (!room.startsWith("meet_")) return err(req, "Los co-anfitriones son de las reuniones de Meet", 400, "cohost_invalido");
      const identity = String(body.identity ?? "");
      const targetUserId = userIdFromIdentity(identity);
      if (!targetUserId) return err(req, "Un invitado sin cuenta no puede ser co-anfitrión", 400, "cohost_invalido");

      const { data: callerIsOwner } = await admin.rpc("is_livekit_room_owner", {
        _user_id: userId, _room: room,
      });
      const { data: isMavenAdmin } = await admin.rpc("is_in_role_group", {
        _user_id: userId, _group: "admin",
      });
      if (!callerIsOwner && !isMavenAdmin) {
        return err(req, "Solo el anfitrión puede dar controles de anfitrión", 403, "solo_anfitrion");
      }

      const { data: meetRoom } = await admin.from("meet_rooms")
        .select("id, created_by").eq("livekit_room_name", room).maybeSingle();
      if (!meetRoom) return err(req, "Reunión no encontrada", 404, "sala_no_encontrada");
      if (meetRoom.created_by === targetUserId) return err(req, "Ya es el anfitrión", 400, "cohost_invalido");
      // Co-anfitrión solo alguien de la agencia de la reunión (la base también
      // lo exige: meet_misma_agencia). Un invitado de afuera no tiene cuenta.
      if (body.isCohost === true && await agenciaDePersona(admin, targetUserId) !== sala.agencia) {
        return err(req, "Esa persona no es de tu agencia", 400, "cohost_invalido");
      }

      if (body.isCohost === true) {
        const { error: insErr } = await admin.from("meet_room_cohosts")
          .upsert({ meet_room_id: meetRoom.id, user_id: targetUserId, granted_by: userId },
                  { onConflict: "meet_room_id,user_id" });
        if (insErr) return err(req, insErr.message, 500);
      } else {
        const { error: delErr } = await admin.from("meet_room_cohosts")
          .delete().eq("meet_room_id", meetRoom.id).eq("user_id", targetUserId);
        if (delErr) return err(req, delErr.message, 500);
      }
      return json(req, { ok: true, isCohost: body.isCohost === true });
    }

    return err(req, "Unknown action: " + action, 400, "solicitud_invalida");
  } catch (e) {
    console.error("livekit-moderate error:", e);
    return err(req, "Internal server error", 500, "fallo");
  }
});
