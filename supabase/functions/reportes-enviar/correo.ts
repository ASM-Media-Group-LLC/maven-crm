// El correo de un reporte de horas: asunto, cuerpo y la lista de destinatarios limpia.
// Puro (sin Deno): se prueba desde el banco de pruebas de la pantalla.
import { diaCorto, type TablaReporte, type TipoReporte } from "./tabla.ts";

export const TITULOS: Record<TipoReporte, string> = {
  totales: "Totales por día", debe: "Lo que se debe", actividad: "Tiempo y actividad",
};

const CORREO = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
/** De una lista (o un texto con comas) a correos limpios y sin repetir; null si alguno está mal o no hay de 1 a 20. */
export function correosValidos(v: unknown): string[] | null {
  const crudos = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : [];
  const limpios = [...new Set(crudos.map((x) => String(x).trim().toLowerCase()).filter(Boolean))];
  if (limpios.length < 1 || limpios.length > 20 || limpios.some((c) => !CORREO.test(c))) return null;
  return limpios;
}

const seguro = (s: string) => s.replace(/&/g, "&amp;").replace(/[<]/g, "&lt;").replace(/[>]/g, "&gt;").replace(/"/g, "&quot;");

export function armarCorreo(p: { titulo: string; desde: string; hasta: string; mensaje: string; tabla: TablaReporte }): { asunto: string; html: string; rango: string } {
  const rango = p.desde === p.hasta ? diaCorto(p.desde) : `${diaCorto(p.desde)} – ${diaCorto(p.hasta)}`;
  const numeros = p.tabla.numeros.map((n) =>
    `<td style="padding:0 24px 0 0;vertical-align:top"><div style="font-size:12px;color:#666">${seguro(n.etq)}</div>` +
    `<div style="font-size:20px;font-weight:600;color:#111">${seguro(n.valor)}</div></td>`).join("");
  const mensaje = p.mensaje.trim()
    ? `<p style="white-space:pre-wrap;margin:0 0 16px">${seguro(p.mensaje.trim())}</p>` : "";
  const html =
    `<div style="font-family:system-ui,Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">` +
    `<h2 style="margin:0 0 4px;font-size:18px">${seguro(p.titulo)}</h2>` +
    `<p style="margin:0 0 16px;color:#666">${seguro(rango)}</p>${mensaje}` +
    `<table role="presentation" style="border-collapse:collapse;margin:0 0 16px"><tr>${numeros}</tr></table>` +
    `<p style="margin:0;color:#666">El detalle va en el archivo adjunto.</p></div>`;
  return { asunto: `${p.titulo} — ${rango}`, html, rango };
}
