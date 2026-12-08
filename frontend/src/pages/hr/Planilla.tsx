import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, Lock, Pencil, Undo2, Wallet } from "lucide-react";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar";
import { CAMPO_AJUSTE, CargandoAjuste, FalloAjuste, SELECTOR_AJUSTE } from "@/components/ajustes/PiezasAjustes";
import { BOTON_ICONO, FranjaNumeros, Pildora, PUNTO_LEYENDA, VacioArgos, type Casilla } from "@/components/hr/PiezasArgos";
import { AvanceFila, PASTILLA } from "@/components/hr/PiezasShift";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { mensajeAmigable } from "@/lib/mensajeAmigable";
import { cn } from "@/lib/utils";
import type { TranslationKey } from "@/lib/i18n";
import {
  useAjustesPlanilla, useAvanzarPlanilla, usePlanilla, usePonerAjustesPlanilla, usePonerSueldo, useSueldos,
  type AjustesPlanilla, type SueldoPersona,
} from "@/hooks/usePlanilla";
import {
  PASOS, diaDespues, dinero, etiquetaDia, etiquetaPeriodo, frenoDelPaso, horasHumanas, hoyBogota, leerMonto, lineasQueFrenan,
  periodoAnterior, periodoDe, periodoSiguiente, siguientePaso, totalesPorMoneda,
  type Estado, type Frecuencia, type LineaPlanilla, type Periodo, type TipoSueldo,
} from "@/lib/planilla";

// PLANILLA (Alvaro, 08/12/2026, «Sí, constrúyela»; muestra aprobada en
// /harness.html?ver=horas&t=planilla). Parte 1: el período con sus cinco pasos
// (Abierta → En revisión → Aprobada → Congelada → Pagada) y el sueldo de cada persona
// con su historial. Las horas salen de lo que ya cuenta Maven (horas_dia); aquí no se
// corrige ninguna. Maven no mueve dinero: «Pagada» solo deja anotado que ya se pagó.
// Quién entra lo decide la Posición (N:planilla.gestionar / N:planilla.aprobar).

type Vista = "periodo" | "sueldos";
const MONEDAS = ["USD", "COP", "MXN", "EUR", "PEN", "CLP", "ARS"];
const FRECUENCIAS: Frecuencia[] = ["semanal", "quincenal", "mensual"];
const TONO_ESTADO: Record<Estado, string> = {
  abierta: PASTILLA.sinCamara, revision: PASTILLA.neutro, aprobada: PASTILLA.trabajo, congelada: PASTILLA.trabajo, pagada: PASTILLA.trabajo,
};
const PANEL = "overflow-hidden rounded-card border border-border/80 dark:border-border/40";
const BOTON = "h-8 rounded-full px-3 text-xs";

