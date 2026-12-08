import type { TranslationKey } from "@/lib/i18n";
import { dinero, etiquetaDia, etiquetaPeriodo, horasHumanas, type Estado, type LineaPlanilla } from "@/lib/planilla";
import { descargarReciboPdf } from "@/lib/planillaDescargas";
import { textoDeParte, valorDeParte } from "@/components/hr/PiezasPlanilla";

type T = (k: TranslationKey, v?: Record<string, string | number>) => string;

/** El recibo de una persona en un período, en PDF: las mismas partes y el mismo total que se ven en pantalla. */
export function bajarRecibo(x: { linea: LineaPlanilla; desde: string; hasta: string; estado: Estado; pagada_fecha: string | null; pagada_nota: string | null }, t: T, idioma: string) {
  const l = x.linea, moneda = l.moneda ?? "";
  const anio = x.hasta.slice(0, 4);
  return descargarReciboPdf({
    titulo: t("hr.planilla.recibo"), persona: l.nombre,
    periodo: `${etiquetaPeriodo(x, idioma)} ${anio} · ${horasHumanas(l.horas_seg)}`,
    estado: x.estado === "pagada" && x.pagada_fecha
      ? t("hr.planilla.pagadaEl", { d: etiquetaDia(x.pagada_fecha, idioma, true) }) + (x.pagada_nota ? ` · ${x.pagada_nota}` : "")
      : t(`hr.planilla.estado.${x.estado}` as TranslationKey),
    partes: l.partes.map((p) => [textoDeParte(p, moneda, t, idioma), valorDeParte(p, moneda, idioma)]),
    total: [t("hr.planilla.totalFila"), l.total != null ? dinero(Number(l.total), moneda, idioma) : "—"],
    pie: t("hr.planilla.reciboPie"), archivo: `recibo-${x.desde}-${x.hasta}-${l.nombre.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}`,
  });
}
