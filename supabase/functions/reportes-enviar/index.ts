// REPORTES DE HORAS POR CORREO (planilla, pieza 5; copiado de Hubstaff: «Send» y «Schedule»).
//
// Dos formas de llamarla:
//   1. Una persona, con su sesión: «Enviar» ahora un reporte a unos correos.
//      Solo el Dueño o quien tiene «Planilla» en su Posición (lo revisa la base).
//   2. El despertador (cron cada 15 min, X-Cron-Token): envía los reportes
//      programados que ya tocan, con los permisos de quien los creó.
//
// El archivo adjunto sale de tabla.ts, el mismo armado que usa la pantalla.
// Variables: RESEND_API_KEY, CRON_INTERNAL_TOKEN, NOTIFICATION_FROM_EMAIL.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { jsPDF } from "npm:jspdf@4.2.0";
import autoTable from "npm:jspdf-autotable@5.0.7";
import { corsFor } from "../_shared/cors.ts";
import { tokenDeCronValido } from "../_shared/cron-token.ts";
import { aCsv, armarReporte, nombreDeArchivo, paraPdf, type DatosReporte, type TablaReporte, type TipoReporte } from "./tabla.ts";
import { armarCorreo, correosValidos, TITULOS } from "./correo.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const RESEND = Deno.env.get("RESEND_API_KEY") ?? "";
const REMITENTE = Deno.env.get("NOTIFICATION_FROM_EMAIL") || "noreply@mail.maven-ai.me";
const DE = REMITENTE.includes("<") ? REMITENTE : `Maven <${REMITENTE}>`;
const SIN_SESION = { auth: { persistSession: false, autoRefreshToken: false } };

type Formato = "csv" | "pdf";
const TIPOS: TipoReporte[] = ["totales", "debe", "actividad"];
const esFecha = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function aPdf(titulo: string, rango: string, t: TablaReporte): Uint8Array {
  const doc = new jsPDF({ orientation: t.columnas.length > 7 ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(14); doc.text(titulo, 40, 44);
  doc.setFontSize(10); doc.setTextColor(110); doc.text(rango, 40, 60);
  autoTable(doc, {
    startY: 76, margin: { left: 40, right: 40 },
    head: [t.columnas.map((c) => c.etq)],
    body: t.filas.map((f) => f.celdas.map((c) => paraPdf(c.t))),
    foot: t.totales ? [t.totales.map((c) => paraPdf(c.t))] : undefined,
    styles: { fontSize: t.columnas.length > 12 ? 6 : 8, cellPadding: 3 },
    headStyles: { fillColor: [40, 40, 40] }, footStyles: { fillColor: [235, 235, 235], textColor: 20 },
    didParseCell: (d) => { if (d.section === "body" && t.filas[d.row.index]?.grupo) d.cell.styles.fontStyle = "bold"; },
  });
  return new Uint8Array(doc.output("arraybuffer"));
}

async function enviar(p: { tipo: TipoReporte; datos: DatosReporte; correos: string[]; mensaje: string; formato: Formato; nombre?: string }): Promise<string | null> {
  if (!RESEND) return "sin-correo-configurado";
  const tabla = armarReporte(p.tipo, p.datos);
  const titulo = p.nombre?.trim() || TITULOS[p.tipo];
  const archivo = `${nombreDeArchivo(p.tipo, p.datos.desde, p.datos.hasta)}.${p.formato}`;
  const { asunto, html, rango } = armarCorreo({ titulo, desde: p.datos.desde, hasta: p.datos.hasta, mensaje: p.mensaje, tabla });
  const contenido = p.formato === "pdf" ? aPdf(titulo, rango, tabla) : new TextEncoder().encode(aCsv(tabla));
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: DE, to: p.correos, subject: asunto, html,
        attachments: [{ filename: archivo, content: base64(contenido) }],
        tags: [{ name: "type", value: "reporte-de-horas" }],
      }),
    });
    return r.ok ? null : `correo-${r.status}`;
  } catch { return "correo-no-salio"; }
}

Deno.serve(async (req) => {
  const cors = corsFor(req, { "Access-Control-Allow-Methods": "POST, OPTIONS" });
  const json = (cuerpo: unknown, status = 200) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "metodo" }, 405);

  // ── 2. El despertador ──
  const tokenCron = req.headers.get("X-Cron-Token");
  if (tokenCron !== null) {
    if (!(await tokenDeCronValido(tokenCron, Deno.env.get("CRON_INTERNAL_TOKEN")))) return json({ ok: false, error: "no-auth" }, 401);
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, SIN_SESION);
    const { data: lista, error } = await admin.rpc("reportes_por_enviar");
    if (error) return json({ ok: false, error: "lista" }, 500);
    let enviados = 0, fallidos = 0;
    for (const r of (lista ?? []) as Array<Record<string, unknown>>) {
      let fallo: string | null = null;
      if (!r.puede) fallo = "quien-lo-creo-ya-no-puede";
      else {
        const { data, error: e } = await admin.rpc("reporte_horas_de", {
          _tenant: r.tenant_id, _yo: r.creado_por, _desde: r.desde, _hasta: r.hasta, _uids: r.uids ?? null, _mi_monto: false,
        });
        fallo = e || !data ? "datos" : await enviar({
          tipo: r.reporte as TipoReporte, datos: data as DatosReporte, correos: r.correos as string[],
          mensaje: String(r.mensaje ?? ""), formato: r.formato as Formato, nombre: String(r.nombre ?? ""),
        });
      }
      // Se anota siempre (también el fallo): así no se reintenta cada 15 minutos sin fin.
      await admin.rpc("reporte_programado_enviado", { _id: r.id, _error: fallo });
      if (fallo) fallidos++; else enviados++;
    }
    return json({ ok: true, enviados, fallidos });
  }

  // ── 1. «Enviar» ahora, con la sesión de la persona ──
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ ok: false, error: "no-auth" }, 401);
  const yo = createClient(SUPABASE_URL, ANON_KEY, { ...SIN_SESION, global: { headers: { Authorization: auth } } });
  const { data: u } = await yo.auth.getUser();
  if (!u?.user) return json({ ok: false, error: "no-auth" }, 401);

  let c: Record<string, unknown>;
  try { c = await req.json(); } catch { return json({ ok: false, error: "cuerpo" }, 400); }
  const tipo = c.reporte as TipoReporte;
  const formato: Formato = c.formato === "pdf" ? "pdf" : "csv";
  const correos = correosValidos(c.correos);
  const uids = Array.isArray(c.uids) && c.uids.length ? (c.uids as unknown[]).filter((x) => typeof x === "string") : null;
  if (!TIPOS.includes(tipo) || !esFecha(c.desde) || !esFecha(c.hasta)) return json({ ok: false, error: "datos" }, 400);
  if (!correos) return json({ ok: false, error: "correos" }, 400);

  const { data: inicio, error: e1 } = await yo.rpc("reportes_inicio");
  if (e1 || !(inicio as { puedo_enviar?: boolean } | null)?.puedo_enviar) return json({ ok: false, error: "sin-permiso" }, 403);
  const { data, error: e2 } = await yo.rpc("reporte_horas", { _desde: c.desde, _hasta: c.hasta, _uids: uids });
  if (e2 || !data) return json({ ok: false, error: "datos" }, 400);

  const fallo = await enviar({ tipo, datos: data as DatosReporte, correos, mensaje: String(c.mensaje ?? "").slice(0, 1000), formato });
  return fallo ? json({ ok: false, error: fallo }, 502) : json({ ok: true, enviados: correos.length });
});
