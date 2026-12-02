// Avisos a la app de iPhone por APNs (Apple Push Notification service), 01/12/2026.
//
// La app de iPhone (movil/) guarda su teléfono en push_subscriptions con
// endpoint = "apns:<token>" (p256dh/auth = "apns", no se usan). La edge web-push
// manda a APNs las filas con ese prefijo y a Web Push el resto: mismo filtro de
// destinatarios, mismo texto.
//
// Secrets (los mismos en Kash y en el edificio):
//   APNS_KEY_ID       la «Key ID» de la llave .p8 de APNs (developer.apple.com → Keys)
//   APNS_TEAM_ID      el equipo de Apple (BPV7M45Q6T)
//   APNS_PRIVATE_KEY  el contenido del .p8 (-----BEGIN PRIVATE KEY----- …)
//   APNS_BUNDLE_ID    me.maven-ai.app (opcional, ese es el valor por defecto)
//
// El token de una app instalada desde Xcode es de «sandbox»; el de TestFlight y la
// App Store, de producción. No se guarda cuál es: se prueba producción y, si APNs
// dice BadDeviceToken, sandbox.

export const PREFIJO_APNS = "apns:";

export type ConfigApns = { keyId: string; teamId: string; privateKey: string; bundleId: string };

export function configApns(env: (k: string) => string | undefined): ConfigApns | null {
  const keyId = env("APNS_KEY_ID") ?? "";
  const teamId = env("APNS_TEAM_ID") ?? "";
  const privateKey = env("APNS_PRIVATE_KEY") ?? "";
  if (!keyId || !teamId || !privateKey) return null;
  return { keyId, teamId, privateKey, bundleId: env("APNS_BUNDLE_ID") || "me.maven-ai.app" };
}

export function esEndpointApns(endpoint: string): boolean {
  return endpoint.startsWith(PREFIJO_APNS);
}

export function tokenDeEndpoint(endpoint: string): string {
  return endpoint.slice(PREFIJO_APNS.length);
}

/** El aviso que arma web-push (el mismo JSON que recibe el service worker) → el de APNs. */
export function payloadApns(web: Record<string, unknown>): { cuerpo: Record<string, unknown>; collapseId: string | null; esLlamada: boolean } {
  const tipo = typeof web.type === "string" ? web.type : "";
  if (tipo === "incoming_call") {
    const quien = typeof web.caller === "string" && web.caller ? web.caller : "Maven";
    const video = (web.callType ?? "video") === "video";
    return {
      esLlamada: true,
      collapseId: `call-${String(web.callId ?? web.room ?? "x")}`.slice(0, 64),
      cuerpo: {
        aps: {
          alert: { title: quien, body: video ? "Incoming video call…" : "Incoming call…" },
          sound: "default",
          "interruption-level": "time-sensitive",
          "thread-id": "llamadas",
        },
        type: tipo,
        url: "/messenger",
        callId: web.callId ?? null,
      },
    };
  }
  const tag = typeof web.tag === "string" && web.tag ? web.tag : tipo || "maven";
  return {
    esLlamada: false,
    collapseId: null,
    cuerpo: {
      aps: {
        alert: { title: String(web.title ?? "Maven"), body: String(web.body ?? "") },
        sound: "default",
        "thread-id": tag.slice(0, 64),
      },
      type: tipo,
      url: typeof web.url === "string" && web.url ? web.url : "/",
      conversationId: web.conversationId ?? null,
      messageId: web.messageId ?? null,
    },
  };
}

// --- La llave (JWT ES256), cacheada ~50 min (Apple pide renovarla entre 20 y 60). ---

let jwtCache: { token: string; hecho: number; keyId: string } | null = null;

function b64url(bytes: Uint8Array | string): string {
  const s = typeof bytes === "string" ? bytes : String.fromCharCode(...bytes);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function jwtApns(c: ConfigApns): Promise<string> {
  const ahora = Math.floor(Date.now() / 1000);
  if (jwtCache && jwtCache.keyId === c.keyId && ahora - jwtCache.hecho < 50 * 60) return jwtCache.token;
  const pem = c.privateKey.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (ch) => ch.charCodeAt(0));
  const llave = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cabeza = b64url(JSON.stringify({ alg: "ES256", kid: c.keyId }));
  const datos = b64url(JSON.stringify({ iss: c.teamId, iat: ahora }));
  const firma = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, llave, new TextEncoder().encode(`${cabeza}.${datos}`)));
  const token = `${cabeza}.${datos}.${b64url(firma)}`;
  jwtCache = { token, hecho: ahora, keyId: c.keyId };
  return token;
}

export type ResultadoApns = "enviado" | "borrar" | "fallo";

/** Manda un aviso a un teléfono. "borrar" = el token ya no sirve (app desinstalada). */
export async function enviarApns(
  c: ConfigApns,
  token: string,
  web: Record<string, unknown>,
  ttlSegundos: number,
  fetchImpl: typeof fetch = fetch,
): Promise<ResultadoApns> {
  const { cuerpo, collapseId, esLlamada } = payloadApns(web);
  const jwt = await jwtApns(c);
  const cabeceras: Record<string, string> = {
    authorization: `bearer ${jwt}`,
    "apns-topic": c.bundleId,
    "apns-push-type": "alert",
    "apns-priority": "10",
    "apns-expiration": String(Math.floor(Date.now() / 1000) + (esLlamada ? 30 : ttlSegundos)),
    "content-type": "application/json",
  };
  if (collapseId) cabeceras["apns-collapse-id"] = collapseId;
  const cuerpoTexto = JSON.stringify(cuerpo);
  for (const host of ["api.push.apple.com", "api.sandbox.push.apple.com"]) {
    const r = await fetchImpl(`https://${host}/3/device/${token}`, { method: "POST", headers: cabeceras, body: cuerpoTexto });
    if (r.ok) return "enviado";
    const razon = ((await r.json().catch(() => ({}))) as { reason?: string }).reason ?? "";
    if (r.status === 400 && razon === "BadDeviceToken") continue; // token del otro entorno
    if (r.status === 410 || razon === "Unregistered") return "borrar";
    console.warn("apns: envío falló", r.status, razon);
    return "fallo";
  }
  return "borrar";
}
