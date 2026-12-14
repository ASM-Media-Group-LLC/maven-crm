// ── Link de invitado (Meet y llamadas del Messenger) ────────────────────────
//
// Alvaro (17/11): «Meet igual que Google Meet, con gente de afuera». El
// invitado sin cuenta abre un link, escribe su nombre y entra: sin clave y sin
// sala de espera. El código de 6 letras NO sirve para eso: se adivina probando
// (31^6 ≈ 900 millones, con 8 intentos cada 10 min por IP se barre con una
// botnet). Por eso el link directo lleva un SECRETO aparte:
//
//     /unirse/<id de 32 hex>.<firma HMAC-SHA256 de 32 caracteres>
//
// La firma se calcula con un secreto del servidor (MEET_LINK_SECRET, y si no
// está, la service_role, que nunca sale de las edges). Así la base no guarda el
// link en claro —quien lea la tabla no puede armar links— y el anfitrión puede
// volver a pedir el mismo link las veces que quiera: se recalcula, no se busca.
//
// Lo que el link abre lo decide SIEMPRE la fila de meet_invite_links (sala,
// vencimiento, anulado), nunca lo que mande el navegador.

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secreto: string, texto: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`meet-link:${texto}`)));
  return b64url(sig).slice(0, 32);
}

/** Comparación de tiempo constante: no se filtra cuántos caracteres acertó. */
function igualesSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK = /^([0-9a-f]{32})\.([A-Za-z0-9_-]{32})$/;

