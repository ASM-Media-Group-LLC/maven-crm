// INVITADOS DE AFUERA EN LLAMADAS Y REUNIONES (02/12/2026).
//
// Lo puro que comparten la página del link (/unirse), la sala de espera
// (/entrar), la vista de la llamada y sus pruebas: limpiar el nombre, saber si
// una identidad de LiveKit es un invitado, el id de dispositivo del invitado,
// traducir los códigos de error de las edges y saber si un token está por vencer.
import { traducir, type TranslationKey } from "@/lib/i18n";

/** Igual que nombreDeInvitado de supabase/functions/_shared/meet-link.ts (un
 *  test compara las dos): sin controles, invisibles de ancho cero ni los que dan
 *  vuelta el texto (RTL), sin espacios de más y con tope de 40. */
// eslint-disable-next-line no-control-regex
const INVISIBLES = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g;
export function limpiarNombreDeInvitado(raw: unknown): string | null {
  const limpio = String(raw ?? "")
    .replace(INVISIBLES, "")
    .trim().replace(/\s+/g, " ").slice(0, 40).trim();
  return limpio.length >= 2 ? limpio : null;
}

/** ¿Esta identidad de LiveKit es la de un invitado sin cuenta? (guest_…) */
export function esIdentidadDeInvitado(identity: string | null | undefined): boolean {
  return typeof identity === "string" && identity.startsWith("guest_");
}

// ── El dispositivo del invitado ──────────────────────────────────────────────
// Un id al azar que genera y guarda SU navegador. El servidor lo guarda
// hasheado: si el anfitrión lo saca, ese dispositivo no vuelve a esa reunión.
const CLAVE_DISPOSITIVO = "maven.meet.dispositivo";

function idAlAzar(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().replace(/-/g, "");
    }
  } catch { /* sin crypto */ }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`.slice(0, 32);
}

/** El id de este dispositivo (lo crea la primera vez). Con el almacenamiento
 *  bloqueado (ventana privada estricta) dura lo que dure la pestaña. */
let idDeEstaPestana: string | null = null;
export function idDeDispositivoInvitado(): string {
  try {
    const guardado = window.localStorage.getItem(CLAVE_DISPOSITIVO);
    if (guardado && /^[A-Za-z0-9_-]{16,64}$/.test(guardado)) return guardado;
    const nuevo = idAlAzar();
    window.localStorage.setItem(CLAVE_DISPOSITIVO, nuevo);
    return nuevo;
  } catch {
    idDeEstaPestana ??= idAlAzar();
    return idDeEstaPestana;
  }
}

// ── Errores de las edges, traducidos ────────────────────────────────────────
// meet-guest y livekit-moderate devuelven `code`; acá se pasa al idioma de quien
// mira. Un código desconocido usa la alternativa: nunca el texto crudo del
// servidor («Request failed», «LiveKit RemoveParticipant 502»).
const ERRORES: Record<string, TranslationKey> = {
  link_invalido: "meet.errores.linkInvalido",
  link_anulado: "meet.errores.linkAnulado",
  link_vencido: "meet.errores.linkVencido",
  link_no_sirve: "meet.errores.linkNoSirve",
  reunion_terminada: "meet.errores.reunionTerminada",
  llamada_terminada: "meet.errores.llamadaTerminada",
  sacado: "meet.errores.sacado",
  rechazado: "meet.errores.rechazado",
  codigo_invalido: "meet.errores.codigoInvalido",
  falta_nombre: "meet.errores.faltaNombre",
  demasiados_intentos: "meet.errores.demasiadosIntentos",
  solicitud_invalida: "meet.errores.solicitudInvalida",
  solicitud_no_encontrada: "meet.errores.solicitudNoEncontrada",
  sin_sesion: "meet.errores.sinSesion",
  no_anfitrion: "meet.errores.noAnfitrion",
  solo_anfitrion: "meet.errores.soloAnfitrion",
  anfitrion_protegido: "meet.errores.anfitrionProtegido",
  ya_no_esta: "meet.errores.yaNoEsta",
  fuera_de_la_llamada: "meet.errores.fueraDeLaLlamada",
  sala_no_encontrada: "meet.errores.salaNoEncontrada",
  cohost_invalido: "meet.errores.cohostInvalido",
};

export const CODIGOS_DE_ERROR = Object.keys(ERRORES);

/** El texto para la persona de un código de error de las edges. */
export function mensajeDeError(code: unknown, alternativa: TranslationKey = "meet.errores.fallo"): string {
  const clave = typeof code === "string" ? ERRORES[code] : undefined;
  return traducir(clave ?? alternativa);
}

/** Leer el JSON de una respuesta sin tirar si no es JSON (un 502 de un proxy
 *  devuelve HTML). */
export async function jsonSeguro(res: { json: () => Promise<unknown> }): Promise<Record<string, unknown>> {
  try {
    const j = await res.json();
    return j && typeof j === "object" ? j as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

// ── Token por vencer ────────────────────────────────────────────────────────
/** Cuándo vence un token de LiveKit (ms), leído del propio token. null si no se
 *  puede leer. */
export function vencimientoDelToken(token: string): number | null {
  try {
    const parte = token.split(".")[1];
    if (!parte) return null;
    const b64 = parte.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parte.length / 4) * 4, "=");
    const exp = (JSON.parse(atob(b64)) as { exp?: unknown }).exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

/** ¿Hay que pedir otro token antes de usar este? (vence en menos de `margenMs`) */
export function tokenPorVencer(token: string, ahora = Date.now(), margenMs = 5 * 60_000): boolean {
  const vence = vencimientoDelToken(token);
  return vence !== null && vence - ahora < margenMs;
}

// ── Forma del link de invitado (09/12/2026) ─────────────────────────────────
// Corto: diez letras en tres grupos (abc-defg-hjk), sin vocales ni «l»; se
// acepta con mayúsculas, espacios o sin guiones. Largo: id.firma, los links ya
// enviados. Es la MISMA regla que supabase/functions/_shared/meet-link.ts (un
// test las compara); aquí solo evita molestar al servidor con algo que seguro
// no es un link.
const LETRAS_DEL_LINK = "bcdfghjkmnpqrstvwxyz";
const LINK_CORTO = new RegExp(`^[${LETRAS_DEL_LINK}]{10}$`);
const LINK_LARGO = /^[0-9a-f]{32}\.[A-Za-z0-9_-]{32}$/;

export function tieneFormaDeLink(raw: unknown): boolean {
  if (typeof raw !== "string") return false;
  const v = raw.trim();
  return LINK_LARGO.test(v) || LINK_CORTO.test(v.toLowerCase().replace(/[\s\-–—_.]+/g, ""));
}
