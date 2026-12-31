import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { agruparResumen, armarResumen } from "./resumen.ts";
import {
  agruparPorLink, llaveDeModelo, nivelesPorAvisar, ordenarPorLoQueFalta, REARME_PCT, resumenDelDisco, type RaizDelNas,
  TAMANO_PARTE, tamanoLegible, textoDelAviso, tocaMuestra, tocaPedirJuntar,
} from "../_shared/aporte-y-espacio.ts";

// drive-aporte-nas — mueve los aportes del link público (bucket drive-aportes de
// Supabase) al NAS y crea la ficha DENTRO de la carpeta del Drive (Alvaro, 05/11).
// Reintento cada 2 min si quedan aportes. Da fe de que el aporte termina en el Drive, no se queda en
// Supabase.
//
//   · Si el NAS está arriba: por cada aporte pendiente (en_nas=false, el más
//     viejo primero) crea la ficha drive_items (estado "subiendo") y sube los
//     bytes al NAS con permiso firmado. ≤32 MB va de un PUT; más grande va en
//     partes de 32 MB (el NAS las guarda bajo .partes/<up> y las junta al
//     completar), así un video grande AVANZA unas partes por ronda y termina en
//     varias rondas sin reventar la memoria ni el tiempo del edge. Al terminar:
//     ficha "listo", aporte en_nas=true y se borra el objeto de Supabase.
//   · Si el NAS está caído: NO toca nada (se reintenta solo la próxima ronda) y,
//     si hay aportes esperando, avisa — deja la fila drive_nas_salud (pop-up y
//     aviso en el header para admins/dueño) y manda un correo a Alvaro (throttle
//     1 h). Al volver el NAS, limpia el aviso.
//
// Firma incrustada (igual a argos-al-nas / _shared/drive-firma.ts). Solo cron
// (X-Cron-Token). Variables: DRIVE_NAS_URL, DRIVE_SECRETO, RESEND_API_KEY.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_TOKEN = Deno.env.get("CRON_INTERNAL_TOKEN") ?? "";
const NAS = (Deno.env.get("DRIVE_NAS_URL") ?? "").replace(/\/+$/, "");
const SECRETO = Deno.env.get("DRIVE_SECRETO") ?? "";
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const AVISO_A = Deno.env.get("DRIVE_NAS_AVISO_EMAIL") ?? "rusin24@gmail.com";
// Mismo remitente que el resto de los correos (NOTIFICATION_FROM_EMAIL), para que
// cambiar de cuenta de Resend sea cambiar una sola variable.
const REMITENTE = Deno.env.get("NOTIFICATION_FROM_EMAIL") || "noreply@mail.maven-ai.me";
const AVISO_FROM = Deno.env.get("DRIVE_NAS_AVISO_FROM") ?? (REMITENTE.includes("<") ? REMITENTE : `Maven <${REMITENTE}>`);
const APP_URL = (Deno.env.get("APP_URL") ?? "https://app.maven-ai.me").replace(/\/+$/, "");

