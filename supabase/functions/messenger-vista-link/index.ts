// messenger-vista-link — la vista previa de un link en el Messenger (título,
// descripción e imagen de la página), como WhatsApp (Alvaro, 04/12/2026).
//
// 1. Solo con sesión (verify_jwt) y solo http/https a puertos normales.
// 2. Nunca a la red interna: el nombre no puede ser de los prohibidos y TODAS sus
//    direcciones tienen que ser públicas (las mismas reglas de los webhooks,
//    _shared/webhook-salida.ts). Las redirecciones se siguen a mano, revisando
//    cada salto.
// 3. Lee como mucho 512 KB del HTML, 6 s en total, y guarda lo que encontró en
//    chat_vistas_link (una página se lee una vez por semana, la pida quien la pida).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsFor } from "../_shared/cors.ts";
import { direccionesPublicas, esHostProhibido } from "../_shared/webhook-salida.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const MAX_BYTES = 512 * 1024;
const PLAZO_MS = 6_000;
const SALTOS = 3;
const VIGENCIA_MS = 7 * 24 * 3600 * 1000;

const cors = (req: Request) => corsFor(req, {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
});
const json = (req: Request, data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

/** La URL que se acepta, normalizada (sin #fragmento), o null. */
export function urlAceptable(entrada: string): URL | null {
  let u: URL;
  try { u = new URL(entrada.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  const host = u.hostname.toLowerCase();
  // IP escrita a mano (v4 o v6) o nombres sin punto (máquinas internas): no.
  if (/^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[") || !host.includes(".")) return null;
  if (host === "localhost" || esHostProhibido(host)) return null;
  u.hash = "";
  if (u.href.length > 2048) return null;
  return u;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
function limpiar(s: string | undefined | null, max: number): string | null {
  if (!s) return null;
  const t = s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+\d*);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (ENTIDADES[k]) return ENTIDADES[k];
    if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
    if (k.startsWith("#")) return String.fromCodePoint(parseInt(k.slice(1), 10) || 32);
    return m;
  }).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Lee og:/twitter:/<title> del HTML. */
export function leerMetas(html: string, base: URL) {
  const metas: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const clave = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const valor = /content\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (clave && valor != null && !(clave in metas)) metas[clave] = valor;
  }
  const titulo = metas["og:title"] ?? metas["twitter:title"] ?? /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
  const descripcion = metas["og:description"] ?? metas["twitter:description"] ?? metas["description"];
  let imagen: string | null = metas["og:image"] ?? metas["og:image:url"] ?? metas["twitter:image"] ?? null;
  if (imagen) {
    try {
      const i = new URL(limpiar(imagen, 2048) ?? "", base);
      imagen = i.protocol === "https:" ? i.href : null;
    } catch { imagen = null; }
  }
  return {
    titulo: limpiar(titulo, 200),
    descripcion: limpiar(descripcion, 300),
    imagen,
    sitio: limpiar(metas["og:site_name"], 80) ?? base.hostname.replace(/^www\./, ""),
  };
}

async function leerPagina(inicio: URL, signal: AbortSignal): Promise<{ html: string; final: URL } | null> {
  let actual = inicio;
  for (let salto = 0; salto <= SALTOS; salto++) {
    const dirs = await direccionesPublicas(actual.hostname);
    if (!dirs.ok) return null;
    const r = await fetch(actual.href, {
      redirect: "manual",
      signal,
      headers: { "User-Agent": "MavenLinkPreview/1.0 (+https://maven-ai.me)", Accept: "text/html,application/xhtml+xml" },
    });
    if (r.status >= 300 && r.status < 400) {
      const siguiente = r.headers.get("location");
      await r.body?.cancel();
      const u = siguiente ? urlAceptable(new URL(siguiente, actual).href) : null;
      if (!u) return null;
      actual = u;
      continue;
    }
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html") || !r.body) { await r.body?.cancel(); return null; }
    const lector = r.body.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    while (total < MAX_BYTES) {
      const { done, value } = await lector.read();
      if (done || !value) break;
      partes.push(value);
      total += value.length;
      // Las metas van en el <head>: con eso basta.
      if (new TextDecoder().decode(value).toLowerCase().includes("</head>")) break;
    }
    await lector.cancel().catch(() => {});
    const junto = new Uint8Array(Math.min(total, MAX_BYTES));
    let pos = 0;
    for (const p of partes) { const corte = p.subarray(0, junto.length - pos); junto.set(corte, pos); pos += corte.length; if (pos >= junto.length) break; }
    return { html: new TextDecoder().decode(junto), final: actual };
  }
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "metodo" }, 405);
  let url: URL | null = null;
  try { url = urlAceptable(String((await req.json())?.url ?? "")); } catch { /* cuerpo malo */ }
  if (!url) return json(req, { ok: false });

  const admin = createClient(SUPABASE_URL, SERVICE, { auth: { persistSession: false } });
  const { data: guardada } = await admin.from("chat_vistas_link").select("*").eq("url", url.href).maybeSingle();
  if (guardada && Date.now() - new Date(guardada.actualizada_at).getTime() < VIGENCIA_MS) return json(req, guardada);

  let fila = { url: url.href, ok: false, titulo: null as string | null, descripcion: null as string | null, imagen: null as string | null, sitio: url.hostname.replace(/^www\./, ""), actualizada_at: new Date().toISOString() };
  try {
    const pagina = await leerPagina(url, AbortSignal.timeout(PLAZO_MS));
    if (pagina) {
      const m = leerMetas(pagina.html, pagina.final);
      fila = { ...fila, ...m, ok: !!m.titulo };
    }
  } catch (e) {
    console.warn("vista-link", url.hostname, String(e).slice(0, 120));
  }
  await admin.from("chat_vistas_link").upsert(fila);
  return json(req, fila);
});
