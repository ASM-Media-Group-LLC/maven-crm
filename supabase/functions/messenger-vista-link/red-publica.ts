// Frenos de red de la vista previa de links: COPIA de las secciones 1 a 3 de
// _shared/webhook-salida.ts (URL, IPs públicas, DNS). Se copia y no se importa
// porque webhook-salida lleva public-api en su bundle, y un import cruzado nuevo
// obliga a tocar la regla de deploy (messenger-webhooks/estructura.test.ts).
// ⚠️ Si se suma un sufijo o una IP propia allá, sumarla acá también.

// ─── 1. la URL ───────────────────────────────────────────────────────────────

export const URL_MAX = 2048;

/** Nombres nuestros, de red interna o que resuelven a lo que uno les pida. Se
 *  bloquea el nombre y todo lo que termine en `.nombre`. Los de Maven van porque
 *  un timbre firmado por Maven no tiene que poder pegarle a Maven: hay funciones
 *  que aceptan cualquier "Bearer" (memoria whatsapp_auth_falsa_22_funciones) y
 *  gateways del VPS publicados con nip.io/traefik.me. Un test exige que cada
 *  origen de _shared/cors.ts (ALLOWED_ORIGINS) caiga acá: un dominio nuevo de
 *  Maven que se sume allá y no acá hace fallar el CI. */
export const SUFIJOS_PROHIBIDOS: readonly string[] = [
  // Supabase (el proyecto y cualquier otro: el integrador no recibe ahí)
  "supabase.co", "supabase.in",
  // Maven y la empresa: los canónicos, los históricos (maven.asmtech.me sigue en
  // cors.ts) y el de Cowork en DuckDNS
  "maven-ai.me", "asmtech.ai", "asmtech.me", "unlok.me", "kashagency.me", "kash-agency.me",
  "coowork.duckdns.org",
  // DNS comodín: 10-0-0-1.nip.io resuelve a 10.0.0.1, y así los gateways del VPS
  "nip.io", "sslip.io", "xip.io", "traefik.me", "localtest.me", "lvh.me",
  // Red interna y nombres reservados que nunca son de internet
  "localhost", "localdomain", "local", "internal", "intranet", "lan", "home",
  "corp", "private", "home.arpa", "arpa", "test", "invalid", "example", "onion",
];

export type MotivoUrl =
  | "url_invalida" | "no_https" | "puerto" | "usuario" | "fragmento"
  | "muy_larga" | "ip_literal" | "host_invalido" | "host_prohibido";

export type UrlDeWebhook =
  | { ok: true; href: string; host: string }
  | { ok: false; motivo: MotivoUrl };

// La misma forma que exige la base (api_webhooks_host_de_url): minúsculas, al
// menos dos partes, cada una de 1 a 63, y la última empieza con letra (eso deja
// afuera las IPs escritas como número).
const HOST_VALIDO = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4_LITERAL = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Nombres EXACTOS de integradores que viven bajo un sufijo nuestro pero no son
 *  Maven (18/11/2026): grupo.kashagency.me es el servidor de Backstage, en Vercel
 *  (CNAME cname.vercel-dns.com), y ahí recibe el aviso contenido.pedido_subido.
 *  Solo el nombre exacto, nada más debajo de kashagency.me; y el envío igual
 *  revisa cada IP (IPS_PROPIAS y rangos privados), así que si un día ese nombre
 *  apuntara a un servidor nuestro, el aviso no sale. */
export const HOSTS_DE_INTEGRADORES: readonly string[] = ["grupo.kashagency.me"];

export function esHostProhibido(host: string): boolean {
  if (HOSTS_DE_INTEGRADORES.includes(host)) return false;
  return SUFIJOS_PROHIBIDOS.some((s) => host === s || host.endsWith("." + s));
}

/** Normaliza lo que pegó la persona y dice si sirve. Devuelve el href que se va a
 *  guardar y a mandar tal cual (la base no deja editarlo después). */
