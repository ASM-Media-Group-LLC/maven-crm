import { Download, Lock, Wallet } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { CargandoAjuste, FalloAjuste } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { PASTILLA } from "@/components/hr/PiezasShift";
import { FILAS, PagoCorto, PANEL, PartesDeLinea, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { useMiPago, usePuedoMiPago } from "@/hooks/usePlanilla";
import { dinero, etiquetaDia, etiquetaPeriodo, horasHumanas } from "@/lib/planilla";
import { bajarRecibo } from "./planilla/recibo";

// MI PAGO (08/12/2026): cada persona ve lo suyo y nada más — su sueldo, lo que lleva
// en el período que corre (en vivo, con las horas que ya cuenta Maven) y sus recibos.
// Es opción de la Posición (N:planilla.mia), apagada en todas. Aquí no se marca nada.

export default function MiPago() {
  const { t } = useLanguage();
  const puedo = usePuedoMiPago();
  return (
    <Page>
      <PageHeader icon={<Wallet className="h-5 w-5" />} title={t("hr.miPago.titulo")} subtitle={t("hr.miPago.sub")} />
      {puedo.isLoading ? <CargandoAjuste /> : puedo.data ? <Contenido /> : (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground"><Lock className="h-4 w-4 shrink-0" />{t("hr.miPago.sinPermiso")}</div>
      )}
    </Page>
  );
}

/** El marcador de la derecha, ancho: cabe «$1.800.000 COP» sin cortarse. */
function Monto({ valor, abajo, tono }: { valor: string; abajo: string; tono: string }) {
  return (
    <span className="flex w-44 shrink-0 flex-col items-end gap-1 text-right tabular-nums leading-tight">
      <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold", tono)}>{valor}</span>
      <span className="h-4 whitespace-nowrap text-[11px] leading-4 text-muted-foreground">{abajo}</span>
    </span>
  );
}

function Contenido() {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const mio = useMiPago(true);
  if (mio.isLoading) return <CargandoAjuste />;
  if (mio.isError || !mio.data) return <FalloAjuste texto={t("hr.miPago.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void mio.refetch()} />;
  const { sueldo, actual, recibos, unicos, por_horas } = mio.data;
  const l = actual.linea;
  const periodo = etiquetaPeriodo(actual, language);
  const casillas: Casilla[] = [
    { k: "ganado", etq: t("hr.miPago.llevas"), valor: l?.total != null && l.moneda ? dinero(Number(l.total), l.moneda, language).replace(` ${l.moneda}`, "") : "—", sub: `${l?.moneda ?? ""} · ${periodo}`.replace(/^ · /, "") },
    { k: "horas", etq: t("hr.planilla.horas"), valor: horasHumanas(l?.horas_seg ?? 0), sub: t((l?.dias ?? 0) === 1 ? "hr.planilla.dia" : "hr.planilla.dias", { n: l?.dias ?? 0 }) },
    { k: "extra", etq: t("hr.planilla.col.extra"), valor: horasHumanas(l?.extra_seg ?? 0), sub: periodo },
    { k: "tardes", etq: t("hr.planilla.col.tardes"), valor: String(l?.tardes ?? 0), sub: t((l?.faltas ?? 0) === 1 ? "hr.planilla.falta" : "hr.planilla.faltas", { n: l?.faltas ?? 0 }) },
  ];
  return (
    <div className="mt-2 flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{sueldo ? <><PagoCorto l={sueldo} /> · {t("hr.planilla.valeDesde", { d: etiquetaDia(sueldo.desde, language, true) })}</> : t("hr.miPago.sinSueldo")}</p>
      <FranjaNumeros etiqueta={t("hr.miPago.titulo")} casillas={casillas} />
      <Tramo titulo={t("hr.miPago.estePeriodo", { p: periodo })}>
        <div className={cn(PANEL, "px-4 py-3")}>
          {l ? <PartesDeLinea l={l} vacio={l.falta ? t(`hr.planilla.fl.${l.falta}` as TranslationKey) : undefined} /> : <p className="text-sm text-muted-foreground">{t("hr.planilla.sinHoras")}</p>}
        </div>
        <p className="text-xs text-muted-foreground">{t("hr.miPago.enVivo")}</p>
      </Tramo>
      <Tramo titulo={t("hr.miPago.recibos")}>
        {recibos.length === 0 && unicos.length === 0 && por_horas.length === 0 ? <VacioArgos>{t("hr.miPago.sinRecibos")}</VacioArgos> : (
          <ul className={cn(PANEL, FILAS)}>
            {recibos.map((r) => (
              <li key={r.desde} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{etiquetaPeriodo(r, language)} {r.hasta.slice(0, 4)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{horasHumanas(r.linea.horas_seg)}{r.pagada_nota ? ` · ${r.pagada_nota}` : ""}</span>
                </span>
                <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.bajarRecibo")} title={t("hr.planilla.bajarRecibo")}
                  onClick={() => void bajarRecibo(r, t, language).catch((e) => toast({ title: t("hr.planilla.noSeBajo"), description: mensajeAmigable(e), variant: "destructive" }))}>
                  <Download className="h-4 w-4" />
                </button>
                <Monto valor={dinero(Number(r.linea.total), r.linea.moneda ?? "", language)} tono={r.estado === "pagada" ? PASTILLA.trabajo : PASTILLA.neutro}
                  abajo={r.estado === "pagada" && r.pagada_fecha ? t("hr.planilla.pagadaEl", { d: etiquetaDia(r.pagada_fecha, language) }) : t("hr.planilla.p.porPagar")} />
              </li>
            ))}
            {por_horas.map((h) => (
              <li key={h.id} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{etiquetaDia(h.desde, language)} – {etiquetaDia(h.hasta, language, true)}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t("hr.planilla.h.pagoPorHoras")} · {horasHumanas(h.horas_seg)}{h.nota ? ` · ${h.nota}` : ""}</span>
                </span>
                <Monto valor={dinero(Number(h.total), h.moneda, language)} abajo={t("hr.planilla.pagadaEl", { d: etiquetaDia(h.fecha, language) })} tono={PASTILLA.trabajo} />
              </li>
            ))}
            {unicos.map((u) => (
              <li key={u.id} className="flex min-h-[52px] items-center gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{u.nota}</span>
                  <span className="block truncate text-xs text-muted-foreground">{t("hr.planilla.p.pagoUnico")}</span>
                </span>
                <Monto valor={dinero(Number(u.monto), u.moneda, language)} abajo={etiquetaDia(u.fecha, language, true)} tono={PASTILLA.neutro} />
              </li>
            ))}
          </ul>
        )}
      </Tramo>
      <p className="text-xs text-muted-foreground">{t("hr.miPago.pie")}</p>
    </div>
  );
}
