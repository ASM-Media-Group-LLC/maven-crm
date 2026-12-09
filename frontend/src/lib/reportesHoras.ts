// REPORTES DE HORAS (planilla, pieza 5; copiado de Hubstaff, docs/horarios-y-horas.md §23).
// El armado de las tablas vive junto a la función que las envía por correo (así el
// archivo que llega es el mismo que se ve). Aquí: los rangos con nombre y los archivos.
import { diaDespues, periodoAnterior, periodoDe, type Frecuencia, type Periodo } from "@/lib/planilla";
import { aMatriz, nombreDeArchivo, type TablaReporte, type TipoReporte } from "../../../supabase/functions/reportes-enviar/tabla";

export * from "../../../supabase/functions/reportes-enviar/tabla";
export { correosValidos } from "../../../supabase/functions/reportes-enviar/correo";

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
    body: t.filas.map((f) => f.celdas.map((c) => c.t)),
    foot: t.totales ? [t.totales.map((c) => c.t)] : undefined,
    styles: { fontSize: t.columnas.length > 12 ? 6 : 8, cellPadding: 3 },
    headStyles: { fillColor: [40, 40, 40] }, footStyles: { fillColor: [235, 235, 235], textColor: 20 },
    didParseCell: (d) => { if (d.section === "body" && t.filas[d.row.index]?.grupo) d.cell.styles.fontStyle = "bold"; },
  });
  doc.save(`${nombreDeArchivo(tipo, p.desde, p.hasta)}.pdf`);
}