export default function Planilla() {
  const { t } = useLanguage();
  const ajustes = useAjustesPlanilla();
  const [vista, setVista] = useState<Vista>("periodo");
  return (
    <Page>
      <PageHeader icon={<Wallet className="h-5 w-5" />} title={t("hr.planilla.titulo")} subtitle={t("hr.planilla.sub")} />
      {ajustes.isLoading ? (
        <CargandoAjuste />
      ) : ajustes.isError ? (
        <FalloAjuste texto={t("hr.planilla.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void ajustes.refetch()} />
      ) : !ajustes.data?.puedo_gestionar ? (
        <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 shrink-0" />
          {t("hr.planilla.sinPermiso")}
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-4">
          <Pildora<Vista> etiqueta={t("hr.planilla.titulo")} valor={vista} onCambio={setVista}
            fichas={[{ k: "periodo", etq: t("hr.planilla.v.periodo") }, { k: "sueldos", etq: t("hr.planilla.v.sueldos") }]} />
          {vista === "periodo" ? <VistaPeriodo ajustes={ajustes.data} irASueldos={() => setVista("sueldos")} /> : <VistaSueldos ajustes={ajustes.data} />}
        </div>
      )}
    </Page>
  );
}

function Chip({ children, tono = PASTILLA.neutro }: { children: ReactNode; tono?: string }) {
  return <span className={cn("whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", tono)}>{children}</span>;
}

/** Una fila de persona: cara, nombre y línea chica; lo del medio; lo de la derecha. Se abre hacia abajo. */
function Fila({ nombre, avatar, sub, medio, derecha, abierta, onClick }: {
  nombre: string; avatar?: string | null; sub: ReactNode; medio?: ReactNode; derecha?: ReactNode; abierta: boolean; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} aria-expanded={abierta}
      className="flex min-h-[64px] w-full items-center gap-4 px-4 py-2.5 text-left transition-colors hover:bg-foreground/[0.025]">
      <span className="flex w-48 min-w-0 shrink-0 items-center gap-3 xl:w-64">
        <UserAvatar name={nombre} src={avatar ?? undefined} size="md" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{nombre}</span>
          <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        </span>
      </span>
      <span className="min-w-0 flex-1">{medio}</span>
      {derecha}
      <ChevronRight className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", abierta && "rotate-90")} />
    </button>
  );
}

// ── Período ──────────────────────────────────────────────────────────────────
function VistaPeriodo({ ajustes, irASueldos }: { ajustes: AjustesPlanilla; irASueldos: () => void }) {
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDe(hoyBogota(), ajustes.frecuencia));
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pagando, setPagando] = useState(false);
  const [fecha, setFecha] = useState(hoyBogota());
  const [nota, setNota] = useState("");
  const planilla = usePlanilla(periodo);
  const avanzar = useAvanzarPlanilla();
  const ponerAjustes = usePonerAjustesPlanilla();
  const puedo = { gestionar: ajustes.puedo_gestionar, aprobar: ajustes.puedo_aprobar };
  const v = planilla.data;

  const dar = (a: Estado, extra?: { fecha: string; nota: string }) => avanzar.mutate({ periodo, a, ...extra }, {
    onSuccess: () => { setPagando(false); toast({ title: t(`hr.planilla.hecho.${a}` as TranslationKey) }); },
    onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  });
  const cambiarFrecuencia = (f: Frecuencia) => ponerAjustes.mutate({ frecuencia: f, dias_revision: ajustes.dias_revision, moneda: ajustes.moneda }, {
    onSuccess: () => setPeriodo(periodoDe(hoyBogota(), f)),
    onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
  });

  const sig = v ? siguientePaso(v.estado) : null;
  const freno = v ? frenoDelPaso(v, puedo) : null;
  const totales = useMemo(() => totalesPorMoneda(v?.lineas ?? []), [v]);
  const frenan = useMemo(() => lineasQueFrenan(v?.lineas ?? []), [v]);
  const horas = useMemo(() => (v?.lineas ?? []).reduce((s, l) => s + l.horas_seg, 0), [v]);
  const paso = v ? PASOS.indexOf(v.estado) + 1 : 1;

  const casillas: Casilla[] = [
    ...totales.map((x) => ({ k: `total-${x.moneda}`, etq: t("hr.planilla.total", { m: x.moneda }), valor: dinero(x.total, x.moneda, language).replace(` ${x.moneda}`, ""), sub: t("hr.planilla.personas", { n: x.personas }) })),
    { k: "horas", etq: t("hr.planilla.horas"), valor: horasHumanas(horas), sub: t("hr.planilla.personas", { n: (v?.lineas ?? []).filter((l) => l.horas_seg > 0).length }) },
    { k: "faltan", etq: t("hr.planilla.faltanDatos"), valor: String(frenan.length), sub: t("hr.planilla.sinSueldoCorto"), punto: frenan.length > 0 ? PUNTO_LEYENDA.aviso : null, onClick: frenan.length > 0 ? irASueldos : undefined },
  ];

  return (
    <>
      {/* Una sola línea: período a la izquierda; estado y el paso siguiente a la derecha. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.anterior")} title={t("hr.planilla.anterior")} onClick={() => { setPeriodo(periodoAnterior(periodo, ajustes.frecuencia)); setPagando(false); }}><ChevronLeft className="h-4 w-4" /></button>
          <span className="px-1.5 text-base font-semibold tabular-nums">{etiquetaPeriodo(periodo, language)}</span>
          <button type="button" className={BOTON_ICONO} aria-label={t("hr.planilla.siguiente")} title={t("hr.planilla.siguiente")} onClick={() => { setPeriodo(periodoSiguiente(periodo, ajustes.frecuencia)); setPagando(false); }}><ChevronRight className="h-4 w-4" /></button>
        </div>
        {v && (
          <>
            <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold", TONO_ESTADO[v.estado])} title={PASOS.map((p) => t(`hr.planilla.estado.${p}` as TranslationKey)).join(" → ")}>
              {v.estado === "congelada" && <Lock className="h-3 w-3" />}{v.estado === "pagada" && <Check className="h-3 w-3" />}
              {t(`hr.planilla.estado.${v.estado}` as TranslationKey)} · {t("hr.planilla.paso", { a: paso, b: PASOS.length })}
            </span>
            <span className="text-xs text-muted-foreground">
              {v.estado === "pagada" && v.pagada_fecha
                ? t("hr.planilla.pagadaEl", { d: etiquetaDia(v.pagada_fecha, language) }) + (v.pagada_nota ? ` · ${v.pagada_nota}` : "")
                : t("hr.planilla.cierra", { a: etiquetaDia(periodo.hasta, language), b: etiquetaDia(diaDespues(periodo.hasta, ajustes.dias_revision), language) })}
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              {v.estado === "revision" && (
                <Button variant="ghost" size="sm" className={BOTON} disabled={avanzar.isPending} onClick={() => dar("abierta")}><Undo2 className="mr-1.5 h-3.5 w-3.5" />{t("hr.planilla.devolver")}</Button>
              )}
              {sig && (
                <Button size="sm" className={BOTON} disabled={freno != null || avanzar.isPending}
                  onClick={() => (sig.conFecha ? setPagando(true) : dar(sig.a))}>
                  {avanzar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t(`hr.planilla.dar.${sig.a}` as TranslationKey)}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {v && freno && <p className="-mt-2 text-xs text-muted-foreground">{t(`hr.planilla.freno.${freno}` as TranslationKey, { n: frenan.length })}</p>}

      {pagando && v?.estado === "congelada" && (
        <div className={cn(PANEL, "flex flex-col gap-3 p-4")}>
          <div>
            <div className="text-sm font-semibold">{t("hr.planilla.dar.pagada")}</div>
            <p className="mt-0.5 text-xs text-muted-foreground">{t("hr.planilla.pagarNota")}</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.fechaPago")}
              <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </label>
            <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.notaPago")}
              <input className={CAMPO_AJUSTE} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder={t("hr.planilla.notaPagoEj")} />
            </label>
            <Button variant="ghost" size="sm" className={BOTON} onClick={() => setPagando(false)}>{t("common.cancel")}</Button>
            <Button size="sm" className={BOTON} disabled={!fecha || avanzar.isPending} onClick={() => dar("pagada", { fecha, nota })}>{t("hr.planilla.dar.pagada")}</Button>
          </div>
        </div>
      )}

      {planilla.isLoading ? <CargandoAjuste /> : planilla.isError || !v ? (
        <FalloAjuste texto={t("hr.planilla.error")} boton={t("hr.casos.reintentar")} onReintentar={() => void planilla.refetch()} />
      ) : (
        <>
          <FranjaNumeros etiqueta={t("hr.planilla.v.periodo")} casillas={casillas} />
          {v.lineas.length === 0 ? <VacioArgos icono={<Wallet />}>{t("hr.planilla.nadie")}</VacioArgos> : (
            <div className={cn(PANEL, "flex flex-col divide-y divide-border dark:divide-border/30")}>
              {v.lineas.map((l) => (
                <Fragment key={l.user_id}>
                  <Fila nombre={l.nombre} sub={<PagoCorto l={l} />} abierta={abierta === l.user_id} onClick={() => setAbierta(abierta === l.user_id ? null : l.user_id)}
                    medio={<Novedades l={l} />}
                    derecha={
                      <span className="flex w-32 shrink-0 flex-col items-end gap-1 text-right leading-tight">
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{l.total != null && l.moneda ? dinero(Number(l.total), l.moneda, language).replace(` ${l.moneda}`, "") : "—"}</span>
                        <span className="whitespace-nowrap text-[11px] text-muted-foreground">{l.moneda ?? ""}</span>
                      </span>
                    } />
                  {abierta === l.user_id && <Desglose l={l} irASueldos={irASueldos} />}
                </Fragment>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("hr.planilla.pie")}</p>
          {ajustes.puedo_aprobar && (
            <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              {t("hr.planilla.cadaCuanto")}
              <select className={cn(SELECTOR_AJUSTE, "h-8 text-xs")} value={ajustes.frecuencia} disabled={ponerAjustes.isPending} onChange={(e) => cambiarFrecuencia(e.target.value as Frecuencia)}>
                {FRECUENCIAS.map((f) => <option key={f} value={f}>{t(`hr.planilla.frec.${f}` as TranslationKey)}</option>)}
              </select>
            </label>
          )}
        </>
      )}
    </>
  );
}

function PagoCorto({ l }: { l: Pick<LineaPlanilla, "tipo" | "monto" | "moneda"> }) {
  const { t, language } = useLanguage();
  if (!l.tipo || l.monto == null || !l.moneda) return <>{t("hr.planilla.sinSueldo")}</>;
  return <>{l.tipo === "hora" ? t("hr.planilla.porHora", { m: dinero(Number(l.monto), l.moneda, language) }) : t("hr.planilla.fijo", { m: dinero(Number(l.monto), l.moneda, language) })}</>;
}

function Novedades({ l }: { l: LineaPlanilla }) {
  const { t } = useLanguage();
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{horasHumanas(l.horas_seg)} · {t(l.dias === 1 ? "hr.planilla.dia" : "hr.planilla.dias", { n: l.dias })}</span>
      <span className="flex min-w-0 flex-wrap gap-1">
        {l.tardes > 0 && <Chip tono={PASTILLA.sinCamara}>{t(l.tardes === 1 ? "hr.planilla.tarde" : "hr.planilla.tardes", { n: l.tardes })}</Chip>}
        {l.faltas > 0 && <Chip tono={PASTILLA.aviso}>{t(l.faltas === 1 ? "hr.planilla.falta" : "hr.planilla.faltas", { n: l.faltas })}</Chip>}
        {l.falta && <Chip tono={PASTILLA.aviso}>{t(`hr.planilla.f.${l.falta}` as TranslationKey)}</Chip>}
      </span>
    </span>
  );
}

function Desglose({ l, irASueldos }: { l: LineaPlanilla; irASueldos: () => void }) {
  const { t, language } = useLanguage();
  return (
    <div className="bg-foreground/[0.02] px-4 py-3">
      <div className="max-w-md text-sm sm:ml-12">
        {l.partes.length === 0 && <p className="text-muted-foreground">{t(l.falta ? `hr.planilla.fl.${l.falta}` as TranslationKey : "hr.planilla.sinHoras")}</p>}
        {l.partes.map((p, i) => (
          <div key={i} className="flex justify-between gap-6 py-1">
            <span className="text-muted-foreground">
              {p.que === "horas" ? t("hr.planilla.parteHoras", { h: horasHumanas(p.seg ?? 0), m: dinero(Number(p.tarifa ?? 0), l.moneda ?? "", language) }) : t("hr.planilla.parteFijo")}
            </span>
            <span className="tabular-nums">{dinero(Number(p.valor), l.moneda ?? "", language)}</span>
          </div>
        ))}
        {l.total != null && l.moneda && (
          <div className="mt-1 flex justify-between gap-6 border-t border-border/60 pt-2 font-semibold dark:border-border/30">
            <span>{t("hr.planilla.totalFila")}</span><span className="tabular-nums">{dinero(Number(l.total), l.moneda, language)}</span>
          </div>
        )}
        {l.falta && <Button variant="outline" size="sm" className={cn(BOTON, "mt-3")} onClick={irASueldos}>{t("hr.planilla.irSueldos")}</Button>}
      </div>
    </div>
  );
}

// ── Sueldos ──────────────────────────────────────────────────────────────────
function VistaSueldos({ ajustes }: { ajustes: AjustesPlanilla }) {
  const { t, language } = useLanguage();
  const lista = useSueldos(true);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState<string | null>(null);
  const [soloFaltan, setSoloFaltan] = useState(false);

  if (lista.isLoading) return <CargandoAjuste />;
  if (lista.isError || !lista.data) return <FalloAjuste texto={t("hr.planilla.errorSueldos")} boton={t("hr.casos.reintentar")} onReintentar={() => void lista.refetch()} />;

  const todas = lista.data;
  const sin = todas.filter((s) => s.tipo == null);
  const filas = soloFaltan ? sin : todas;
  const casillas: Casilla[] = [
    { k: "listas", etq: t("hr.planilla.listas"), valor: String(todas.length - sin.length), sub: t("hr.planilla.deN", { n: todas.length }) },
    { k: "faltan", etq: t("hr.planilla.faltanDatos"), valor: String(sin.length), sub: t("hr.planilla.sinSueldoCorto"), punto: sin.length > 0 ? PUNTO_LEYENDA.aviso : null, onClick: sin.length > 0 || soloFaltan ? () => setSoloFaltan((x) => !x) : undefined, elegida: soloFaltan },
    { k: "hora", etq: t("hr.planilla.tipo.hora"), valor: String(todas.filter((s) => s.tipo === "hora").length), sub: t("hr.planilla.personasCorto") },
    { k: "fijo", etq: t("hr.planilla.tipo.fijo"), valor: String(todas.filter((s) => s.tipo === "fijo").length), sub: t("hr.planilla.personasCorto") },
  ];

  return (
    <>
      <FranjaNumeros etiqueta={t("hr.planilla.v.sueldos")} casillas={casillas} />
      {filas.length === 0 ? <VacioArgos icono={<Wallet />}>{t(soloFaltan ? "hr.planilla.todosListos" : "hr.planilla.nadie")}</VacioArgos> : (
        <div className={cn(PANEL, "flex flex-col divide-y divide-border dark:divide-border/30")}>
          {filas.map((s) => (
            <Fragment key={s.user_id}>
              <Fila nombre={s.nombre} avatar={s.avatar_url} sub={s.posicion ?? t("hr.pausasEq.sinPosicion")} abierta={abierta === s.user_id}
                onClick={() => { setAbierta(abierta === s.user_id ? null : s.user_id); setCambiando(null); }}
                medio={<span className="text-xs text-muted-foreground">{s.tipo == null ? t("hr.planilla.noEntra") : <><PagoCorto l={s} /> · {t("hr.planilla.valeDesde", { d: etiquetaDia(s.desde ?? "", language, true) })}</>}</span>}
                derecha={s.tipo == null
                  ? <AvanceFila arriba={t("hr.planilla.faltanDatos")} abajo={t("hr.planilla.sinSueldoCorto")} tono={PASTILLA.aviso} />
                  : <AvanceFila arriba={t("hr.planilla.lista")} abajo={t(`hr.planilla.tipo.${s.tipo}` as TranslationKey)} tono={PASTILLA.trabajo} />} />
              {abierta === s.user_id && (
                <div className="bg-foreground/[0.02] px-4 py-3">
                  {cambiando === s.user_id
                    ? <FormularioSueldo s={s} monedaBase={ajustes.moneda} onCerrar={() => setCambiando(null)} />
                    : (
                      <>
                        <Historial s={s} />
                        <Button variant="outline" size="sm" className={cn(BOTON, "mt-3")} onClick={() => setCambiando(s.user_id)}>
                          <Pencil className="mr-1.5 h-3.5 w-3.5" />{t(s.tipo == null ? "hr.planilla.ponerSueldo" : "hr.planilla.cambiarSueldo")}
                        </Button>
                      </>
                    )}
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("hr.planilla.pieSueldos")}</p>
    </>
  );
}

function Historial({ s }: { s: SueldoPersona }) {
  const { t, language } = useLanguage();
  if (s.historial.length === 0) return <p className="text-sm text-muted-foreground">{t("hr.planilla.sinHistorial")}</p>;
  return (
    <ul className="flex flex-col divide-y divide-border/40 text-sm">
      {s.historial.map((h, i) => (
        <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <Chip tono={i === 0 ? PASTILLA.trabajo : PASTILLA.neutro}>{t(i === 0 ? "hr.planilla.ultimo" : "hr.planilla.anteriorSueldo")}</Chip>
          <span className="font-medium"><PagoCorto l={h} /></span>
          <span className="text-xs text-muted-foreground">{t("hr.planilla.valeDesde", { d: etiquetaDia(h.desde, language, true) })}{h.por ? ` · ${t("hr.planilla.loPuso", { q: h.por })}` : ""}</span>
          {h.nota && <span className="w-full text-xs text-muted-foreground sm:w-auto">«{h.nota}»</span>}
        </li>
      ))}
    </ul>
  );
}

function FormularioSueldo({ s, monedaBase, onCerrar }: { s: SueldoPersona; monedaBase: string; onCerrar: () => void }) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const poner = usePonerSueldo();
  const [tipo, setTipo] = useState<TipoSueldo>(s.tipo ?? "hora");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState(s.moneda ?? monedaBase);
  const [desde, setDesde] = useState(hoyBogota());
  const [nota, setNota] = useState("");
  const valor = leerMonto(monto);
  const monedas = MONEDAS.includes(moneda) ? MONEDAS : [moneda, ...MONEDAS];
  const guardar = () => {
    if (valor == null || valor <= 0 || !desde) return;
    poner.mutate({ uid: s.user_id, tipo, monto: valor, moneda, desde, nota }, {
      onSuccess: () => { toast({ title: t("hr.planilla.sueldoGuardado", { n: s.nombre }) }); onCerrar(); },
      onError: (e) => toast({ title: t("hr.planilla.noSePudo"), description: mensajeAmigable(e), variant: "destructive" }),
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="text-sm font-semibold">{t("hr.planilla.nuevoSueldo", { n: s.nombre })}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("hr.planilla.nuevoSueldoNota")}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.tipoPago")}
          <select className={SELECTOR_AJUSTE} value={tipo} onChange={(e) => setTipo(e.target.value as TipoSueldo)}>
            <option value="hora">{t("hr.planilla.tipo.hora")}</option>
            <option value="fijo">{t("hr.planilla.tipo.fijo")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t(tipo === "hora" ? "hr.planilla.cuantoHora" : "hr.planilla.cuantoMes")}
          <input className={cn(CAMPO_AJUSTE, "w-36 tabular-nums")} inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={tipo === "hora" ? "4,50" : "1.800.000"} aria-invalid={monto !== "" && valor == null} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.moneda")}
          <select className={SELECTOR_AJUSTE} value={moneda} onChange={(e) => setMoneda(e.target.value)}>
            {monedas.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.valeDesdeCampo")}
          <input type="date" className={cn(CAMPO_AJUSTE, "w-44")} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">{t("hr.planilla.nota")}
          <input className={CAMPO_AJUSTE} value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder={t("hr.planilla.notaEj")} />
        </label>
      </div>
      <div className="flex gap-2">
        <Button size="sm" className={BOTON} disabled={valor == null || valor <= 0 || !desde || poner.isPending} onClick={guardar}>
          {poner.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("common.save")}
        </Button>
        <Button variant="ghost" size="sm" className={BOTON} onClick={onCerrar}>{t("common.cancel")}</Button>
      </div>
    </div>
  );
}
