// REPORTES DE HORAS (planilla, pieza 5; copiado de Hubstaff, docs/horarios-y-horas.md §23).
// El armado de las tablas (reporteTabla.ts) es una copia exacta del de la función que
// las envía por correo (supabase/functions/reportes-enviar/tabla.ts): una prueba cuida
// que sigan iguales. Aquí: los rangos con nombre y los archivos.
import { diaDespues, periodoAnterior, periodoDe, type Frecuencia, type Periodo } from "@/lib/planilla";
import { aMatriz, nombreDeArchivo, paraPdf, type TablaReporte, type TipoReporte } from "@/lib/reporteTabla";

export * from "@/lib/reporteTabla";

export type RangoNombre = "ayer" | "esta_semana" | "semana_pasada" | "este_mes" | "mes_pasado" | "periodo_pasado";
export const RANGOS: RangoNombre[] = ["esta_semana", "semana_pasada", "este_mes", "mes_pasado", "periodo_pasado", "ayer"];
export const MAX_DIAS = 93;

/** De qué día a qué día va un rango con nombre, visto desde hoy. Igual que la base (reporte_rango). */
export function rangoDe(nombre: RangoNombre, hoy: string, frecuencia: Frecuencia): Periodo {
  const semana = periodoDe(hoy, "semanal"), mes = periodoDe(hoy, "mensual");
  switch (nombre) {
    case "ayer": return { desde: diaDespues(hoy, -1), hasta: diaDespues(hoy, -1) };
    case "esta_semana": return { desde: semana.desde, hasta: hoy };
    case "semana_pasada": return periodoAnterior(semana, "semanal");
    case "este_mes": return { desde: mes.desde, hasta: hoy };
    case "mes_pasado": return periodoAnterior(mes, "mensual");
    default: return periodoAnterior(periodoDe(hoy, frecuencia), frecuencia);
  }
}
/** Cuántos días tiene un rango (los dos extremos cuentan); 0 si está al revés. */
export function diasDe(p: Periodo): number {
  const n = (Date.parse(`${p.hasta}T00:00:00Z`) - Date.parse(`${p.desde}T00:00:00Z`)) / 86_400_000 + 1;
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
export const rangoValido = (p: Periodo) => { const n = diasDe(p); return n >= 1 && n <= MAX_DIAS; };

function bajar(nombre: string, contenido: BlobPart, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
// ── Todos los formatos (RR. HH., 09/12/2026: «en todos los formatos posibles») ─────
export type FormatoArchivo = "xlsx" | "xls" | "ods" | "csv" | "csv_pc" | "tsv" | "json" | "html" | "pdf";
/** En el orden del menú «Exportar». */
export const FORMATOS: FormatoArchivo[] = ["xlsx", "csv", "csv_pc", "pdf", "xls", "ods", "tsv", "json", "html"];

const celdaTexto = (v: string | number, sep: string) => {
  const s = String(v);
  // Una celda que empieza con = + - @ no debe ejecutarse como fórmula al abrirla.
  const seguro = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return seguro.includes(sep) || /["\n\r]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};
/** Texto separado: coma (CSV), punto y coma con coma decimal (Excel en español) o tabulación. */
export function aTextoSeparado(t: TablaReporte, sep: "," | ";" | "\t", comaDecimal = false): string {
  const linea = (l: Array<string | number>) => l.map((v) => celdaTexto(typeof v === "number" && comaDecimal ? String(v).replace(".", ",") : v, sep)).join(sep);
  return "\uFEFF" + aMatriz(t).map(linea).join("\r\n") + "\r\n";
}
/** Una fila por objeto, con el nombre de cada columna; las horas como número. */
export function aJson(t: TablaReporte, tipo: TipoReporte, p: Periodo): string {
  const [cab, ...filas] = aMatriz(t);
  const grupos = t.filas.map((f) => !!f.grupo);
  return JSON.stringify({
    reporte: tipo, desde: p.desde, hasta: p.hasta, columnas: cab,
    filas: filas.map((l, i) => ({ ...(i < grupos.length ? { grupo: grupos[i] } : { total: true }), ...Object.fromEntries(l.map((v, j) => [String(cab[j]), v])) })),
  }, null, 2);
}
const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/[<]/g, "&lt;").replace(/[>]/g, "&gt;").replace(/"/g, "&quot;");
/** Una página web con la tabla (se abre en cualquier navegador o se pega en Word). */
export function aHtml(t: TablaReporte, titulo: string, rango: string): string {
  const fila = (cs: Array<{ t: string }>, etq: "td" | "th", negrita = false) =>
    `<tr${negrita ? ' style="font-weight:600"' : ""}>${cs.map((c, i) => `<${etq} style="text-align:${i === 0 || !t.columnas[i]?.num ? "left" : "right"}">${escapar(c.t)}</${etq}>`).join("")}</tr>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapar(titulo)}</title>`
    + `<style>body{font-family:system-ui,Arial,sans-serif;font-size:13px;margin:24px}table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 8px;white-space:nowrap}th{background:#f2f2f2}</style></head><body>`
    + `<h2>${escapar(titulo)}</h2><p>${escapar(rango)}</p><table><thead>${fila(t.columnas.map((c) => ({ t: c.etq })), "th")}</thead><tbody>`
    + t.filas.map((f) => fila(f.celdas, "td", !!f.grupo)).join("")
    + (t.totales ? fila(t.totales, "td", true) : "") + `</tbody></table></body></html>`;
}

/** Baja la tabla en el formato elegido. */
export async function bajarEn(formato: FormatoArchivo, t: TablaReporte, tipo: TipoReporte, p: Periodo, titulo: string, rango: string) {
  const base = nombreDeArchivo(tipo, p.desde, p.hasta);
  switch (formato) {
    case "csv": return bajar(`${base}.csv`, aTextoSeparado(t, ","), "text/csv;charset=utf-8");
    case "csv_pc": return bajar(`${base}.csv`, aTextoSeparado(t, ";", true), "text/csv;charset=utf-8");
    case "tsv": return bajar(`${base}.tsv`, aTextoSeparado(t, "\t"), "text/tab-separated-values;charset=utf-8");
    case "json": return bajar(`${base}.json`, aJson(t, tipo, p), "application/json;charset=utf-8");
    case "html": return bajar(`${base}.html`, aHtml(t, titulo, rango), "text/html;charset=utf-8");
    case "pdf": return bajarPdf(t, tipo, p, titulo, rango);
    default: {
      const XLSX = await import("xlsx");
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(aMatriz(t)), "Reporte");
      XLSX.writeFile(libro, `${base}.${formato}`, { bookType: formato });
    }
  }
}

export function bajarCsv(csv: string, tipo: TipoReporte, p: Periodo) {
  bajar(`${nombreDeArchivo(tipo, p.desde, p.hasta)}.csv`, csv, "text/csv;charset=utf-8");
}
export async function bajarExcel(t: TablaReporte, tipo: TipoReporte, p: Periodo) {
  const XLSX = await import("xlsx");
  const hoja = XLSX.utils.aoa_to_sheet(aMatriz(t));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Reporte");
  XLSX.writeFile(libro, `${nombreDeArchivo(tipo, p.desde, p.hasta)}.xlsx`);
}
export async function bajarPdf(t: TablaReporte, tipo: TipoReporte, p: Periodo, titulo: string, rango: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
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
  doc.save(`${nombreDeArchivo(tipo, p.desde, p.hasta)}.pdf`);
}