export function normalizarUrlDeWebhook(entrada: string): UrlDeWebhook {
  const texto = entrada.trim();
  // Antes de parsear: "https://a.com/#" deja hash vacío, pero el # estaba.
  if (texto.includes("#")) return { ok: false, motivo: "fragmento" };
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return { ok: false, motivo: "url_invalida" };
  }
  if (url.protocol !== "https:") return { ok: false, motivo: "no_https" };
  if (url.username !== "" || url.password !== "") return { ok: false, motivo: "usuario" };
  // WHATWG deja el puerto vacío cuando es el de https (443).
  if (url.port !== "") return { ok: false, motivo: "puerto" };
  const host = url.hostname;
  if (host.startsWith("[") || IPV4_LITERAL.test(host)) return { ok: false, motivo: "ip_literal" };
  if (host.length > 253 || !HOST_VALIDO.test(host)) return { ok: false, motivo: "host_invalido" };
  if (esHostProhibido(host)) return { ok: false, motivo: "host_prohibido" };
  const href = url.href;
  if (href.length > URL_MAX) return { ok: false, motivo: "muy_larga" };
  // La base exige ASCII visible y sin barra invertida. WHATWG la pasa a "/" en el
  // camino pero la deja en la consulta: mejor rechazar que guardar otra URL.
  if (!/^[!-~]+$/.test(href) || href.includes("\\")) return { ok: false, motivo: "url_invalida" };
  return { ok: true, href, host };
}

// ─── 2. las IPs ──────────────────────────────────────────────────────────────

/** IPs públicas que igual son nuestras. Se bloquean en cada envío: un nombre
 *  nuestro que no esté en SUFIJOS_PROHIBIDOS (o uno de un tercero apuntado acá)
 *  no llega. Cuando se sume un servidor, sumarlo acá.
 *   - 147.93.3.97: el VPS de Dokploy (gateways de WhatsApp, Telegram, teléfonos,
 *     Whisper, Gotenberg, LiveKit) — infra/livekit/README.md, memoria dokploy.
 *   - 217.216.95.7: el segundo Dokploy (Oficina/ONLYOFFICE, Postgres del scouter)
 *     — docs/oficina-onlyoffice.md. */
export const IPS_PROPIAS: readonly string[] = ["147.93.3.97", "217.216.95.7"];

/** Solo la forma canónica (sin ceros a la izquierda): "012.0.0.1" es 12.0.0.1
 *  para unos y 10.0.0.1 (octal) para otros, así que no pasa. */
