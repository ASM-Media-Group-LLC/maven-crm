// PLANILLA · descargas (08/12/2026). Los textos llegan ya traducidos desde la pantalla
// (aquí no se escribe ninguna palabra): este archivo solo arma el Excel o el PDF.
// Las librerías se cargan al momento de descargar, no al abrir la página.

import { paraPdf } from "@/lib/reporteTabla";

export type CeldaDescarga = string | number;

export async function descargarExcel(archivo: string, hoja: string, filas: Array<Record<string, CeldaDescarga>>) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(filas);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, hoja.slice(0, 31));
  XLSX.writeFile(wb, `${archivo}.xlsx`);
}

export interface TablaPdf { titulo: string; sub: string; cabezas: string[]; filas: string[][]; pie?: string; archivo: string }

/** Una tabla en hoja horizontal (la planilla del período entera). */
export async function descargarTablaPdf(x: TablaPdf) {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text(paraPdf(x.titulo), 14, 16);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90); doc.text(paraPdf(x.sub), 14, 23);
  autoTable(doc, {
    startY: 29, head: [x.cabezas.map(paraPdf)], body: x.filas.map((f) => f.map(paraPdf)), styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [40, 40, 40] }, columnStyles: { [x.cabezas.length - 1]: { halign: "right", fontStyle: "bold" } },
  });
  if (x.pie) {
    const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40) + 8;
    doc.setFontSize(8); doc.setTextColor(120); doc.text(paraPdf(x.pie), 14, y);
  }
  doc.save(`${x.archivo}.pdf`);
}

export interface ReciboPdf {
  titulo: string; persona: string; periodo: string; estado: string;
  /** [qué, cuánto] — la última fila es el total. */
  partes: Array<[string, string]>; total: [string, string]; pie: string; archivo: string;
}

/** El recibo de una persona en un período: sus partes y el total. */
export async function descargarReciboPdf(x: ReciboPdf) {
  const { default: jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF();
  doc.setFont("helvetica", "bold"); doc.setFontSize(16); doc.text(paraPdf(x.titulo), 14, 18);
  doc.setFontSize(12); doc.text(paraPdf(x.persona), 14, 28);
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90);
  doc.text(paraPdf(x.periodo), 14, 34); doc.text(paraPdf(x.estado), 14, 40);
  autoTable(doc, {
    startY: 46, body: x.partes.map((f) => f.map(paraPdf)), foot: [x.total.map(paraPdf)], theme: "plain", styles: { fontSize: 10, cellPadding: 2.5 },
    columnStyles: { 1: { halign: "right" } }, footStyles: { fontStyle: "bold", halign: "right", lineWidth: { top: 0.3 }, lineColor: [60, 60, 60] },
    didParseCell: (d) => { if (d.section === "foot" && d.column.index === 0) d.cell.styles.halign = "left"; },
  });
  const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60) + 10;
  doc.setFontSize(8); doc.setTextColor(120); doc.text(paraPdf(x.pie), 14, y, { maxWidth: 180 });
  doc.save(`${x.archivo}.pdf`);
}
