import { Fragment, useMemo, useState } from "react";
import { FileText, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, PUNTO_LEYENDA, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { BOTON, ElegirPersonas, Fila, FILAS, MONEDAS, PANEL, Tramo } from "@/components/hr/PiezasPlanilla";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import { usePagoUnico, usePagos, usePlanilla, useSueldos, type AjustesPlanilla } from "@/hooks/usePlanilla";
import { agruparUnicos, dinero, etiquetaDia, etiquetaPeriodo, hoyBogota, horasHumanas, leerMonto, type PeriodoPagado } from "@/lib/planilla";
import { bajarRecibo } from "./recibo";
import { PagarPorHoras } from "./PorHoras";

// PLANILLA · PAGOS (08/12/2026): el registro de lo aprobado y lo pagado, y los pagos
// únicos (bono, viáticos, reembolso). Maven NO mueve dinero: solo deja anotado.

export default function VistaPagos({ ajustes }: { ajustes: AjustesPlanilla }) {
  const { t, language } = useLanguage();
  const pagos = usePagos(true);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [unico, setUnico] = useState(false);
  const grupos = useMemo(() => agruparUnicos(pagos.data?.unicos ?? []), [pagos.data]);

  if (pagos.isLoading) return <CargandoAjuste />;
  if (pagos.isError || !pagos.data) return <FalloAjuste texto={t("hr.planilla.p.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void pagos.refetch()} />;

  const periodos = pagos.data.periodos;
  const sinPagar = periodos.filter((p) => p.estado !== "pagada");
  const casillas: Casilla[] = [
    { k: "pagados", etq: t("hr.planilla.p.pagados"), valor: String(periodos.length - sinPagar.length), sub: t("hr.planilla.p.periodos") },
    { k: "sin", etq: t("hr.planilla.p.sinMarcar"), valor: String(sinPagar.length), sub: t("hr.planilla.p.periodos"), punto: sinPagar.length > 0 ? PUNTO_LEYENDA.sinCamara : null },
    { k: "unicos", etq: t("hr.planilla.p.unicos"), valor: String(grupos.length), sub: t("hr.planilla.p.anotados") },
  ];
  const totales = (p: PeriodoPagado) => p.totales.map((x) => dinero(Number(x.total), x.moneda, language)).join(" · ") || "—";

  return (
    <>
      <FranjaNumeros etiqueta={t("hr.planilla.v.pagos")} casillas={casillas} />
      <Tramo titulo={t("hr.planilla.p.registro")} derecha={ajustes.puedo_aprobar && !unico && (
        <Button variant="outline" size="sm" className={BOTON} onClick={() => setUnico(true)}><Plus className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.p.unico")}</Button>
      )}>
        {unico && <FormularioUnico monedaBase={ajustes.moneda} onCerrar={() => setUnico(false)} />}
        {periodos.length === 0 && grupos.length === 0 ? <VacioArgos>{t("hr.planilla.p.vacio")}</VacioArgos> : (
          <div className={cn(PANEL, FILAS)}>
            {periodos.map((p) => {
              const k = `${p.desde}|${p.hasta}`;
              return (
                <Fragment key={k}>
                  <Fila sinCara nombre={`${etiquetaPeriodo(p, language)} ${p.hasta.slice(0, 4)}`} abierta={abierto === k} onClick={() => setAbierto(abierto === k ? null : k)}
                    sub={[t("hr.planilla.personas", { n: p.personas }), p.estado === "congelada" && (p.pagadas ?? 0) > 0 ? t("hr.planilla.h.vanPagadas", { a: p.pagadas ?? 0, b: p.personas }) : null, p.pagada_nota, p.por ? t("hr.planilla.p.loMarco", { q: p.por }) : null].filter(Boolean).join(" · ")}
                    medio={<span className="text-sm font-semibold tabular-nums">{totales(p)}</span>}
                    derecha={<AvanceFila arriba={t(`hr.planilla.estado.${p.estado}` as TranslationKey)} abajo={p.pagada_fecha ? etiquetaDia(p.pagada_fecha, language) : t("hr.planilla.p.porPagar")} tono={p.estado === "pagada" ? PASTILLA.trabajo : PASTILLA.sinCamara} />} />
                  {abierto === k && <DetallePeriodo p={p} />}
                </Fragment>
              );
            })}
            {grupos.map((g) => (
              <Fila key={g.clave} sinCara nombre={g.nota}
                sub={`${t("hr.planilla.p.pagoUnico")} · ${g.personas.join(", ")}${g.por ? ` · ${t("hr.planilla.p.loAnoto", { q: g.por })}` : ""}`}
                medio={<span className="text-sm font-semibold tabular-nums">{dinero(g.total, g.moneda, language)}</span>}
                derecha={<AvanceFila arriba={t("hr.planilla.p.anotado")} abajo={etiquetaDia(g.fecha, language)} tono={PASTILLA.neutro} />} />
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("hr.planilla.p.nota")}</p>
      </Tramo>
      <PagarPorHoras ajustes={ajustes} pagos={pagos.data.por_horas} />
    </>
  );
}

/** Al abrir un período del registro: cada persona con su total y su recibo. */
function DetallePeriodo({ p }: { p: PeriodoPagado }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const v = usePlanilla({ desde: p.desde, hasta: p.hasta });
  if (v.isLoading) return <div className="bg-foreground/[0.02] px-4 py-3"><CargandoAjuste /></div>;
  if (v.isError || !v.data) return <div className="bg-foreground/[0.02] px-4 py-3"><FalloAjuste texto={t("hr.planilla.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void v.refetch()} /></div>;
  const conTotal = v.data.lineas.filter((l) => l.total != null);
  return (
    <ul className="divide-y divide-border/40 bg-foreground/[0.02] px-4">
      {conTotal.map((l) => (
        <li key={l.user_id} className="flex items-center gap-4 py-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{l.nombre}</span>
          <span className="hidden text-xs tabular-nums text-muted-foreground sm:block">{horasHumanas(l.horas_seg)}</span>
          <span className="w-36 text-right font-medium tabular-nums">{dinero(Number(l.total), l.moneda ?? "", language)}</span>
          <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.bajarRecibo")} title={t("hr.planilla.bajarRecibo")}
            onClick={() => void bajarRecibo({ ...p, linea: l }, t, language).catch((e) => toast({ title: t("hr.planilla.noSeBajo"), description: mensajeAmigable(e), variant: "destructive" }))}>
            <FileText className="h-4 w-4" />
          </button>
        </li>
      ))}
      {conTotal.length === 0 && <li className="py-3 text-sm text-muted-foreground">{t("hr.planilla.nadie")}</li>}
    </ul>
  );
}

function FormularioUnico({ monedaBase, onCerrar }: { monedaBase: string; onCerrar: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const gente = useSueldos(true);
  const poner = usePagoUnico();
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState(monedaBase);
  const [fecha, setFecha] = useState(hoyBogota());
  const [nota, setNota] = useState("");
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const valor = leerMonto(monto);
  const monedas = MONEDAS.includes(moneda) ? MONEDAS : [moneda, ...MONEDAS];
  const ok = valor != null && valor > 0 && !!fecha && nota.trim().length > 0 && elegidas.size > 0;
  const guardar = () => {
    if (!ok) return;
    poner.mutate({ uids: [...elegidas], monto: valor!, moneda, fecha, nota }, {
      onSuccess: () => { toast({ title: t("hr.planilla.p.unicoGuardado", { n: elegidas.size }) }); onCerrar(); },
      onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  const campo = "flex flex-col gap-1 text-xs text-muted-foreground";
  return (
    <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
      <div>
        <div className="text-sm font-semibold">{t("hr.planilla.p.unico")}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("hr.planilla.p.unicoNota")}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className={campo}>{t("hr.planilla.p.montoPersona")}
          <input className={cn(CAMPO_AJUSTE, "w-36 tabular-nums")} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="30,00" aria-invalid={monto !== "" && valor == null} />
        </label>
        <label className={campo}>{t("hr.planilla.moneda")}
          <select className={SELECTOR_AJUSTE} value={moneda} onChange={(e) => setMoneda(e.target.value)}>{monedas.map((m) => <option key={m} value={m}>{m}</option>)}</select>
        </label>
        <label className={campo}>{t("hr.planilla.fechaPago")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className={cn(campo, "min-w-[14rem] flex-1")}>{t("hr.planilla.p.notaUnico")}
          <input className={CAMPO_AJUSTE} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder={t("hr.planilla.p.notaUnicoEj")} />
        </label>
      </div>
      <div className={campo}>{t("hr.planilla.paraQuien")}
        {gente.isLoading ? <CargandoAjuste /> : (
          <ElegirPersonas elegidas={elegidas} onCambio={setElegidas}
            gente={(gente.data ?? []).map((g) => ({ user_id: g.user_id, nombre: g.nombre, posicion: g.posicion, nota: g.soy_yo ? t("hr.planilla.tu") : undefined }))} />
        )}
      </div>
      <div className="flex gap-2">
        <Button size="sm" className={BOTON} disabled={!ok || poner.isPending} onClick={guardar}>{poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("hr.planilla.p.anotar")}</Button>
        <Button variant="ghost" size="sm" className={BOTON} onClick={onCerrar}>{t("common.cancel")}</Button>
      </div>
    </div>
  );
}