const sinGuiones = (id: string) => id.replace(/-/g, "").toLowerCase();
const conGuiones = (h: string) =>
  `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

/** El texto del link para una fila de meet_invite_links. */
export async function firmarLink(id: string, secreto: string): Promise<string> {
  if (!UUID.test(id)) throw new Error("id de link inválido");
  if (!secreto) throw new Error("falta el secreto de los links");
  const h = sinGuiones(id);
  return `${h}.${await hmac(secreto, h)}`;
}

/** El id de la fila si la firma es buena; null si el link es falso o está roto. */
export async function verificarLink(raw: unknown, secreto: string): Promise<string | null> {
  if (typeof raw !== "string" || !secreto) return null;
  const m = LINK.exec(raw.trim());
  if (!m) return null;
  const esperada = await hmac(secreto, m[1]);
  return igualesSeguro(esperada, m[2]) ? conGuiones(m[1]) : null;
}

// ── LINK CORTO (Alvaro, 09/12/2026) ─────────────────────────────────────────
// «Que no sea grandote, un montón de números y letras sin sentido.» Lo que se
// comparte ahora es /unirse/abc-defg-hjk: diez letras en tres grupos, como un
// link de Google Meet. Los links largos ya enviados (id.firma) siguen abriendo.
//
// El código corto NO se guarda: sale del id del link y del secreto del servidor
// (igual que la firma larga), así que la base sigue sin poder armar links.
// Para abrirlo, la edge calcula el código de los links recientes y compara.
//
// ¿Se puede adivinar? 20 letras ^ 10 = 10 billones de combinaciones (el código
// viejo de 6 letras tenía 900 millones), y cada IP tiene pocos intentos cada
// 10 minutos. Sin vocales: nunca forma una palabra, ni buena ni mala; y sin la
// «l», que se confunde con la «i» y con el 1.
export const LETRAS_DEL_LINK = "bcdfghjkmnpqrstvwxyz";
const LARGO_CORTO = 10;
const CORTO = new RegExp(`^[${LETRAS_DEL_LINK}]{${LARGO_CORTO}}$`);

async function hmacBytes(secreto: string, texto: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(texto)));
}

/** Las diez letras de un link, sin guiones. */
async function letrasDelLink(id: string, secreto: string): Promise<string> {
  const h = sinGuiones(id);
  const n = LETRAS_DEL_LINK.length;
  const tope = 256 - (256 % n); // se descartan los bytes que darían letras más probables que otras
  let letras = "";
  for (let vuelta = 0; letras.length < LARGO_CORTO; vuelta++) {
    for (const b of await hmacBytes(secreto, `meet-link-corto:${vuelta}:${h}`)) {
      if (b < tope) letras += LETRAS_DEL_LINK[b % n];
      if (letras.length === LARGO_CORTO) break;
    }
  }
  return letras;
}

/** abcdfghjkm → abc-dfgh-jkm */
const conGuionesCorto = (l: string) => `${l.slice(0, 3)}-${l.slice(3, 7)}-${l.slice(7)}`;

/** El link corto que se comparte para una fila de meet_invite_links. */
export async function firmarLinkCorto(id: string, secreto: string): Promise<string> {
  if (!UUID.test(id)) throw new Error("id de link inválido");
  if (!secreto) throw new Error("falta el secreto de los links");
  return conGuionesCorto(await letrasDelLink(id, secreto));
}

/** Lo que la gente escribe o pega, llevado a diez letras: sin guiones, espacios
 *  ni mayúsculas. null si no tiene forma de link corto. */
export function letrasDeLinkCorto(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const l = raw.trim().toLowerCase().replace(/[\s\-–—_.]+/g, "");
  return CORTO.test(l) ? l : null;
}

/** ¿Tiene forma de link de invitado, largo o corto? (Para no molestar al
 *  servidor con algo que seguro no lo es.) */
export function tieneFormaDeLink(raw: unknown): boolean {
  return typeof raw === "string" && (LINK.test(raw.trim()) || letrasDeLinkCorto(raw) !== null);
}

/** El id de la fila para un link largo O corto; null si no abre nada.
 *  `recientes` trae los ids entre los que se busca un link corto (los links
 *  recientes de la tabla): solo se llama si hace falta. */
export async function resolverLink(
  raw: unknown,
  secreto: string,
  recientes: () => Promise<string[]>,
): Promise<string | null> {
  if (!secreto) return null;
  const largo = await verificarLink(raw, secreto);
  if (largo) return largo;
  const letras = letrasDeLinkCorto(raw);
  if (!letras) return null;
  let hallado: string | null = null;
  // Se recorren todos, sin cortar al primero: el tiempo no dice cuál acertó.
  for (const id of await recientes()) {
    if (!UUID.test(id)) continue;
    if (igualesSeguro(await letrasDelLink(id, secreto), letras) && !hallado) hallado = id.toLowerCase();
  }
  return hallado;
}

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

/** Cuánto vive un link nuevo.
 *  · Meet: 7 días (una reunión recurrente de la semana no obliga a mandar otro
 *    link), o hasta 12 h después de la hora agendada si es más tarde.
 *  · Llamada del Messenger: 12 h como tope (02/12/2026; antes 24 h). Igual
 *    muere ANTES: con la llamada en la que se creó (linkSirveParaLaLlamada).
 *  Igual, al terminar la reunión el link deja de servir aunque no haya vencido. */
export function vencimientoDelLink(familia: "meet" | "llamada", ahora: Date, agendadaPara?: Date | null): Date {
  if (familia === "llamada") return new Date(ahora.getTime() + 12 * HORA);
  const semana = ahora.getTime() + 7 * DIA;
  const trasLaReunion = agendadaPara ? agendadaPara.getTime() + 12 * HORA : 0;
  return new Date(Math.max(semana, trasLaReunion));
}

/** Un link existente se reusa si le queda al menos una hora: compartir un link
 *  que vence en cinco minutos deja al invitado afuera. */
export function sirveParaReusar(venceEn: string | Date, ahora: Date): boolean {
  return new Date(venceEn).getTime() - ahora.getTime() > HORA;
}

/** Nombre del invitado como lo van a ver los de adentro: sin espacios de más,
 *  sin caracteres de control y con tope. null si no alcanza.
 *  02/12/2026: también sin caracteres invisibles (ancho cero) ni los que dan
 *  vuelta el texto (RTL): con ellos un nombre se hacía pasar por otro. Es la
 *  MISMA regla que frontend/src/lib/invitadoDeAfuera.ts (un test lo compara),
 *  y la usan todos los caminos: knock, joinLink y lo que se dibuja. */
// deno-lint-ignore no-control-regex
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g;
export function nombreDeInvitado(raw: unknown): string | null {
  const limpio = String(raw ?? "")
    .replace(INVISIBLES, "")
    .trim().replace(/\s+/g, " ").slice(0, 40).trim();
  return limpio.length >= 2 ? limpio : null;
}

/** Cuánto vale el token de LiveKit de un invitado (segundos). 02/12/2026: 2 h
 *  (antes 4). Solo sirve para ENTRAR: el cliente pide otro antes de que venza. */
export const TTL_TOKEN_INVITADO_S = 2 * 60 * 60;

/** Una llamada del Messenger (fila de `calls`), lo que hace falta de ella. */
export interface LlamadaDelLink { created_at: string; call_status: string }

/** ¿Este link (creado en `linkCreadoEn`) sirve para la llamada que hay AHORA en
 *  su sala? (02/12/2026). La sala de una conversación es siempre la misma
 *  (call-<conversación>): sin esto, un link de hoy abría las llamadas internas
 *  de mañana. Sirve solo si la última llamada de la sala sigue viva y empezó
 *  ANTES de crearse el link (es decir, es la llamada en la que se creó). */
export function linkSirveParaLaLlamada(linkCreadoEn: string, llamada: LlamadaDelLink | null): boolean {
  if (!llamada) return false;
  if (llamada.call_status !== "ringing" && llamada.call_status !== "accepted") return false;
  const inicio = Date.parse(llamada.created_at);
  const creado = Date.parse(linkCreadoEn);
  return Number.isFinite(inicio) && Number.isFinite(creado) && inicio <= creado;
}

/** El id de dispositivo que manda el navegador del invitado (lo genera y lo
 *  guarda él). Solo letras, números, - y _; si no tiene esa forma, no hay. */
export function idDeDispositivo(raw: unknown): string | null {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(raw) ? raw : null;
}

/** Correos para la invitación de un Meet agendado: válidos, sin repetir, con tope. */
export function correosDeInvitacion(raw: unknown, tope = 25): string[] {
  const lista = Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,;]+/);
  const ok = new Set<string>();
  for (const c of lista) {
    const e = String(c ?? "").trim().toLowerCase();
    if (e.length <= 200 && /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(e)) ok.add(e);
    if (ok.size >= tope) break;
  }
  return [...ok];
}

/** La función de Posición para invitar gente de afuera (02/12/2026, decisión de
 *  Alvaro: lo decide la estructura de la empresa, no el rol). */
export const FUNCION_INVITAR_EXTERNOS = "N:meet.invitar_externos";

/** ¿Esta persona tiene esa función en su Posición (o es la dueña)? Lo responde
 *  la base (tiene_funcion). Si la consulta falla, «no»: el piso de siempre
 *  (supervisor y arriba) lo revisa cada edge por su lado. */
// deno-lint-ignore no-explicit-any
export async function tieneFuncionDeInvitar(admin: any, uid: string | null | undefined): Promise<boolean> {
  if (!uid) return false;
  const { data, error } = await admin.rpc("tiene_funcion", { _uid: uid, _clave: FUNCION_INVITAR_EXTERNOS });
  if (error) { console.warn("[meet-link] tiene_funcion:", error.message); return false; }
  return data === true;
}

// ── LA REUNIÓN ESPERA AL INVITADO (Alvaro, 08/12/2026) ──────────────────────
// «Me mandan estos links y dice que están expirados»: quien creaba la reunión
// mandaba el link, salía un momento y, como la sala quedaba vacía, la reunión se
// daba por terminada a los 2 minutos; el link (que vale 7 días) ya no abría.
// Regla: una reunión solo «terminó al salir el último» si de verdad HUBO reunión
// (entraron dos o más, contando a quien la creó). Si nadie más llegó a entrar,
// sigue abierta esperando; la cierra el barrido de 12 h de meet-room.
export function reunionEsperaAlInvitado(delEquipo: number, invitadosAdmitidos: number): boolean {
  return delEquipo + invitadosAdmitidos <= 1;
}