function ipv4ANumero(ip: string): number | null {
  const partes = ip.split(".");
  if (partes.length !== 4) return null;
  let n = 0;
  for (const p of partes) {
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

// [red, bits] — RFC 6890 y compañía: nada de esto es un servidor de internet.
const IPV4_BLOQUEADAS: ReadonlyArray<readonly [string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

function ipv4EsPublica(ip: string): boolean {
  const n = ipv4ANumero(ip);
  if (n === null) return false;
  for (const [red, bits] of IPV4_BLOQUEADAS) {
    const r = ipv4ANumero(red)!;
    const tamano = 2 ** (32 - bits);
    if (n >= r && n < r + tamano) return false;
  }
  return !IPS_PROPIAS.includes(ip);
}

/** IPv6 → 8 grupos de 16 bits, o null si no es una IPv6 válida. Acepta "::" y
 *  la cola en IPv4 ("::ffff:1.2.3.4"). Una zona ("fe80::1%eth0") es inválida. */
function ipv6AGrupos(ip: string): number[] | null {
  if (ip.includes("%") || !/^[0-9a-fA-F:.]+$/.test(ip)) return null;
  let texto = ip;
  let cola: number[] = [];
  const ultimoDosPuntos = texto.lastIndexOf(":");
  const posibleV4 = texto.slice(ultimoDosPuntos + 1);
  if (posibleV4.includes(".")) {
    const n = ipv4ANumero(posibleV4);
    if (n === null) return null;
    cola = [Math.floor(n / 65536), n % 65536];
    texto = texto.slice(0, ultimoDosPuntos + 1) + "0:0";
  }
  const dobles = texto.split("::");
  if (dobles.length > 2) return null;
  const aGrupos = (s: string) => (s === "" ? [] : s.split(":"));
  const izq = aGrupos(dobles[0]);
  const der = dobles.length === 2 ? aGrupos(dobles[1]) : [];
  const faltan = 8 - izq.length - der.length;
  if (dobles.length === 1 ? faltan !== 0 : faltan < 1) return null;
  const grupos: number[] = [];
  for (const g of [...izq, ...Array(dobles.length === 2 ? faltan : 0).fill("0"), ...der]) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    grupos.push(parseInt(g, 16));
  }
  if (grupos.length !== 8) return null;
  if (cola.length) {
    grupos[6] = cola[0];
    grupos[7] = cola[1];
  }
  return grupos;
}

function ipv6EsPublica(ip: string): boolean {
  const g = ipv6AGrupos(ip);
  if (!g) return false;
  // NAT64 (64:ff9b::/96): lo que vale es la IPv4 de adentro.
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) {
    return ipv4EsPublica(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
  }
  // Solo unicast global (2000::/3), y ni siquiera todo.
  if ((g[0] & 0xe000) !== 0x2000) return false;
  if (g[0] === 0x2001 && g[1] < 0x0200) return false; // 2001::/23: Teredo, ORCHID, pruebas
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // 2001:db8::/32: documentación
  if (g[0] === 0x2002) return false; // 6to4 (2002::/16)
  // 3ff0::/12: incluye 3fff::/20 (documentación, RFC 9637); el resto no está asignado.
  if ((g[0] & 0xfff0) === 0x3ff0) return false;
  return true;
}

/** ¿Se le puede mandar un POST a esta dirección? Todo lo que no sea una IP válida
 *  y pública da falso. */
export function ipEsPublica(ip: string): boolean {
  return ip.includes(":") ? ipv6EsPublica(ip) : ipv4EsPublica(ip);
}

// ─── 3. el DNS ───────────────────────────────────────────────────────────────

/** Lo mínimo de Deno.resolveDns que se usa (inyectable para los tests). */
export type Resolvedor = (host: string, tipo: "A" | "AAAA", opciones: { signal: AbortSignal }) => Promise<string[]>;

export type Direcciones =
  | { ok: true; direcciones: string[] }
  | { ok: false; clase: "dns" | "direccion_bloqueada" };

export const PLAZO_DNS_MS = 3_000;

const resolvedorDeDeno: Resolvedor = (host, tipo, opciones) => Deno.resolveDns(host, tipo, opciones);

/** A y AAAA a la vez. Si CUALQUIER dirección no es pública, no se manda (aunque
 *  otras lo sean). Si no hay ninguna, o el DNS no contesta, tampoco: nunca se
 *  deja pasar por no poder verificar. Que falte un tipo (sin AAAA) es normal;
 *  que uno falle y el otro no, también: solo se conecta a direcciones
 *  verificadas, así que lo que no se pudo mirar no se usa. */
export async function direccionesPublicas(
  host: string,
  resolver: Resolvedor = resolvedorDeDeno,
  plazoMs = PLAZO_DNS_MS,
): Promise<Direcciones> {
  const signal = AbortSignal.timeout(Math.max(0, plazoMs));
  const [a, aaaa] = await Promise.allSettled([
    resolver(host, "A", { signal }),
    resolver(host, "AAAA", { signal }),
  ]);
  const todas = [
    ...(a.status === "fulfilled" ? a.value : []),
    ...(aaaa.status === "fulfilled" ? aaaa.value : []),
  ];
  const unicas = [...new Set(todas)];
  if (unicas.length === 0) return { ok: false, clase: "dns" };
  if (unicas.some((ip) => !ipEsPublica(ip))) return { ok: false, clase: "direccion_bloqueada" };
  return { ok: true, direcciones: unicas };
}