const BUCKET = "drive-aportes";
// TAMANO_PARTE (32 MB) viene de _shared: el NAS rechaza > 95 MB por pedido.
const PARTES_POR_RONDA = Number(Deno.env.get("APORTE_NAS_PARTES") ?? 16); // ~512 MB/ronda
const APORTES_POR_RONDA = Number(Deno.env.get("APORTE_NAS_LOTE") ?? 25);
const AVISO_CADA_MIN = Number(Deno.env.get("APORTE_NAS_AVISO_MIN") ?? 60);
const VENCE = 12 * 3600;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
function igualesConstante(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const enc = new TextEncoder();
function b64u(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function deB64u(s: string): Uint8Array {
  const n = s.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(n + "=".repeat((4 - (n.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function clave(uso: KeyUsage[]) {
  return await crypto.subtle.importKey("raw", enc.encode(SECRETO), { name: "HMAC", hash: "SHA-256" }, false, uso);
}
async function firmar(datos: Record<string, unknown>): Promise<string> {
  const cuerpo = b64u(enc.encode(JSON.stringify(datos)));
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", await clave(["sign"]), enc.encode(cuerpo)));
  return `${cuerpo}.${b64u(firma)}`;
}
async function verificar(permiso: string): Promise<Record<string, unknown> | null> {
  const partes = permiso.split(".");
  if (partes.length !== 2 || !partes[0] || !partes[1]) return null;
  let firma: Uint8Array;
  try { firma = deB64u(partes[1]); } catch { return null; }
  const ok = await crypto.subtle.verify("HMAC", await clave(["verify"]), firma as unknown as BufferSource, enc.encode(partes[0]));
  if (!ok) return null;
  try { return JSON.parse(new TextDecoder().decode(deB64u(partes[0]))) as Record<string, unknown>; } catch { return null; }
}
const ahoraMas = (segundos: number) => Math.floor(Date.now() / 1000) + segundos;
async function permisoNas(datos: Record<string, unknown>): Promise<string> {
  return `${NAS}/o?t=${await firmar({ ...datos, e: ahoraMas(VENCE) })}`;
}

const MIMES: Record<string, string> = {
  mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", webm: "video/webm", mkv: "video/x-matroska",
  avi: "video/x-msvideo", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
  webp: "image/webp", heic: "image/heic", heif: "image/heif", mp3: "audio/mpeg", wav: "audio/wav",
  m4a: "audio/mp4", aac: "audio/aac", pdf: "application/pdf", zip: "application/zip",
};
function mimeDe(nombre: string): string {
  const ext = (nombre.split(".").pop() ?? "").toLowerCase();
  return MIMES[ext] ?? "application/octet-stream";
}

/** Baja un rango de bytes del objeto de Supabase (por URL firmada). */
async function bajarRango(url: string, start: number, endIncl: number): Promise<Uint8Array<ArrayBuffer>> {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${endIncl}` }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`rango ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length !== endIncl - start + 1) throw new Error("rango incompleto");
  return bytes;
}
/** PUT/POST al NAS y valida el recibo firmado (prueba que el archivo llegó). */
async function conRecibo(
  url: string, metodo: "PUT" | "POST", body: BodyInit | null, k: string,
): Promise<Record<string, unknown> | "existe" | null> {
  const r = await fetch(url, { method: metodo, body, signal: AbortSignal.timeout(90_000) });
  if (r.status === 409) return "existe";
  if (!r.ok) return null;
  const cuerpo = await r.json().catch(() => ({})) as { recibo?: string };
  const rec = cuerpo.recibo ? await verificar(cuerpo.recibo) : null;
  return rec && rec.op === "recibo" && rec.k === k ? rec : null;
}

/** ¿El archivo ya está entero en el NAS? (HEAD con permiso de bajar: no lee el
 *  archivo). El NAS lo pone en su lugar recién al terminar de juntarlo, así que
 *  si existe con el tamaño justo, está completo. Ante la duda, false. */
async function yaEstaEnNas(k: string, size: number): Promise<boolean> {
  try {
    const r = await fetch(await permisoNas({ op: "get", k }), { method: "HEAD", signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel().catch(() => {});
    if (r.status !== 200) return false;
    const largo = r.headers.get("content-length");
    return largo !== null && Number(largo) === size;
  } catch {
    return false;
  }
}

interface Aporte {
  id: string; token: string; item_id: string | null; tenant_id: string;
  nombre_archivo: string; storage_path: string; size: number | null; quien: string | null;
  nas_up: string | null; nas_parte: number | null; nas_item_id: string | null;
  nas_juntando_at: string | null;
}

/** Un archivo que ACABA de aterrizar en el Drive (para el correo y la campana por tanda). */
interface Noti { id: string; token: string; carpeta: string | null; quien: string | null; nombre: string; size: number }

// deno-lint-ignore no-explicit-any
type Admin = any;

async function finalizar(admin: Admin, a: Aporte, itemId: string, size: number, rec: Record<string, unknown> | "existe", notis: Noti[]) {
  const tam = rec === "existe" ? size : Number(rec.size);
  if (tam !== size || (rec === "existe" && !await yaEstaEnNas(`${a.tenant_id}/${itemId}`, size))) {
    throw new Error("NAS sin confirmación de tamaño");
  }
  const sha = rec !== "existe" ? String(rec.sha256 ?? "") || null : null;
  const ficha = await admin.from("drive_items").update({ estado: "listo", size: tam, sha256: sha })
    .eq("tenant_id", a.tenant_id).eq("id", itemId).select("id").single();
  if (ficha.error || !ficha.data) throw new Error("ficha pendiente");
  const entrega = await admin.from("drive_aportes").update({ en_nas: true, estado: "en_nas", drive_item_id: itemId })
    .eq("id", a.id).eq("nas_item_id", itemId).eq("en_nas", false).select("id").maybeSingle();
  if (entrega.error) throw new Error("entrega pendiente");
  if (!entrega.data) return; // Otra ronda ya registró la misma entrega.
  await admin.storage.from(BUCKET).remove([a.storage_path]).then(() => {}, () => {});
  notis.push({ id: a.id, token: a.token, carpeta: a.item_id, quien: a.quien, nombre: a.nombre_archivo, size: tam });
}

/** Procesa un aporte. Devuelve cuántas "partes" de presupuesto consumió. */
async function procesar(admin: Admin, a: Aporte, errores: string[], notis: Noti[], maxPartes: number): Promise<number> {
  const size = Number(a.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) { errores.push(`${a.id}: size`); return 1; }

  let itemId = a.nas_item_id;
  const storageKey = () => `${a.tenant_id}/${itemId}`;
  let up = a.nas_up;

  // 1) Ficha en el Drive (una vez).
  if (!itemId || !up) {
    const { data: link } = await admin.from("drive_upload_links").select("created_by").eq("token", a.token).maybeSingle();
    itemId = crypto.randomUUID();
    up = crypto.randomUUID();
    const { error } = await admin.from("drive_items").insert({
      id: itemId, tenant_id: a.tenant_id, owner_id: link?.created_by ?? null, parent_id: a.item_id,
      tipo: "archivo", nombre: a.nombre_archivo, mime: mimeDe(a.nombre_archivo), size, storage_key: storageKey(), estado: "subiendo",
    });
    if (error) { errores.push(`${a.id}: ficha ${error.message}`); return 1; }
    await admin.from("drive_aportes").update({ nas_item_id: itemId, nas_up: up, nas_parte: 0 }).eq("id", a.id);
    a.nas_parte = 0;
  }

  // 2) URL firmada de Supabase para leer por rangos.
  const { data: su } = await admin.storage.from(BUCKET).createSignedUrl(a.storage_path, 3600);
  if (!su?.signedUrl) { errores.push(`${a.id}: sin-url`); return 1; }
  const fuente = su.signedUrl as string;

  try {
    // 3a) Chico: un solo PUT.
    if (size <= TAMANO_PARTE) {
      const bytes = await bajarRango(fuente, 0, size - 1);
      const rec = await conRecibo(await permisoNas({ op: "put", k: storageKey(), max: size }), "PUT", bytes, storageKey());
      if (!rec) { errores.push(`${a.id}: put`); return 1; }
      await finalizar(admin, a, itemId, size, rec, notis);
      return 1;
    }

    // 3b) Grande: partes de 32 MB, resumible, hasta maxPartes en esta ronda.
    const total = Math.ceil(size / TAMANO_PARTE);
    let i = Math.max(0, a.nas_parte ?? 0);
    let consumidas = 0;
    for (; i < total && consumidas < maxPartes; i++, consumidas++) {
      const start = i * TAMANO_PARTE;
      const end = Math.min(start + TAMANO_PARTE, size) - 1;
      const bytes = await bajarRango(fuente, start, end);
      const r = await fetch(await permisoNas({ op: "parte", k: storageKey(), up, i, max: TAMANO_PARTE, total: size }), {
        method: "PUT", body: bytes, signal: AbortSignal.timeout(90_000),
      });
      if (!r.ok && r.status !== 409) { errores.push(`${a.id}: parte ${i} ${r.status}`); return consumidas || 1; }
      await admin.from("drive_aportes").update({ nas_parte: i + 1 }).eq("id", a.id);
    }
    if (i >= total) {
      // Juntar un video de varios GB tarda más de lo que se espera la
      // respuesta (antes quedaba «subiendo» para siempre aunque el NAS lo
      // terminaba). Primero: ¿ya quedó armado por un pedido anterior?
      if (await yaEstaEnNas(storageKey(), size)) {
        await finalizar(admin, a, itemId, size, "existe", notis);
        return consumidas || 1;
      }
      // Si ya se pidió y el NAS sigue juntando, no se le pide otra vez.
      if (!tocaPedirJuntar(a.nas_juntando_at, size, Date.now())) return consumidas || 1;
      await admin.from("drive_aportes").update({ nas_juntando_at: new Date().toISOString() }).eq("id", a.id);
      const rec = await conRecibo(await permisoNas({ op: "completar", k: storageKey(), up, n: total, max: size }), "POST", null, storageKey())
        .catch(() => null);
      if (rec) await finalizar(admin, a, itemId, size, rec, notis);
      else if (await yaEstaEnNas(storageKey(), size)) await finalizar(admin, a, itemId, size, "existe", notis);
      else errores.push(`${a.id}: juntando en el NAS (se mira la próxima ronda)`);
    }
    return consumidas || 1;
  } catch (e) {
    errores.push(`${a.id}: ${(e as Error).message}`);
    return 1;
  }
}

async function enviarAviso(pendientes: number, desdeISO: string): Promise<boolean> {
  if (!RESEND) return false;
  const desde = new Date(desdeISO).toLocaleString("es-CO", { timeZone: "America/Bogota" });
  const html =
    `<div style="font-family:system-ui,Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">
      <h2 style="margin:0 0 8px">⚠️ El NAS del Drive está caído</h2>
      <p>Hay <b>${pendientes}</b> aporte(s) subido(s) por link esperando pasar al NAS.</p>
      <p>Están <b>a salvo</b> en Supabase. Maven reintenta solo cada 5 minutos y los moverá al Drive en cuanto el NAS vuelva.</p>
      <p style="color:#666">Caído desde: ${desde} (hora Colombia).</p>
      <p style="color:#666">Este aviso se repite a lo sumo cada ${AVISO_CADA_MIN} min mientras el NAS siga caído.</p>
    </div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: AVISO_FROM, to: AVISO_A, subject: `⚠️ NAS caído — ${pendientes} aporte(s) esperando`, html, tags: [{ name: "type", value: "drive-nas-caido" }] }),
    });
    return r.ok;
  } catch { return false; }
}

// Umbral anti-flapping (Alvaro, 06/11): el NAS tiene hipos de segundos y el
// aviso se encendía/apagaba. Ahora solo se declara caído cuando acumula
// >= FALLOS_MINIMOS corridas seguidas Y hay > PENDIENTES_MINIMOS esperando.
// Si el NAS responde, el contador vuelve a 0.
const FALLOS_MINIMOS = 3;
const PENDIENTES_MINIMOS = 5;
// 27/11/2026 (Alvaro: «falsa alarma y alarma a la gente»): a las 22:21 el NAS
// tardó unos segundos y 6 corridas SEGUIDAS (en el mismo minuto) contaron como
// 3 fallos: el aviso se prendió en segundos y al minuto ya estaba bien. Ahora,
// además de los fallos, el NAS tiene que llevar CAÍDO al menos 10 minutos desde
// el primer fallo. `desde` guarda ese primer fallo (el aviso solo lo muestra
// cuando `caido` es true).
const CAIDO_MINIMO_MS = 10 * 60_000;

async function registrarSalud(admin: Admin, arriba: boolean, pendientes: number): Promise<void> {
  const ahora = new Date().toISOString();
  const { data: prev } = await admin.from("drive_nas_salud")
    .select("desde, ultimo_aviso, fallos_consecutivos, caido").eq("id", 1).maybeSingle();

  if (arriba) {
    // Cualquier respuesta buena resetea el contador y limpia el aviso.
    await admin.from("drive_nas_salud").upsert({
      id: 1, caido: false, desde: null, pendientes,
      fallos_consecutivos: 0, actualizado: ahora,
    }).then(() => {}, () => {});
    return;
  }

  const fallosPrev = Number((prev?.fallos_consecutivos as number | null) ?? 0);
  const fallos = fallosPrev + 1;
  // Primer fallo de esta racha (si el anterior estaba bien, empieza ahora).
  const desde = (fallosPrev > 0 ? (prev?.desde as string | null) : null) ?? ahora;
  const lleva = Date.now() - new Date(desde).getTime();
  const marcarCaido = fallos >= FALLOS_MINIMOS && lleva >= CAIDO_MINIMO_MS && pendientes > PENDIENTES_MINIMOS;

  if (!marcarCaido) {
    // Falló esta vez pero todavía no cumple el umbral: ni header ni correo.
    // Guardamos el contador, el primer fallo y caido=false (lo que el frontend respeta).
    await admin.from("drive_nas_salud").upsert({
      id: 1, caido: false, desde, pendientes,
      fallos_consecutivos: fallos, actualizado: ahora,
    }).then(() => {}, () => {});
    return;
  }

  // Umbral alcanzado: se declara caído y, con freno horario, se manda el correo.
  let ultimoAviso = (prev?.ultimo_aviso as string | null) ?? null;
  const vencido = !ultimoAviso || (Date.now() - new Date(ultimoAviso).getTime()) > AVISO_CADA_MIN * 60_000;
  if (vencido && await enviarAviso(pendientes, desde)) ultimoAviso = ahora;
  await admin.from("drive_nas_salud").upsert({
    id: 1, caido: true, desde, pendientes, ultimo_aviso: ultimoAviso,
    fallos_consecutivos: fallos, actualizado: ahora,
  }).then(() => {}, () => {});
}

function escapar(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}

/** Reclama el aviso (false→true) para no mandarlo dos veces si corren dos
 *  migraciones a la vez: solo seguimos con los que ESTA corrida ganó. El
 *  correo y la campana usan esta misma tanda. */
async function reclamarAvisos(admin: Admin, notis: Noti[]): Promise<Noti[]> {
  if (!notis.length) return [];
  const { data: ganados } = await admin.from("drive_aportes")
    .update({ avisado: true }).in("id", notis.map((n) => n.id)).eq("avisado", false).select("id");
  const ganadosSet = new Set(((ganados ?? []) as Array<{ id: string }>).map((r) => r.id));
  return notis.filter((n) => ganadosSet.has(n.id));
}

/** Los links de PRUEBA (drive_upload_links.prueba) no le avisan a nadie: ni
 *  correo al Drive completo ni campana (Alvaro, 16/11/2026: probar una subida
 *  de 30 GB sin mandarle correos a 14 personas). El aporte igual aterriza. */
async function sinLosDePrueba(admin: Admin, notis: Noti[]): Promise<Noti[]> {
  if (!notis.length) return notis;
  const tokens = [...new Set(notis.map((n) => n.token))];
  const { data, error } = await admin.from("drive_upload_links").select("token").in("token", tokens).eq("prueba", true);
  // Si no se pudo mirar, se avisa como siempre (mejor un correo de más que
  // tragarse el aviso de contenido real).
  if (error) throw new Error(error.message);
  const deprueba = new Set(((data ?? []) as Array<{ token: string }>).map((r) => r.token));
  return notis.filter((n) => !deprueba.has(n.token));
}

/** CAMPANA (Alvaro, 10/11): cuando el contenido de una modelo ATERRIZA en el
 *  Drive, UN aviso por link y por tanda a:
 *    · quien mandó el link → con el enlace directo a la carpeta;
 *    · los chatters del grupo de esa modelo → solo informativo (no tienen
 *      acceso a la carpeta; decisión de Alvaro), con a quién pedírselo.
 *  La modelo se reconoce porque la carpeta del link lleva su usuario
 *  (MIMIMOUSE ↔ grupo «Mimimouse»); si no casa con ningún grupo, el aviso va
 *  solo a quien mandó el link. Inserta en notifications → dispara su push. */
async function avisarCampana(admin: Admin, notis: Noti[]): Promise<number> {
  if (!notis.length) return 0;
  const tandas = agruparPorLink(notis);

  // Grupos de chatters vigentes con su modelo (≈70 filas: se traen una vez).
  const ahoraISO = new Date().toISOString();
  const { data: gc } = await admin.from("chatter_group_creators")
    .select("group_id, creator_handle, valid_to").or(`valid_to.is.null,valid_to.gt.${ahoraISO}`);
  const gruposDe = new Map<string, Set<string>>();
  for (const g of (gc ?? []) as Array<{ group_id: string; creator_handle: string | null }>) {
    const k = llaveDeModelo(g.creator_handle);
    if (!k) continue;
    gruposDe.set(k, (gruposDe.get(k) ?? new Set()).add(g.group_id));
  }

  let avisos = 0;
  for (const t of tandas) {
    const { data: link } = await admin.from("drive_upload_links").select("created_by, item_id").eq("token", t.token).maybeSingle();
    const carpetaId = (link?.item_id as string | null) ?? t.carpeta;
    const { data: c } = carpetaId
      ? await admin.from("drive_items").select("nombre").eq("id", carpetaId).maybeSingle()
      : { data: null };
    const carpetaNombre = (c?.nombre as string | undefined) ?? "una carpeta";
    const duenoId = (link?.created_by as string | null) ?? null;
    let duenoNombre: string | null = null;
    if (duenoId) {
      const { data: p } = await admin.from("profiles").select("full_name").eq("id", duenoId).maybeSingle();
      duenoNombre = (p?.full_name as string | null) ?? null;
    }

    // Chatters del grupo de la modelo (vigentes, con cuenta en Maven).
    const chatters = new Set<string>();
    const grupos = [...(gruposDe.get(llaveDeModelo(carpetaNombre)) ?? [])];
    if (grupos.length) {
      const { data: miembros } = await admin.from("chatter_group_members")
        .select("identity_id, valid_to").in("group_id", grupos).or(`valid_to.is.null,valid_to.gt.${ahoraISO}`);
      const ids = [...new Set(((miembros ?? []) as Array<{ identity_id: string }>).map((m) => m.identity_id))];
      if (ids.length) {
        const { data: ident } = await admin.from("chatter_identity")
          .select("maven_user_id").in("id", ids).eq("active", true).not("maven_user_id", "is", null);
        for (const i of (ident ?? []) as Array<{ maven_user_id: string }>) {
          if (i.maven_user_id !== duenoId) chatters.add(i.maven_user_id);
        }
      }
    }

    const filas: Record<string, unknown>[] = [];
    const comun = {
      type: "drive_aporte", reference_id: carpetaId, reference_type: "drive_carpeta",
      module_origin: "Oficina", priority: "medium", status: "new", visibility_scope: "personal",
    };
    if (duenoId) {
      filas.push({ ...comun, ...textoDelAviso(t, carpetaNombre, duenoNombre, false), user_id: duenoId,
        deep_link_url: carpetaId ? `/oficina/drive?carpeta=${carpetaId}` : "/oficina/drive" });
    }
    for (const uid of chatters) {
      filas.push({ ...comun, ...textoDelAviso(t, carpetaNombre, duenoNombre, true), user_id: uid, deep_link_url: null });
    }
    if (!filas.length) continue;
    const { error } = await admin.from("notifications").insert(filas);
    if (!error) avisos += filas.length;
  }
  return avisos;
}

/** EL CORREO ES UN RESUMEN AL DÍA (Alvaro, 08/12/2026): antes salía uno por
 *  cada subida y llenaba la bandeja. Lo dispara su propio cron con
 *  `{ "resumen": true }`. Toma lo que aterrizó y todavía no salió en un resumen
 *  (correo_resumen_at null), lo reclama con una marca de hora (dos corridas a
 *  la vez no mandan dos correos) y manda UNO a todos los del Drive completo.
 *  Si el envío falla, suelta la marca: sale en el resumen siguiente. */
async function enviarResumenDelDia(admin: Admin): Promise<{ archivos: number; carpetas: number; enviado: boolean }> {
  const marca = new Date().toISOString();
  const { data: reclamados, error } = await admin.from("drive_aportes")
    .update({ correo_resumen_at: marca })
    .eq("en_nas", true).eq("avisado", true).is("correo_resumen_at", null)
    .select("token, item_id, quien");
  if (error) throw new Error(error.message);
  let filas = (reclamados ?? []) as Array<{ token: string; item_id: string | null; quien: string | null }>;
  if (!filas.length) return { archivos: 0, carpetas: 0, enviado: false };

  // Los links de prueba no le avisan a nadie (igual que la campana).
  const tokens = [...new Set(filas.map((f) => f.token))];
  const deprueba = new Set<string>();
  for (let i = 0; i < tokens.length; i += 100) {
    const { data } = await admin.from("drive_upload_links").select("token").in("token", tokens.slice(i, i + 100)).eq("prueba", true);
    for (const r of (data ?? []) as Array<{ token: string }>) deprueba.add(r.token);
  }
  filas = filas.filter((f) => !deprueba.has(f.token));
  if (!filas.length) return { archivos: 0, carpetas: 0, enviado: false };

  const idsCarpeta = [...new Set(filas.map((f) => f.item_id).filter(Boolean))] as string[];
  const nombres = new Map<string, string>();
  for (let i = 0; i < idsCarpeta.length; i += 100) {
    const { data } = await admin.from("drive_items").select("id, nombre").in("id", idsCarpeta.slice(i, i + 100));
    for (const c of (data ?? []) as Array<{ id: string; nombre: string }>) nombres.set(c.id, c.nombre);
  }
  const carpetas = agruparResumen(filas.map((f) => ({ carpeta: f.item_id, quien: f.quien })), nombres);

  const soltar = () => admin.from("drive_aportes").update({ correo_resumen_at: null }).eq("correo_resumen_at", marca).then(() => {}, () => {});
  const { data: dest } = await admin.rpc("drive_acceso_total_ids");
  const ids = ((dest ?? []) as Array<string | { drive_acceso_total_ids?: string }>)
    .map((x) => (typeof x === "string" ? x : x.drive_acceso_total_ids)).filter(Boolean) as string[];
  if (!ids.length) return { archivos: filas.length, carpetas: carpetas.length, enviado: false };

  const { subject, html } = armarResumen(carpetas, APP_URL);
  const { error: errEnvio } = await admin.functions.invoke("send-notification-email", {
    headers: { Authorization: `Bearer ${SERVICE_KEY}` },
    body: { to: [], subject, html, tag: "drive-resumen", also_include_user_ids: ids },
  });
  if (errEnvio) { await soltar(); throw new Error(errEnvio.message); }
  return { archivos: filas.length, carpetas: carpetas.length, enviado: true };
}

/** ESPACIO DEL NAS (Alvaro, 10/11): una muestra por hora en nas_espacio (el
 *  medidor del Centro de operaciones calcula el ritmo con ellas) y el aviso al
 *  80 % y al 90 % — UNA vez por nivel, a dueños y admins por campana, y a los
 *  dueños por correo. Si el uso baja del 75 %, el aviso se rearma. */
async function registrarEspacio(admin: Admin, raices: RaizDelNas[] | undefined): Promise<string | null> {
  const disco = resumenDelDisco(raices);
  if (!disco) return null;
  const { data: ult } = await admin.from("nas_espacio").select("medido_at").order("medido_at", { ascending: false }).limit(1).maybeSingle();
  if (!tocaMuestra(ult?.medido_at as string | undefined, Date.now())) return null;

  const { error } = await admin.from("nas_espacio").insert({ total_bytes: disco.total, libre_bytes: disco.libre, discos: disco.discos });
  if (error) return `espacio: ${error.message}`;

  const { data: hechas } = await admin.from("nas_espacio_alertas").select("nivel");
  const avisados = ((hechas ?? []) as Array<{ nivel: number }>).map((h) => Number(h.nivel));
  if (disco.pct < REARME_PCT) {
    if (avisados.length) await admin.from("nas_espacio_alertas").delete().in("nivel", avisados);
    return null;
  }
  for (const nivel of nivelesPorAvisar(disco.pct, avisados)) {
    // La fila es el candado: si otra corrida ya la puso, no se avisa dos veces.
    const { data: gane } = await admin.from("nas_espacio_alertas")
      .upsert({ nivel, pct: Number(disco.pct.toFixed(2)) }, { onConflict: "nivel", ignoreDuplicates: true }).select("nivel");
    if (!gane?.length) continue;

    // Solo al dueño (Alvaro, 10/11: «Salud y NAS solo tú»); los admins ya no.
    const { data: duenos } = await admin.from("tenant_owners").select("user_id");
    const candidatos = [...new Set((duenos ?? []).map((r: { user_id: string }) => r.user_id))];
    const { data: vivos } = candidatos.length
      ? await admin.from("profiles").select("id").in("id", candidatos).is("deleted_at", null)
      : { data: [] };
    const ids = ((vivos ?? []) as Array<{ id: string }>).map((p) => p.id);
    const util = Math.max(0, disco.total * 0.95 - (disco.total - disco.libre));
    const title = `El NAS ya va al ${Math.floor(disco.pct)} %`;
    const message = `Usado ${tamanoLegible(disco.total - disco.libre)} de ${tamanoLegible(disco.total)}. ` +
      `Quedan ${tamanoLegible(util)} útiles antes de llenarse. Hay que planear más disco o liberar espacio.`;
    if (ids.length) {
      await admin.from("notifications").insert(ids.map((uid) => ({
        user_id: uid, type: "nas_espacio", title, message, reference_type: "nas_espacio",
        module_origin: "Oficina", priority: nivel >= 90 ? "high" : "medium", status: "new",
        visibility_scope: "personal", deep_link_url: "/dashboard",
      })));
    }
    const duenosIds = ((duenos ?? []) as Array<{ user_id: string }>).map((d) => d.user_id);
    if (duenosIds.length) {
      await admin.functions.invoke("send-notification-email", {
        headers: { Authorization: `Bearer ${SERVICE_KEY}` },
        body: {
          to: [], subject: `💾 ${title}`, tag: "nas-espacio", also_include_user_ids: duenosIds,
          html: `<div style="font-family:system-ui,Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">` +
            `<h2 style="margin:0 0 8px">💾 ${escapar(title)}</h2><p>${escapar(message)}</p>` +
            `<p><a href="${APP_URL}/dashboard" style="display:inline-block;background:#7c5cff;color:#fff;text-decoration:none;padding:9px 16px;border-radius:10px;font-weight:600">Ver el medidor</a></p></div>`,
        },
      }).then(() => {}, () => {});
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405);

  const tokenCron = req.headers.get("X-Cron-Token") ?? "";
  // El trabajador mantiene la verificación JWT. Cuando falta el cron antiguo
  // solo el servicio del propio proyecto puede solicitar una ronda.
  const interno = !CRON_TOKEN && !!SERVICE_KEY &&
    igualesConstante(req.headers.get("Authorization") ?? "", `Bearer ${SERVICE_KEY}`);
  if (!interno && !igualesConstante(tokenCron, CRON_TOKEN)) return json({ ok: false, error: "no-auth" }, 401);
  if (!NAS || SECRETO.length < 32) return json({ ok: false, error: "sin-config" }, 503);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  // El resumen del día: lo pide su propio cron y no toca el paso de aportes.
  const cuerpo = await req.json().catch(() => ({})) as { resumen?: boolean };
  if (cuerpo?.resumen === true) {
    try {
      return json({ ok: true, resumen: await enviarResumenDelDia(admin) });
    } catch (e) {
      return json({ ok: false, error: `resumen: ${(e as Error).message}` }, 500);
    }
  }

  const { count: pendientes, error: falloCola } = await admin.from("drive_aportes")
    .select("id", { count: "exact", head: true }).eq("en_nas", false);
  if (falloCola || pendientes === null) return json({ ok: false, error: "cola" }, 503);
  const pend = pendientes;

  const salud = await fetch(`${NAS}/salud`, { signal: AbortSignal.timeout(8000) })
    .then((r) => r.json()).catch(() => null) as { raices?: RaizDelNas[] } | null;
  const arriba = !!salud?.raices?.some((r) => r.ok);

  if (!arriba) {
    // No procesamos aportes cuando el NAS no responde (fallarían los uploads),
    // pero el aviso visible solo se enciende cuando pase el umbral de registrarSalud.
    await registrarSalud(admin, false, pend);
    return json({ ok: true, skip: "nas-caido", pendientes: pend });
  }
  await registrarSalud(admin, true, pend);

  // El medidor nunca frena el paso de los aportes: si falla, se anota y sigue.
  const errores: string[] = [];
  try {
    const e = await registrarEspacio(admin, salud?.raices);
    if (e) errores.push(e);
  } catch (e) { errores.push(`espacio: ${(e as Error).message}`); }

  const { data: filas, error: falloFilas } = await admin.from("drive_aportes")
    .select("id, token, item_id, tenant_id, nombre_archivo, storage_path, size, quien, nas_up, nas_parte, nas_item_id, nas_juntando_at")
    .eq("en_nas", false)
    .order("created_at", { ascending: true })
    .limit(APORTES_POR_RONDA);
  if (falloFilas) return json({ ok: false, error: "lectura" }, 503);
  // Lo que está por terminar va primero (una foto no espera detrás de un
  // video de 50 GB); el video grande se lleva lo que queda de la ronda.
  const aportes = ordenarPorLoQueFalta((filas ?? []) as Aporte[]);

  const notis: Noti[] = [];
  let presupuesto = PARTES_POR_RONDA;
  let tocados = 0;
  for (const a of aportes) {
    if (presupuesto <= 0) break;
    presupuesto -= await procesar(admin, a, errores, notis, presupuesto);
    tocados++;
  }

  // Avisos de lo que aterrizó: se reclama la tanda una vez y de ahí sale la
  // campana (quien mandó el link + chatters de la modelo). El correo ya no sale
  // acá: va en el resumen del día (enviarResumenDelDia).
  let campana = 0;
  let ganados: Noti[] = [];
  try { ganados = await reclamarAvisos(admin, notis); } catch (e) { errores.push(`reclamar: ${(e as Error).message}`); }
  try { ganados = await sinLosDePrueba(admin, ganados); } catch (e) { errores.push(`prueba: ${(e as Error).message}`); }
  try { campana = await avisarCampana(admin, ganados); } catch (e) { errores.push(`campana: ${(e as Error).message}`); }

  return json({ ok: true, pendientes: pend, tocados, campana, errores: errores.slice(0, 5) });
});
