// EL RESUMEN DEL DÍA DEL DRIVE (Alvaro, 08/12/2026): antes salía un correo por
// cada subida («Nuevo contenido en «X» — 1 archivo») y le llenaba la bandeja a
// todo el que ve el Drive completo. Ahora es UN correo al día con todo lo que
// llegó, por carpeta. El aviso al momento sigue en la campana.
//
// Acá solo se arma el texto (puro, para poder probarlo).

export interface FilaDelResumen { carpeta: string | null; quien: string | null }
export interface CarpetaDelResumen { nombre: string; archivos: number; quienes: string[] }

export function escaparHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}

/** Junta los archivos por carpeta: cuántos y quiénes subieron. La carpeta con
 *  más archivos va primero. */
export function agruparResumen(filas: FilaDelResumen[], nombres: Map<string, string>): CarpetaDelResumen[] {
  const m = new Map<string, CarpetaDelResumen>();
  for (const f of filas) {
    const nombre = (f.carpeta && nombres.get(f.carpeta)) || "Otra carpeta";
    const g = m.get(nombre) ?? { nombre, archivos: 0, quienes: [] };
    g.archivos++;
    const quien = (f.quien ?? "").trim();
    if (quien && !g.quienes.includes(quien)) g.quienes.push(quien);
    m.set(nombre, g);
  }
  return [...m.values()].sort((a, b) => b.archivos - a.archivos || a.nombre.localeCompare(b.nombre, "es"));
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Asunto y cuerpo del correo. Con más de 40 carpetas, el resto se resume. */
export function armarResumen(carpetas: CarpetaDelResumen[], appUrl: string): { subject: string; html: string } {
  const total = carpetas.reduce((s, c) => s + c.archivos, 0);
  const subject = `Resumen del Drive de hoy — ${plural(total, "archivo nuevo", "archivos nuevos")} en ${plural(carpetas.length, "carpeta", "carpetas")}`;
  const TOPE = 40;
  const filas = carpetas.slice(0, TOPE).map((c) => {
    const quienes = c.quienes.length
      ? ` <span style="color:#666">· ${escaparHtml(c.quienes.slice(0, 3).join(", "))}${c.quienes.length > 3 ? " y más" : ""}</span>`
      : "";
    return `<li style="margin:4px 0"><b>${escaparHtml(c.nombre)}</b> — ${plural(c.archivos, "archivo", "archivos")}${quienes}</li>`;
  }).join("");
  const mas = carpetas.length > TOPE ? `<li style="margin:4px 0;color:#888">y ${carpetas.length - TOPE} carpetas más…</li>` : "";
  const html =
    `<div style="font-family:system-ui,Arial,sans-serif;font-size:15px;color:#111;line-height:1.5">` +
    `<h2 style="margin:0 0 8px">📥 Lo que llegó hoy al Drive</h2>` +
    `<p>${plural(total, "archivo nuevo", "archivos nuevos")} en ${plural(carpetas.length, "carpeta", "carpetas")}.</p>` +
    `<ul style="margin:8px 0 12px;padding-left:20px">${filas}${mas}</ul>` +
    `<p><a href="${appUrl}/oficina/drive" style="display:inline-block;background:#7c5cff;color:#fff;text-decoration:none;padding:9px 16px;border-radius:10px;font-weight:600">Abrir el Drive</a></p>` +
    `<p style="color:#888;font-size:13px">Este resumen llega una vez al día. El aviso al momento sigue en la campana de Maven.</p>` +
    `</div>`;
  return { subject, html };
}
